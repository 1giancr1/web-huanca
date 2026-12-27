// Función Serverless en Vercel: búsqueda de lugares para el portal del pasajero.
//   GET /api/lugares?q=hospital           → lugares que coinciden (cerca de Espinar primero)
//   GET /api/lugares?lat=-14.79&lng=-71.41 → nombre de la calle o lugar de ese punto
// Pasa por el servidor para que funcione en cualquier celular o navegador (algunos bloquean
// los buscadores externos). Usa Photon (OpenStreetMap) y, si falla, Nominatim.
const ESPINAR = { lat: -14.7924, lng: -71.4127 };
const AGENTE = "SenorDeHuanca-Movilidad/1.0";

function distancia(a, b) {
  const R = 6371000, r = x => x * Math.PI / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
async function traer(url) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { "User-Agent": AGENTE, "Accept-Language": "es" } });
    if (!r.ok) throw new Error("http " + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
// Formato común: { name, street, housenumber, district, city, county, state, lat, lng }
function desdePhoton(f) {
  const p = f.properties || {};
  if (p.countrycode !== "PE") return null;
  return { name: p.name || "", street: p.street || "", housenumber: p.housenumber || "", district: p.district || p.locality || "", city: p.city || "", county: p.county || "", state: p.state || "", lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] };
}
function desdeNominatim(x) {
  const a = x.address || {};
  return { name: x.name || "", street: a.road || "", housenumber: a.house_number || "", district: a.suburb || a.neighbourhood || "", city: a.city || a.town || a.village || "", county: a.county || "", state: a.state || "", lat: +x.lat, lng: +x.lon };
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "public, max-age=3600");
  const q = String(req.query.q || "").trim().slice(0, 80);
  const lat = parseFloat(req.query.lat), lng = parseFloat(req.query.lng);
  try {
    if (q) {
      if (q.length < 3) return res.status(200).json({ ok: true, lugares: [] });
      const nom = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=pe&q=${encodeURIComponent(q)}`;
      let cerca = [], lejos = [];
      try {
        // 1) Solo dentro de la provincia de Espinar; 2) si hay pocos, en el resto del Perú (Cusco, Arequipa…)
        cerca = ((await traer(`${nom}&limit=8&viewbox=-71.75,-14.45,-70.95,-15.2&bounded=1`)) || []).map(desdeNominatim);
        if (cerca.length < 4) {
          await new Promise(r => setTimeout(r, 1000));   // Nominatim pide máximo 1 consulta por segundo
          lejos = ((await traer(`${nom}&limit=6`)) || []).map(desdeNominatim);
        }
      } catch (e) {
        // Respaldo: Photon
        const j = await traer(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${ESPINAR.lat}&lon=${ESPINAR.lng}&limit=12`);
        lejos = (j.features || []).map(desdePhoton).filter(Boolean);
      }
      const vistos = new Set();
      const ordenar = arr => arr.map(l => ({ ...l, dist: Math.round(distancia(ESPINAR, l)) })).sort((a, b) => a.dist - b.dist);
      const lugares = [...ordenar(cerca), ...ordenar(lejos)].filter(l => l.dist <= 500000).filter(l => {
        const k = `${l.lat.toFixed(4)},${l.lng.toFixed(4)}`;
        if (vistos.has(k)) return false;
        vistos.add(k); return true;
      });
      return res.status(200).json({ ok: true, lugares: lugares.slice(0, 10) });
    }
    if (isFinite(lat) && isFinite(lng)) {
      let lugar = null;
      try {
        const j = await traer(`https://nominatim.openstreetmap.org/reverse?format=json&addressdetails=1&zoom=17&lat=${lat}&lon=${lng}`);
        lugar = j && j.lat ? desdeNominatim(j) : null;
      } catch (e) {
        const j = await traer(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}`);
        lugar = j.features && j.features[0] ? desdePhoton(j.features[0]) : null;
      }
      return res.status(200).json({ ok: true, lugar });
    }
    return res.status(400).json({ ok: false, motivo: "datos" });
  } catch (e) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ ok: false, motivo: "busqueda" });
  }
};
