// Buscador de lugares para pedir movilidad (portal del pasajero).
// Pantalla completa con:
//   - buscador: escribes y aparecen lugares (OpenStreetMap / Photon, gratis)
//   - "Usar mi ubicación actual" y "Elegir en el mapa"
//   - lugares frecuentes (mina, plaza, terminal, aeropuerto…)
//   - mapa con un pin fijo al centro para ajustar el punto exacto
//   - lugares propios de la empresa (colección "lugares", los administra gerencia) primero
//   - si el lugar no aparece, el pasajero puede marcarlo en el mapa → queda como "sugerido" para gerencia
// Uso: const lugar = await elegirLugar({ titulo: "¿Hacia dónde vamos?", sugerir: true });
//      → { texto: "Terminal Terrestre de Espinar", pos: { lat, lng } | null }  ó  null si cancela
//      inicio: { pos, texto } abre directo en el mapa en ese punto (para editar un lugar)
import { db, collection, query, where, getDocs, addDoc } from "./firebase-config.js";

const ESPINAR = { lat: -14.7924, lng: -71.4127 };
const FRECUENTES = [
  { nombre: "Garita Mina Antapaccay", detalle: "Mina Antapaccay · Espinar", pos: null },
  { nombre: "Campamento Tintaya / Coroccohuayco", detalle: "Tintaya · Espinar", pos: { lat: -14.86438, lng: -71.33492, aprox: true } },
  { nombre: "Plaza de Armas Espinar", detalle: "Yauri · Espinar", pos: { lat: -14.79305, lng: -71.41281, aprox: true } },
  { nombre: "Terminal Terrestre Espinar", detalle: "Av. Colón · Yauri", pos: { lat: -14.80072, lng: -71.40639, aprox: true } },
  { nombre: "Aeropuerto Velasco Astete (Cusco)", detalle: "Cusco", pos: { lat: -13.53625, lng: -71.93818, aprox: true } },
  { nombre: "Arequipa Ciudad", detalle: "Plaza de Armas de Arequipa", pos: { lat: -16.39883, lng: -71.53697, aprox: true } }
];

