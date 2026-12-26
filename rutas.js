// Rutas por carretera para la navegación del chofer y el mapa del pasajero.
// - Calcula la ruta con OSRM (datos de OpenStreetMap, gratis, sin clave).
// - Convierte cada maniobra en una instrucción en español ("En 200 m gira a la derecha por…").
// - Sigue el avance del taxi sobre la ruta (lo que falta, el próximo giro, si se salió del camino).
// Lo usan servicio.js (chofer) y seguir.html (pasajero).

// Servidores públicos de OSRM (para pruebas). Para producción conviene uno propio o con clave.
const SERVIDORES = [
  "https://router.project-osrm.org/route/v1/driving/",
  "https://routing.openstreetmap.de/routed-car/route/v1/driving/"
];

// Lugares frecuentes con su punto en el mapa (OpenStreetMap). "aprox" = punto de referencia, no exacto.
const LUGARES = [
  { claves: ["plaza de armas espinar", "plaza de armas yauri"], lat: -14.79305, lng: -71.41281 },
  { claves: ["terminal terrestre espinar", "terminal terrestre yauri"], lat: -14.80072, lng: -71.40639 },
  { claves: ["tintaya", "coroccohuayco"], lat: -14.86438, lng: -71.33492, aprox: true },
  { claves: ["velasco astete", "aeropuerto cusco", "cusco ciudad"], lat: -13.53625, lng: -71.93818 },
  { claves: ["arequipa ciudad", "aeropuerto arequipa"], lat: -16.39883, lng: -71.53697, aprox: true }
];

const normal = t => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

export function distancia(a, b) {
  const R = 6371000, r = x => x * Math.PI / 180;
  const dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export function rumboEntre(a, b) {
  const r = x => x * Math.PI / 180;
  const y = Math.sin(r(b.lng - a.lng)) * Math.cos(r(b.lat));
  const x = Math.cos(r(a.lat)) * Math.sin(r(b.lat)) - Math.sin(r(a.lat)) * Math.cos(r(b.lat)) * Math.cos(r(b.lng - a.lng));
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}
export const textoDist = m => m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0).replace(".", ",")} km`;
export const textoMin = s => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };

// ---------------------------------------------------------------------------
// Lugar escrito → punto en el mapa
// ---------------------------------------------------------------------------
export async function ubicarLugar(texto) {
  const t = normal(texto);
  if (!t) return null;
  const conocido = LUGARES.find(l => l.claves.some(c => t.includes(c)));
  if (conocido) return { lat: conocido.lat, lng: conocido.lng, aprox: true };
  const clave = "sh_geo_" + t;
  try { const c = JSON.parse(localStorage.getItem(clave) || "null"); if (c) return c.lat ? c : null; } catch (e) {}
  const q = /cusco|arequipa|aeropuerto/.test(t) ? `${texto}, Perú` : `${texto}, Espinar, Cusco, Perú`;
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=pe&q=${encodeURIComponent(q)}`);
    const j = await r.json();
    const p = j && j[0] ? { lat: +(+j[0].lat).toFixed(6), lng: +(+j[0].lon).toFixed(6), aprox: true } : null;
    try { localStorage.setItem(clave, JSON.stringify(p || { nada: true })); } catch (e) {}
    return p;
  } catch (e) { return null; }
}

// ---------------------------------------------------------------------------
// Polilínea codificada (formato de Google/OSRM, precisión 5)
// ---------------------------------------------------------------------------
export function decodificar(str) {
  const pts = []; let i = 0, lat = 0, lng = 0;
  while (i < (str || "").length) {
    for (const k of [0, 1]) {
      let b, s = 0, r = 0;
      do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << s; s += 5; } while (b >= 32);
      const d = (r & 1) ? ~(r >> 1) : (r >> 1);
      if (k === 0) lat += d; else lng += d;
    }
    pts.push([lat / 1e5, lng / 1e5]);
  }
  return pts;
}

// Prepara una ruta para seguir el avance: distancias acumuladas y posición de cada maniobra
export function prepararRuta(r) {
  const pts = r.pts || decodificar(r.poly);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + distancia({ lat: pts[i - 1][0], lng: pts[i - 1][1] }, { lat: pts[i][0], lng: pts[i][1] }));
  let desde = 0;
  const pasos = (r.pasos || []).map(p => {
    let mejor = desde, dm = Infinity;
    for (let i = desde; i < Math.min(pts.length, desde + 4000); i++) {
      const d = Math.abs(pts[i][0] - p.loc[0]) + Math.abs(pts[i][1] - p.loc[1]);
      if (d < dm) { dm = d; mejor = i; }
      if (d < 1e-6) break;
    }
    desde = mejor;
    return { ...p, idx: mejor };
  });
  return { ...r, pts, cum, pasos, largo: cum[cum.length - 1] || 0 };
}