const normal = t => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
const escH = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function distancia(a, b) {
  const R = 6371000, r = x => x * Math.PI / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const redondear = p => ({ lat: Math.round(p.lat * 1e6) / 1e6, lng: Math.round(p.lng * 1e6) / 1e6 });
export const TIPOS_LUGAR = { hotel: "Hotel", hospedaje: "Hospedaje", campamento: "Campamento", empresa: "Empresa", garita: "Garita / mina", restaurante: "Restaurante", salud: "Salud", otro: "Otro" };
// ¿Todas las palabras buscadas están en el texto? ("abel 2" encuentra "Hotel Abel 2")
export function coincide(texto, q) {
  const t = normal(texto);
  return normal(q).split(/\s+/).filter(Boolean).every(p => t.includes(p));
}

// ---------------------------------------------------------------------------
// Lugares de la empresa (Firestore). Se cargan al abrir el buscador y se guardan 5 min.
// ---------------------------------------------------------------------------
let lugaresEmpresa = [], lugaresCargadosMs = 0;
async function cargarLugaresEmpresa() {
  if (!db || Date.now() - lugaresCargadosMs < 300000) return;
  try {
    const snap = await getDocs(query(collection(db, "lugares"), where("estado", "==", "activo")));
    lugaresEmpresa = [];
    snap.forEach(d => { const x = d.data(); if (x.lat != null && x.lng != null) lugaresEmpresa.push({ id: d.id, ...x }); });
    lugaresCargadosMs = Date.now();
    if (raiz && !raiz.classList.contains("hidden") && !enMapa) pintarLista();
  } catch (e) { /* sin conexión: se usa solo el mapa */ }
}
async function guardarSugerencia(nombre, pos) {
  if (!db) return;
  try {
    await addDoc(collection(db, "lugares"), {
      nombre, tipo: "otro", referencia: "", lat: pos.lat, lng: pos.lng,
      estado: "sugerido", origen: "pasajero", creadoMs: Date.now(), actualizadoMs: Date.now()
    });
  } catch (e) { /* no es imprescindible */ }
}

// ---------------------------------------------------------------------------
// Búsqueda (Photon: pensado para buscar mientras se escribe)
// ---------------------------------------------------------------------------
function describir(p) {
  const nombre = p.name || [p.street, p.housenumber].filter(Boolean).join(" ") || p.city || "";
  const zona = [p.name && p.street ? p.street : "", p.district || p.locality || "", p.city || p.county || "", p.state || ""]
    .filter((x, i, a) => x && a.indexOf(x) === i && x !== nombre);
  return { nombre, detalle: zona.slice(0, 3).join(" · ") };
}
// La búsqueda pasa por nuestro servidor (/api/lugares), que consulta OpenStreetMap
async function buscarEnMapa(q) {
  const r = await fetch(`/api/lugares?q=${encodeURIComponent(q)}`);
  const j = await r.json();
  if (!j.ok) throw new Error(j.motivo || "busqueda");
  const vistos = new Set();
  return (j.lugares || [])
    .map(l => ({ ...describir(l), pos: { lat: l.lat, lng: l.lng } }))
    .filter(x => { const k = normal(x.nombre + "|" + x.detalle); if (!x.nombre || vistos.has(k)) return false; vistos.add(k); return true; })
    .slice(0, 8);
}
async function nombreDelPunto(pos) {
  try {
    const r = await fetch(`/api/lugares?lat=${pos.lat.toFixed(6)}&lng=${pos.lng.toFixed(6)}`);
    const j = await r.json();
    const p = j.ok && j.lugar;
    if (!p) return "";
    const d = describir(p);
    return [d.nombre, p.city || p.county].filter((x, i, a) => x && a.indexOf(x) === i).join(", ");
  } catch (e) { return ""; }
}

// ---------------------------------------------------------------------------
// Leaflet (se carga solo cuando se abre el mapa)
// ---------------------------------------------------------------------------
let cargandoLeaflet = null;
function cargarLeaflet() {
  if (window.L) return Promise.resolve();
  if (cargandoLeaflet) return cargandoLeaflet;
  cargandoLeaflet = new Promise((ok, mal) => {
    const css = document.createElement("link");
    css.rel = "stylesheet"; css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
    document.head.appendChild(css);
    const s = document.createElement("script");
    s.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    s.onload = ok; s.onerror = mal;
    document.head.appendChild(s);
  });
  return cargandoLeaflet;
}

// ---------------------------------------------------------------------------
// Pantalla
// ---------------------------------------------------------------------------
let raiz = null, mapa = null, resolver = null, enMapa = false, base = null, nombreActual = "", busquedaN = 0, temporizador = null, nombreN = 0;
let nombreFijo = null, opciones = {};   // nombreFijo: el pasajero marca en el mapa un lugar que escribió
const $ = id => document.getElementById(id);

const ICONOS = {
  gps: '<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="7.5"/></svg>',
  mapa: '<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z"/><path d="M9 4v14M15 6v14"/></svg>',
  pin: '<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
  estrella: '<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z"/></svg>',
  texto: '<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7V5h16v2M9 19h6M12 5v14"/></svg>',
  empresa: '<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 21V8l8-5 8 5v13"/><path d="M9 21v-6h6v6M9 11h.01M15 11h.01"/></svg>',
  marcar: '<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z"/><path d="M12 7v5M9.5 9.5h5"/></svg>'
};

function ajustarAlto() {
  if (!raiz) return;
  raiz.style.height = (window.visualViewport ? window.visualViewport.height : window.innerHeight) + "px";
  if (mapa) mapa.invalidateSize();
}

function crear() {
  if (raiz) return;
  raiz = document.createElement("div");
  raiz.id = "selectorLugar";
  raiz.className = "hidden fixed inset-x-0 top-0 z-[4000] bg-white flex flex-col text-[#082022] overflow-hidden";
  // Alto de la pantalla visible (en iPhone 100vh incluye la barra de Safari y el botón quedaba escondido)
  ajustarAlto();
  window.addEventListener("resize", ajustarAlto);
  if (window.visualViewport) window.visualViewport.addEventListener("resize", ajustarAlto);
  raiz.innerHTML = `
    <div class="px-3 pb-2.5 border-b border-slate-200 bg-white relative z-[10]" style="padding-top:calc(env(safe-area-inset-top,0px) + 10px)">
      <div class="flex items-center gap-2">
        <button id="slAtras" type="button" aria-label="Volver" class="w-10 h-10 rounded-xl bg-[#f2f6f5] text-lg font-extrabold flex items-center justify-center shrink-0">←</button>
        <h2 id="slTitulo" class="text-base font-extrabold"></h2>
      </div>
      <div class="relative mt-2.5">
        <svg viewBox="0 0 24 24" class="w-4.5 h-4.5 w-[18px] h-[18px] absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input id="slBuscar" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"
          class="w-full rounded-2xl bg-[#f2f6f5] border border-slate-200 pl-10 pr-10 py-3 font-semibold outline-none focus:border-[#14504f] focus:bg-white" style="font-size:16px"
          placeholder="Busca una calle, lugar o empresa" />
        <button id="slLimpiar" type="button" aria-label="Borrar" class="hidden absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-slate-200 text-slate-600 text-sm font-bold">×</button>
      </div>
    </div>
    <div id="slLista" class="flex-1 overflow-y-auto overscroll-contain"></div>
    <div id="slMapaBox" class="hidden flex-1 relative min-h-0">
      <div id="slMapa" class="absolute inset-0 z-0"></div>
      <div class="pointer-events-none absolute left-1/2 top-1/2 z-[500]" style="transform:translate(-50%,-100%)">
        <svg viewBox="0 0 32 44" width="34" height="46"><path d="M16 43S2 26.5 2 15.5a14 14 0 0 1 28 0C30 26.5 16 43 16 43Z" fill="#082022"/><circle cx="16" cy="15.5" r="5.5" fill="#c5b496"/></svg>
      </div>
      <div class="pointer-events-none absolute left-1/2 top-1/2 z-[400] w-3 h-1.5 rounded-full bg-black/25" style="transform:translate(-50%,-30%)"></div>
      <button id="slGps" type="button" class="absolute right-3 bottom-3 z-[500] bg-white text-[#082022] text-xs font-bold px-3 py-2.5 rounded-xl shadow-md border border-slate-200 flex items-center gap-1.5">${ICONOS.gps} Mi ubicación</button>
    </div>
    <div id="slConfirmar" class="hidden px-4 pt-3 border-t border-slate-200 space-y-2 bg-white" style="padding-bottom:calc(env(safe-area-inset-bottom,0px) + 30px)">
      <p class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Punto elegido</p>
      <p id="slDir" class="text-sm font-extrabold leading-snug min-h-[20px]"></p>
      <p class="text-[11px] text-slate-500">Mueve el mapa para poner el pin en el lugar exacto.</p>
      <button id="slOk" type="button" class="w-full py-3.5 rounded-2xl bg-[#082022] hover:bg-[#0e3336] text-white font-bold text-sm">Confirmar este punto</button>
    </div>`;
  document.body.appendChild(raiz);

  $("slAtras").addEventListener("click", () => { if (enMapa) modoLista(); else terminar(null); });
  $("slLimpiar").addEventListener("click", () => { $("slBuscar").value = ""; alEscribir(); $("slBuscar").focus(); });
  $("slBuscar").addEventListener("input", alEscribir);
  $("slBuscar").addEventListener("focus", () => { if (enMapa) modoLista(); });
  $("slOk").addEventListener("click", () => {
    if (!mapa) return;
    const c = mapa.getCenter();
    const pos = redondear({ lat: c.lat, lng: c.lng });
    if (nombreFijo) {
      // Lugar que no estaba en el buscador: queda sugerido para que gerencia lo apruebe
      if (opciones.sugerir) guardarSugerencia(nombreFijo, pos);
      terminar({ texto: nombreFijo, pos });
      return;
    }
    terminar({ texto: nombreActual || `Punto en el mapa (${c.lat.toFixed(5)}, ${c.lng.toFixed(5)})`, pos });
  });
  $("slGps").addEventListener("click", () => usarMiUbicacion());
}

function abrirPantalla(titulo, enfocar = true) {
  crear();
  $("slTitulo").textContent = titulo;
  $("slBuscar").value = "";
  $("slLimpiar").classList.add("hidden");
  resultados = []; buscando = false; errorBusqueda = false;
  raiz.classList.remove("hidden");
  document.body.style.overflow = "hidden";
  ajustarAlto();
  modoLista();
  if (enfocar) setTimeout(() => $("slBuscar").focus(), 60);
}
function terminar(valor) {
  raiz.classList.add("hidden");
  document.body.style.overflow = "";
  const r = resolver; resolver = null;
  if (r) r(valor);
}

function modoLista() {
  enMapa = false; nombreFijo = null;
  $("slLista").classList.remove("hidden");
  $("slMapaBox").classList.add("hidden");
  $("slConfirmar").classList.add("hidden");
  pintarLista();
}

async function modoMapa(pos, nombre, zoom = 17) {
  enMapa = true;
  $("slBuscar").blur();
  $("slLista").classList.add("hidden");
  $("slMapaBox").classList.remove("hidden");
  $("slConfirmar").classList.remove("hidden");
  base = pos; nombreActual = nombre || "";
  $("slDir").textContent = nombreActual || "Buscando el nombre del lugar…";
  try { await cargarLeaflet(); } catch (e) { $("slDir").textContent = "No se pudo cargar el mapa. Revisa tu conexión."; return; }
  if (!mapa) {
    mapa = L.map("slMapa", { zoomControl: false, attributionControl: true });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(mapa);
    mapa.on("moveend", alMoverMapa);
  }
  mapa.invalidateSize();
  mapa.setView([pos.lat, pos.lng], zoom, { animate: false });
  setTimeout(() => mapa.invalidateSize(), 120);
  if (!nombreActual) ponerNombre(pos);
}
// Al mover el pin lejos del punto elegido, se busca el nombre de la calle
function alMoverMapa() {
  if (!enMapa || !base) return;
  const c = mapa.getCenter();
  if (distancia(base, { lat: c.lat, lng: c.lng }) < 35) return;
  base = { lat: c.lat, lng: c.lng };
  $("slDir").textContent = "Buscando el nombre del lugar…";
  ponerNombre(base, true);
}
async function ponerNombre(pos, cerca = false) {
  const n = ++nombreN;
  const nombre = await nombreDelPunto(pos);
  if (n !== nombreN) return;
  if (nombreFijo) { $("slDir").textContent = nombre ? `${nombreFijo} · cerca de ${nombre}` : nombreFijo; return; }
  nombreActual = nombre ? (cerca ? `Cerca de ${nombre}` : nombre) : "";
  $("slDir").textContent = nombreActual || "Punto elegido en el mapa";
}

function usarMiUbicacion() {
  const aviso = $("slAvisoGps");
  if (!("geolocation" in navigator)) { if (aviso) aviso.textContent = "Tu celular no permite compartir la ubicación."; return; }
  if (aviso) aviso.textContent = "Buscando tu ubicación…";
  navigator.geolocation.getCurrentPosition((p) => {
    const pos = { lat: p.coords.latitude, lng: p.coords.longitude };
    modoMapa(pos, "", 18).then(() => {
      const n = ++nombreN;
      nombreDelPunto(pos).then(nombre => { if (n === nombreN) { nombreActual = nombre ? `Mi ubicación · ${nombre}` : "Mi ubicación actual"; $("slDir").textContent = nombreActual; } });
    });
  }, () => {
    if (enMapa) $("slDir").textContent = "No diste permiso para usar tu ubicación.";
    else if ($("slAvisoGps")) $("slAvisoGps").textContent = "No diste permiso para usar tu ubicación. Puedes buscar el lugar o elegirlo en el mapa.";
  }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 });
}

// ---------------------------------------------------------------------------
// Lista de resultados
// ---------------------------------------------------------------------------
let resultados = [], buscando = false, errorBusqueda = false;

function alEscribir() {
  const q = $("slBuscar").value.trim();
  $("slLimpiar").classList.toggle("hidden", !q);
  if (enMapa) modoLista();
  clearTimeout(temporizador);
  resultados = []; errorBusqueda = false;
  buscando = q.length >= 3;
  pintarLista();
  if (!buscando) return;
  const n = ++busquedaN;
  temporizador = setTimeout(async () => {
    try { const r = await buscarEnMapa(q); if (n !== busquedaN) return; resultados = r; }
    catch (e) { if (n !== busquedaN) return; errorBusqueda = true; }
    buscando = false;
    pintarLista();
  }, 450);
}

function fila(icono, titulo, detalle, accion, idx, resaltar = false) {
  return `<button type="button" data-accion="${accion}" data-i="${idx}" class="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-[#f2f8f7] active:bg-[#e8f1ef] border-b border-slate-100">
    <span class="w-9 h-9 rounded-xl ${resaltar ? "bg-[#082022] text-[#c5b496]" : "bg-[#f2f6f5] text-[#14504f]"} flex items-center justify-center shrink-0">${icono}</span>
    <span class="min-w-0"><span class="block text-sm font-bold truncate">${titulo}</span>${detalle ? `<span class="block text-[11px] text-slate-500 truncate">${detalle}</span>` : ""}</span>
  </button>`;
}