// ---------------------------------------------------------------------------
// Cálculo de la ruta
// ---------------------------------------------------------------------------
export async function calcularRuta(desde, hasta) {
  let ultimoError = null;
  for (const base of SERVIDORES) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 12000);
    try {
      const url = `${base}${desde.lng},${desde.lat};${hasta.lng},${hasta.lat}?overview=full&geometries=polyline&steps=true`;
      const r = await fetch(url, { signal: ctl.signal });
      const j = await r.json();
      if (j.code !== "Ok" || !j.routes || !j.routes[0]) throw new Error(j.code || "sin ruta");
      const ruta = j.routes[0];
      const pasos = [];
      ruta.legs.forEach(l => l.steps.forEach(s => pasos.push({
        tipo: s.maneuver.type, mod: s.maneuver.modifier || "", salida: s.maneuver.exit || null,
        nombre: s.name || s.ref || "", loc: [s.maneuver.location[1], s.maneuver.location[0]]
      })));
      return prepararRuta({ poly: ruta.geometry, distM: Math.round(ruta.distance), durS: Math.round(ruta.duration), pasos, hasta });
    } catch (e) { ultimoError = e; }
    finally { clearTimeout(t); }
  }
  throw ultimoError || new Error("sin ruta");
}

// ---------------------------------------------------------------------------
// Avance sobre la ruta
// ---------------------------------------------------------------------------
// Devuelve el punto de la ruta más cercano al taxi, cuánto falta y el próximo giro.
// idxPrevio acelera la búsqueda (el taxi casi siempre avanza hacia adelante).
export function avance(ruta, pos, idxPrevio = null) {
  const pts = ruta.pts;
  if (!pts || pts.length < 2) return null;
  const kx = Math.cos(pos.lat * Math.PI / 180) * 111320, ky = 110540;
  const ini = idxPrevio == null ? 0 : Math.max(0, idxPrevio - 30);
  const fin = idxPrevio == null ? pts.length - 1 : Math.min(pts.length - 1, idxPrevio + 600);
  let mejor = { d: Infinity, i: 0, t: 0 };
  const buscar = (a, b) => {
    for (let i = a; i < b; i++) {
      const ax = (pts[i][1] - pos.lng) * kx, ay = (pts[i][0] - pos.lat) * ky;
      const bx = (pts[i + 1][1] - pos.lng) * kx, by = (pts[i + 1][0] - pos.lat) * ky;
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
      const px = ax + t * dx, py = ay + t * dy, d = Math.sqrt(px * px + py * py);
      if (d < mejor.d) mejor = { d, i, t };
    }
  };
  buscar(ini, fin);
  if (idxPrevio != null && mejor.d > 150) buscar(0, pts.length - 1);   // se alejó mucho: busca en toda la ruta
  const recorrido = ruta.cum[mejor.i] + mejor.t * (ruta.cum[mejor.i + 1] - ruta.cum[mejor.i]);
  const faltaM = Math.max(0, ruta.largo - recorrido);
  const siguiente = ruta.pasos.find(p => p.idx > mejor.i && p.tipo !== "depart") || null;
  return {
    idx: mejor.i, fueraM: mejor.d, faltaM,
    faltaS: ruta.largo ? ruta.durS * faltaM / ruta.largo : 0,
    siguiente, distSiguiente: siguiente ? Math.max(0, ruta.cum[siguiente.idx] - recorrido) : faltaM,
    punto: [pts[mejor.i][0] + mejor.t * (pts[mejor.i + 1][0] - pts[mejor.i][0]), pts[mejor.i][1] + mejor.t * (pts[mejor.i + 1][1] - pts[mejor.i][1])]
  };
}
// Lo que falta recorrer (para dibujarlo desde la posición del taxi)
export function tramoRestante(ruta, av) {
  if (!av) return ruta.pts;
  return [av.punto, ...ruta.pts.slice(av.idx + 1)];
}

// ---------------------------------------------------------------------------
// Instrucciones en español
// ---------------------------------------------------------------------------
const GIROS = {
  "left": ["Gira a la izquierda", "↰"], "right": ["Gira a la derecha", "↱"],
  "slight left": ["Mantente a la izquierda", "↖"], "slight right": ["Mantente a la derecha", "↗"],
  "sharp left": ["Gira cerrado a la izquierda", "↰"], "sharp right": ["Gira cerrado a la derecha", "↱"],
  "straight": ["Sigue recto", "↑"], "uturn": ["Da la vuelta en U", "↶"]
};
const ORDINAL = ["", "primera", "segunda", "tercera", "cuarta", "quinta", "sexta"];
export function instruccion(p, destinoTexto = "") {
  if (!p) return { flecha: "◉", texto: destinoTexto ? `Llegas a ${destinoTexto}` : "Llegas al destino" };
  const por = p.nombre ? ` por ${p.nombre}` : "";
  if (p.tipo === "arrive") return { flecha: "◉", texto: destinoTexto ? `Llegas a ${destinoTexto}` : "Llegas al destino" };
  if (p.tipo === "roundabout" || p.tipo === "rotary" || p.tipo === "roundabout turn") {
    return { flecha: "⟳", texto: p.salida ? `En la rotonda, toma la ${ORDINAL[p.salida] || p.salida + "ª"} salida${por}` : `Entra a la rotonda${por}` };
  }
  const g = GIROS[p.mod] || GIROS.straight;
  if (p.tipo === "new name" || p.tipo === "continue" && (p.mod === "straight" || !p.mod)) return { flecha: "↑", texto: `Sigue recto${por}` };
  if (p.tipo === "fork") return { flecha: g[1], texto: `En el desvío, ${g[0].toLowerCase()}${por}` };
  if (p.tipo === "end of road") return { flecha: g[1], texto: `Al final de la calle, ${g[0].toLowerCase()}${por}` };
  return { flecha: g[1], texto: `${g[0]}${por}` };
}