function pintarLista() {
  const q = $("slBuscar").value.trim();
  const nq = normal(q);
  const frec = q ? FRECUENTES.filter(f => normal(f.nombre + " " + f.detalle).includes(nq)) : FRECUENTES;
  let html = "";
  if (!q) {
    html += fila(ICONOS.gps, "Usar mi ubicación actual", "El conductor llegará a tu punto exacto", "gps", 0, true);
    html += `<p id="slAvisoGps" class="px-4 text-[11px] font-semibold text-[#14504f]"></p>`;
    html += fila(ICONOS.mapa, "Elegir en el mapa", "Mueve el mapa y pon el pin donde quieras", "mapa", 0);
  }
  // Lugares de la empresa (los carga gerencia): siempre primero
  const propios = q ? lugaresEmpresa.filter(l => coincide(`${l.nombre} ${l.referencia || ""} ${TIPOS_LUGAR[l.tipo] || ""}`, q)).slice(0, 8) : [];
  if (propios.length) {
    html += `<p class="px-4 pt-4 pb-1 text-[10px] font-bold uppercase tracking-wider text-[#14504f]">Lugares de Señor de Huanca</p>`;
    html += propios.map(l => fila(ICONOS.empresa, escH(l.nombre), escH([TIPOS_LUGAR[l.tipo], l.referencia].filter(Boolean).join(" · ")), "empresa", lugaresEmpresa.indexOf(l), true)).join("");
  }
  if (frec.length) {
    html += `<p class="px-4 pt-4 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Lugares frecuentes</p>`;
    html += frec.map(f => fila(ICONOS.estrella, escH(f.nombre), escH(f.detalle), "frecuente", FRECUENTES.indexOf(f))).join("");
  }
  if (q) {
    html += `<p class="px-4 pt-4 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Resultados</p>`;
    if (q.length < 3) html += `<p class="px-4 py-2 text-[12px] text-slate-500">Escribe al menos 3 letras…</p>`;
    else if (buscando) html += `<p class="px-4 py-2 text-[12px] text-slate-500">Buscando «${escH(q)}»…</p>`;
    else if (errorBusqueda) html += `<p class="px-4 py-2 text-[12px] text-rose-600">No se pudo buscar. Revisa tu conexión e inténtalo de nuevo.</p>`;
    else if (!resultados.length && !propios.length) html += `<p class="px-4 py-2 text-[12px] text-slate-500">No encontramos «${escH(q)}». Márcalo en el mapa y lo agregaremos al buscador.</p>`;
    html += resultados.map((r, i) => fila(ICONOS.pin, escH(r.nombre), escH(r.detalle), "resultado", i)).join("");
    if (q.length >= 3) {
      html += `<p class="px-4 pt-4 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">¿No aparece tu lugar?</p>`;
      html += fila(ICONOS.marcar, `Marcar «${escH(q)}» en el mapa`, "Pon el pin en el lugar; el conductor llegará a ese punto", "marcar", 0, true);
      html += fila(ICONOS.texto, `Usar «${escH(q)}» sin marcar en el mapa`, "⚠️ Sin punto en el mapa el conductor no verá el camino", "texto", 0);
    }
  }
  $("slLista").innerHTML = html;
  $("slLista").querySelectorAll("[data-accion]").forEach(b => b.addEventListener("click", () => elegir(b.dataset.accion, +b.dataset.i)));
}

function elegir(accion, i) {
  if (accion === "gps") usarMiUbicacion();
  else if (accion === "mapa") modoMapa(base || ESPINAR, "", base ? 17 : 15);
  else if (accion === "texto") terminar({ texto: $("slBuscar").value.trim(), pos: null });
  else if (accion === "frecuente") {
    const f = FRECUENTES[i];
    if (f.pos) { terminar({ texto: f.nombre, pos: f.pos }); return; }
    // Sin ubicación conocida: se usa la de los Lugares de la empresa o se pide marcarla en el mapa
    const propio = lugaresEmpresa.find(l => coincide(l.nombre, f.nombre) || coincide(f.nombre, l.nombre));
    if (propio) { terminar({ texto: f.nombre, pos: { lat: propio.lat, lng: propio.lng } }); return; }
    modoMapa(base || ESPINAR, "", base ? 17 : 14).then(() => {
      nombreFijo = f.nombre;
      $("slDir").textContent = `${f.nombre} · mueve el mapa hasta el lugar exacto`;
    });
  }
  else if (accion === "resultado") { const r = resultados[i]; modoMapa(r.pos, [r.nombre, r.detalle.split(" · ")[0]].filter(Boolean).join(", ")); }
  else if (accion === "empresa") {
    const l = lugaresEmpresa[i];
    modoMapa({ lat: l.lat, lng: l.lng }, l.referencia ? `${l.nombre} (${l.referencia})` : l.nombre);
  }
  else if (accion === "marcar") {
    const nombre = $("slBuscar").value.trim();
    modoMapa(base || ESPINAR, "", base ? 17 : 15).then(() => {
      nombreFijo = nombre;
      $("slDir").textContent = `${nombre} · mueve el mapa hasta el lugar`;
    });
  }
}

// opciones: { titulo, sugerir (guardar lugares nuevos como sugeridos), inicio: { pos, texto } }
export function elegirLugar(op) {
  return new Promise(ok => {
    if (resolver) resolver(null);
    resolver = ok;
    opciones = op || {};
    base = null;
    abrirPantalla(opciones.titulo || "Elige el lugar", !(opciones.inicio && opciones.inicio.pos));
    cargarLugaresEmpresa();
    if (opciones.inicio && opciones.inicio.pos) modoMapa(opciones.inicio.pos, opciones.inicio.texto || "", 18);
  });
}
// Para que gerencia vea al instante un lugar recién agregado
export function olvidarLugaresEmpresa() { lugaresCargadosMs = 0; }
