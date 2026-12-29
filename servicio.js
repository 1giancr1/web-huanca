// Servicio en curso: el chofer comparte su ubicación mientras atiende a un pasajero.
// - En la app de Android (Capacitor) usa el plugin de ubicación en segundo plano:
//   sigue enviando con la pantalla apagada y muestra una notificación "Servicio en curso".
// - En el navegador usa el GPS del navegador y mantiene la pantalla encendida.
// - Sin señal: los puntos se guardan en el celular y se envían al recuperar cobertura.
// Datos en Firestore:
//   servicios/{id}            → unidad, chofer, estado, token del enlace, última posición
//   servicios/{id}/tramos/{…} → lotes de puntos del recorrido
import { db, doc, setDoc, updateDoc, addDoc, collection, query, where, onSnapshot, getDocs, generarTokenSeguimiento, enlaceSeguimiento as enlaceDe, esc, avisarWhatsapp } from "./firebase-config.js";
import { abrirChat, escucharNoLeidos, telLink, telTexto, chatAbierto } from "./chat.js";
import { ubicarLugar, calcularRuta, avance, tramoRestante, instruccion, textoDist, textoMin, rumboEntre } from "./rutas.js";

const enApp = !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === "function" && window.Capacitor.isNativePlatform());
// En la app el portal se carga desde la web: el plugin se toma de Capacitor.Plugins
// (registerPlugin no existe en ese caso)
const BG = enApp
  ? ((window.Capacitor.Plugins && window.Capacitor.Plugins.BackgroundGeolocation) ||
     (typeof window.Capacitor.registerPlugin === "function" ? window.Capacitor.registerPlugin("BackgroundGeolocation") : null))
  : null;
// Solo se considera "nativo" (sigue con la pantalla apagada) si el plugin está disponible
const nativo = !!BG;

// El servicio se guarda en el celular POR UNIDAD: sh_servicio_activo_<unidadId>.
// Así, si varios conductores usan el mismo celular, cada uno solo ve el suyo.
const CLAVE_BASE = "sh_servicio_activo";
let CLAVE = null;                  // se fija al ingresar la unidad
const ENVIO_MIN_MS = 10000;    // como mínimo cada 10 s si se movió
const ENVIO_MAX_MS = 30000;    // y siempre cada 30 s aunque esté detenido
const DIST_MIN_M = 25;         // movimiento mínimo para enviar antes de 30 s
const TRAMO_MS = 60000;        // el recorrido se sube en lotes cada minuto
const TRAMO_MAX_PTS = 80;

const $ = id => document.getElementById(id);
const ui = {
  card: $("cardServicio"), estado: $("srvEstado"), detalle: $("srvDetalle"), msg: $("srvMsg"), pulso: $("srvPulso"),
  iniciar: $("srvBtnIniciar"), terminar: $("srvBtnTerminar"), enlaceBox: $("srvEnlaceBox"), enlace: $("srvEnlace"),
  wa: $("srvBtnWhatsapp"), copiar: $("srvBtnCopiar")
};
if (!ui.card) throw new Error("Falta la tarjeta de servicio");

const estilo = document.createElement("style");
estilo.textContent = `
  #srvPulso:not(.hidden) { animation: srvLatido 1.6s ease-out infinite; }
  @keyframes srvLatido { 0% { box-shadow: 0 0 0 0 rgba(16,185,129,.6); } 100% { box-shadow: 0 0 0 10px rgba(16,185,129,0); } }
  @media (prefers-reduced-motion: reduce) { #srvPulso { animation: none !important; } }`;
document.head.appendChild(estilo);

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------
let unidad = null;                 // unidad en turno (la envía chofer.html)
let srv = null;                    // servicio activo de la unidad en turno (guardado en el celular)
let pendientes = [];
// Versión anterior: un solo servicio para todo el celular → se pasa a la clave de su unidad
(() => {
  const viejo = leer(CLAVE_BASE);
  if (!viejo) return;
  if (viejo.unidadId && !leer(CLAVE_BASE + "_" + viejo.unidadId)) guardar(CLAVE_BASE + "_" + viejo.unidadId, viejo);
  guardar(CLAVE_BASE, null);
})();
let watchId = null, wake = null, enviando = false;
let ultimaPos = null, ultimoEnvio = { ms: 0, lat: null, lng: null }, ultimoTramoMs = Date.now(), ultimoOkMs = 0;

function leer(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }
function guardar(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function clavePts(id) { return "sh_servicio_pts_" + id; }
// ¿El error es por falta de señal? (si no, es otro problema y se muestra tal cual)
function esFallaDeRed(e) {
  return !navigator.onLine || ["unavailable", "deadline-exceeded", "resource-exhausted", "cancelled"].includes(e && e.code);
}
// El servicio ya no existe en la central (se borró o se canceló): se quita del celular en vez de reintentar para siempre
function servicioBorrado() {
  if (!srv) return;
  guardar(clavePts(srv.id), null);
  guardar(CLAVE, null);
  srv = null; pendientes = []; ultimaPos = null;
  detenerGps(); limpiarMapa();
  aviso("Este servicio ya no existe en la central (fue borrado o cancelado). Se quitó de tu celular.", "alerta");
  pintar();
}
const token = generarTokenSeguimiento;
function distancia(a, b) {
  const R = 6371000, r = x => x * Math.PI / 180;
  const dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const hora = ms => new Date(ms).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

function enlaceSeguimiento() { return enlaceDe(srv.token); }

// ---------------------------------------------------------------------------
// Pantalla
// ---------------------------------------------------------------------------
function aviso(texto, tipo = "info") {
  if (!texto) { ui.msg.classList.add("hidden"); return; }
  const colores = { info: "bg-sky-50 border border-sky-200 text-sky-800", error: "bg-rose-50 border border-rose-200 text-rose-700", ok: "bg-emerald-50 border border-emerald-200 text-emerald-800", alerta: "bg-amber-50 border border-amber-200 text-amber-800" };
  ui.msg.className = `text-[11px] font-semibold rounded-xl px-3 py-2 ${colores[tipo] || colores.info}`;
  ui.msg.textContent = texto;
}

function pintar() {
  // Para la pestaña Viajes (viajes.js): no se acepta otro viaje con un servicio en curso
  document.body.dataset.servicio = srv ? "activo" : "";
  pintarAsignados();
  pintarNavegacion();
  pintarContacto();
  const activo = !!srv && !srv.cerrando;
  ui.iniciar.classList.toggle("hidden", activo || !!(srv && srv.cerrando));
  ui.terminar.classList.toggle("hidden", !activo);
  ui.pulso.classList.toggle("hidden", !activo);
  ui.enlaceBox.classList.toggle("hidden", !activo);
  ui.card.classList.toggle("border-emerald-300", activo);
  ui.card.classList.toggle("ring-2", activo);
  ui.card.classList.toggle("ring-emerald-100", activo);

  if (srv && srv.cerrando) {
    ui.estado.textContent = "Cerrando servicio…";
    ui.detalle.textContent = navigator.onLine
      ? `Enviando a la central lo que falta${pendientes.length ? ` (${pendientes.length} punto(s))` : ""}…`
      : `Quedan ${pendientes.length} punto(s) por enviar. Se cerrará solo al recuperar la señal.`;
    return;
  }
  if (!activo) {
    ui.estado.textContent = "Sin servicio en curso";
    ui.detalle.textContent = "Inicia un servicio para que el pasajero vea tu taxi en el mapa.";
    return;
  }
  ui.estado.textContent = "Compartiendo tu ubicación";
  const partes = [];
  if (ultimaPos) partes.push(`GPS ±${Math.round(ultimaPos.acc || 0)} m`);
  else partes.push("Buscando señal GPS…");
  if (ultimoOkMs) partes.push(`último envío ${hora(ultimoOkMs)}`);
  if (!navigator.onLine) partes.push(`sin señal: ${pendientes.length} punto(s) guardados`);
  else if (pendientes.length) partes.push(`${pendientes.length} punto(s) por subir`);
  ui.detalle.textContent = partes.join(" · ") + (nativo ? " · sigue aunque apagues la pantalla" : " · mantén esta pantalla abierta");
  const url = enlaceSeguimiento();
  ui.enlace.textContent = url;
  const texto = `Hola, soy ${srv.chofer}, tu conductor de Señor de Huanca (Unidad #${srv.unidadNumero}, placa ${srv.placa}). Sigue tu taxi en vivo aquí: ${url}`;
  ui.wa.href = `https://wa.me/?text=${encodeURIComponent(texto)}`;
}

// ---------------------------------------------------------------------------
// Navegación dentro de la app (sin abrir Google Maps ni Waze)
//   recojo   → ruta marcada hasta el pasajero; se recalcula si el chofer se sale del camino
//   en_punto → llegó (se marca solo al estar muy cerca) y el pasajero recibe un WhatsApp
//   destino  → ruta marcada hasta el destino del pasajero
// La ruta también se guarda en servicios/{id}/ruta/actual para que el pasajero la vea.
// ---------------------------------------------------------------------------
const LLEGADA_M = 45;          // a esta distancia del punto exacto se marca "llegué" solo
const LLEGADA_APROX_M = 80;    // si el punto es un lugar de referencia (plaza, terminal…)
const RECALCULO_MIN_MS = 15000;
let ruta = null, av = null, calculando = false, ultimoCalculoMs = 0, fueraN = 0, cercaN = 0, errorRuta = "", ajustarVista = false;
let mapa = null, mTaxi = null;                                  // mini mapa (servicio sin viaje asignado)
let navAbierta = false, navMapa = null, navTaxi = null, navDestino = null, navLinea = null, navBorde = null, navRecta = null;
let navSeguir = true, panelDibujado = null, tarjetaDibujada = null;

// ---------------------------------------------------------------------------
// Modo "Iniciar viaje" (como Google Maps): el mapa gira con el vehículo, lo sigue de cerca
// y avanza suave entre posición y posición; indicaciones por voz.
// ---------------------------------------------------------------------------
let guiando = false, rutaN = 0, anunciados = new Set(), wakeGuia = null;
let vozActiva = (() => { try { return localStorage.getItem("sh_voz") !== "0"; } catch (e) { return true; } })();
const cam = { desde: null, hasta: null, t0: 0, dur: 1000, rumboDesde: 0, rumboHasta: 0, vis: null, rumboVis: null, raf: 0, zoom: 17 };
const VOZ = enApp && window.Capacitor.Plugins ? (window.Capacitor.Plugins.Voz || null) : null;

function hablar(texto) {
  if (!vozActiva || !texto) return;
  if (VOZ) { VOZ.hablar({ texto }).catch(() => {}); return; }
  try {
    if (!("speechSynthesis" in window)) return;
    const u = new SpeechSynthesisUtterance(texto);
    u.lang = "es-PE"; u.rate = 1;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  } catch (e) {}
}
async function pantallaEncendida(si) {
  if (VOZ && VOZ.pantalla) { VOZ.pantalla({ encendida: !!si }).catch(() => {}); return; }
  try {
    if (si && !wakeGuia && "wakeLock" in navigator) wakeGuia = await navigator.wakeLock.request("screen");
    if (!si && wakeGuia) { await wakeGuia.release(); wakeGuia = null; }
  } catch (e) {}
}
function proyectar(p, rumbo, metros) {
  const R = 6371000, d = metros / R, b = rumbo * Math.PI / 180, f1 = p.lat * Math.PI / 180, l1 = p.lng * Math.PI / 180;
  const f2 = Math.asin(Math.sin(f1) * Math.cos(d) + Math.cos(f1) * Math.sin(d) * Math.cos(b));
  const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(f1), Math.cos(d) - Math.sin(f1) * Math.sin(f2));
  return { lat: f2 * 180 / Math.PI, lng: l2 * 180 / Math.PI };
}

// Posición "pegada a la calle" y rumbo del camino (más estable que el GPS solo)
function objetivoCamara() {
  if (!ultimaPos) return null;
  let pos = { lat: ultimaPos.lat, lng: ultimaPos.lng }, rumbo = ultimaPos.rumbo;
  if (ruta && av && av.fueraM < 35 && ruta.pts[av.idx + 1]) {
    pos = { lat: av.punto[0], lng: av.punto[1] };
    const a = ruta.pts[av.idx], b = ruta.pts[av.idx + 1];
    rumbo = rumboEntre({ lat: a[0], lng: a[1] }, { lat: b[0], lng: b[1] });
  }
  if (rumbo == null || isNaN(rumbo)) rumbo = cam.rumboVis != null ? cam.rumboVis : 0;
  return { pos, rumbo };
}
// Con cada posición nueva: la cámara viaja suave desde donde está hasta la posición nueva
function moverCamara() {
  if (!guiando || !navMapa) return;
  const o = objetivoCamara();
  if (!o) return;
  cam.desde = cam.vis || o.pos; cam.hasta = o.pos;
  cam.rumboDesde = cam.rumboVis != null ? cam.rumboVis : o.rumbo; cam.rumboHasta = o.rumbo;
  cam.t0 = performance.now(); cam.dur = 1000;
  const v = ultimaPos && ultimaPos.vel != null ? ultimaPos.vel : 0;
  cam.zoom = v > 17 ? 16 : v > 8 ? 17 : 18;          // más lejos a más velocidad
  if (!cam.raf) cam.raf = requestAnimationFrame(pasoCamara);
}
function pasoCamara(t) {
  cam.raf = 0;
  if (!guiando || !navMapa || !navAbierta || !cam.hasta) return;
  const k = Math.min(1, (t - cam.t0) / cam.dur);
  const dr = ((cam.rumboHasta - cam.rumboDesde + 540) % 360) - 180;
  cam.vis = { lat: cam.desde.lat + (cam.hasta.lat - cam.desde.lat) * k, lng: cam.desde.lng + (cam.hasta.lng - cam.desde.lng) * k };
  cam.rumboVis = (cam.rumboDesde + dr * k + 360) % 360;
  colocarCamara(cam.vis, cam.rumboVis, cam.zoom);
  if (k < 1) cam.raf = requestAnimationFrame(pasoCamara);
}
function colocarCamara(pos, rumbo, zoom) {
  if (navSeguir) {
    // El vehículo queda abajo de la pantalla para ver lo que viene adelante
    const alto = navMapa.getSize().y;
    const mpp = 156543.03392 * Math.cos(pos.lat * Math.PI / 180) / Math.pow(2, zoom);
    const centro = proyectar(pos, rumbo, alto * 0.27 * mpp);
    if (navMapa.setBearing) navMapa.setBearing(360 - rumbo);
    navMapa.setView([centro.lat, centro.lng], zoom, { animate: false });
  }
  if (navTaxi) {
    navTaxi.setLatLng([pos.lat, pos.lng]);
    girarTaxi(rumbo);
  }
}
function girarTaxi(rumbo) {
  const svg = navTaxi && navTaxi.getElement() && navTaxi.getElement().querySelector("svg");
  const giro = navMapa && navMapa.getBearing ? navMapa.getBearing() : 0;
  if (svg && rumbo != null) svg.style.transform = `rotate(${(rumbo + giro) % 360}deg)`;
}

function iniciarGuia(conVoz = true) {
  if (!srv || !ruta || guiando) return;
  guiando = true;
  srv.guia = srv.fase; guardar(CLAVE, srv);
  navSeguir = true; $("navCentrar") && $("navCentrar").classList.add("hidden");
  cam.vis = null; cam.rumboVis = null; anunciados = new Set();
  pantallaEncendida(true);
  panelDibujado = null;
  const o = objetivo();
  if (conVoz && av) {
    const ins = instruccion(av.siguiente && av.siguiente.tipo !== "arrive" ? av.siguiente : null, o ? o.texto : "");
    hablar(`Iniciando ruta ${srv.fase === "destino" ? "al destino" : "hacia el pasajero"}. ${textoDist(av.faltaM)}, ${textoMin(av.faltaS)}. ${ins.texto}.`);
  }
  moverCamara();
  actualizarNav();
}
function salirGuia() {
  guiando = false;
  if (srv) { delete srv.guia; guardar(CLAVE, srv); }
  if (cam.raf) cancelAnimationFrame(cam.raf); cam.raf = 0;
  if (navMapa && navMapa.setBearing) navMapa.setBearing(0);
  pantallaEncendida(false);
  if (VOZ) VOZ.detener().catch(() => {}); else { try { speechSynthesis.cancel(); } catch (e) {} }
  panelDibujado = null; ajustarVista = true;
  actualizarNav();
}

// Indicaciones por voz antes de cada maniobra (~500 m, ~150 m y al llegar a la esquina)
function anunciar() {
  if (!guiando || !ruta || !av || !av.siguiente) return;
  const sig = av.siguiente, d = av.distSiguiente, o = objetivo();
  const ins = instruccion(sig.tipo === "arrive" ? null : sig, o ? o.texto : "");
  const frase = ins.texto.charAt(0).toLowerCase() + ins.texto.slice(1);
  const clave = `${rutaN}|${sig.idx}|`;
  const marcas = [["lejos", 650, 350], ["cerca", 230, 90], ["ya", 45, -1]];
  for (const [n, max, min] of marcas) {
    if (d <= max && d > min && !anunciados.has(clave + n)) {
      anunciados.add(clave + n);
      if (n === "ya") hablar(sig.tipo === "arrive" ? ins.texto : `${ins.texto}.`);
      else hablar(`En ${d >= 1000 ? (d / 1000).toFixed(1).replace(".", ",") + " kilómetros" : Math.round(d / 50) * 50 + " metros"}, ${frase}.`);
      break;
    }
  }
}

function conViaje() { return !!srv && !srv.cerrando && !!(srv.recojo || srv.destino); }
function objetivo() {
  if (!conViaje()) return null;
  if (srv.fase === "destino") return { texto: srv.destino, pos: srv.destinoPos || null, campo: "destinoPos" };
  if (srv.fase === "recojo") return { texto: srv.recojo, pos: srv.recojoPos || null, campo: "recojoPos" };
  return null;
}
function telefono(c) { const d = String(c || "").replace(/\D/g, ""); return d.length === 9 ? "51" + d : d; }
function linkGoogle(texto, pos) {
  const t = String(texto || "").trim();
  const dest = pos ? `${pos.lat},${pos.lng}` : encodeURIComponent(/cusco|arequipa|aeropuerto/i.test(t) ? `${t}, Perú` : `${t}, Espinar, Cusco, Perú`);
  return `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=driving&dir_action=navigate`;
}
const nombrePasajero = () => srv && srv.pasajero ? srv.pasajero.split("(")[0].trim() : "";

// Punto del recojo o destino: el exacto (si el pasajero compartió su ubicación) o el lugar buscado en el mapa
// Lugares de la empresa (gerencia > Lugares): si el pedido no trae punto, se busca primero ahí por el nombre
async function lugarDeEmpresa(texto) {
  const n = t => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
  const buscado = n(String(texto || "").replace(/\s*\(.*\)\s*$/, ""));
  if (!buscado) return null;
  try {
    const snap = await getDocs(query(collection(db, "lugares"), where("estado", "==", "activo")));
    let mejor = null;
    snap.forEach(d => { const l = d.data(); const nl = n(l.nombre); if (l.lat != null && nl && (nl === buscado || buscado.includes(nl) || nl.includes(buscado))) mejor = mejor || { lat: l.lat, lng: l.lng }; });
    return mejor;
  } catch (e) { return null; }
}

async function ubicarObjetivo(o) {
  if (o.pos) return o.pos;
  if (srv["sinPunto_" + o.campo]) return null;
  const p = (await lugarDeEmpresa(o.texto)) || (await ubicarLugar(o.texto));
  if (!srv) return null;
  if (!p) { srv["sinPunto_" + o.campo] = true; guardar(CLAVE, srv); return null; }
  srv[o.campo] = p; guardar(CLAVE, srv);
  updateDoc(doc(db, "servicios", srv.id), { [o.campo]: p }).catch(() => {});
  return p;
}

async function asegurarRuta(forzar = false) {
  const o = objetivo();
  if (!o || !ultimaPos || calculando || !navigator.onLine) return;
  if (ruta && ruta.fase === srv.fase && !forzar) return;
  if (Date.now() - ultimoCalculoMs < (forzar ? RECALCULO_MIN_MS : 5000)) return;
  calculando = true; ultimoCalculoMs = Date.now();
  const fase = srv.fase, id = srv.id;
  pintar();
  try {
    const hasta = await ubicarObjetivo(o);
    if (!hasta) { errorRuta = "sinpunto"; return; }
    const r = await calcularRuta(ultimaPos, hasta);
    if (!srv || srv.id !== id || srv.fase !== fase) return;
    const nueva = !ruta || ruta.fase !== fase;
    ruta = { ...r, fase }; av = avance(ruta, ultimaPos); fueraN = 0; errorRuta = "";
    rutaN++;
    if (nueva && !guiando) { ajustarVista = true; navSeguir = true; }
    // Si venía guiando en esta etapa (por ejemplo, tras recargar la app), sigue guiando
    if (!guiando && srv.guia === fase && navAbierta) setTimeout(() => iniciarGuia(false), 50);
    if (guiando) moverCamara();
    setDoc(doc(db, "servicios", id, "ruta", "actual"), {
      fase, poly: r.poly, distM: r.distM, durS: r.durS, hasta: { lat: hasta.lat, lng: hasta.lng, aprox: !!hasta.aprox }, ms: Date.now()
    }).catch(() => {});
  } catch (e) {
    errorRuta = "sinruta";
  } finally {
    calculando = false;
    pintar();
  }
}

// El conductor marca a mano el punto (pedido sin ubicación): se guarda para él y para el pasajero
let marcandoPunto = false;
function ponerPuntoManual(pos) {
  const o = objetivo();
  if (!o || !srv) return;
  const p = { lat: Math.round(pos.lat * 1e6) / 1e6, lng: Math.round(pos.lng * 1e6) / 1e6, manual: true };
  marcandoPunto = false;
  srv[o.campo] = p;
  delete srv["sinPunto_" + o.campo];
  guardar(CLAVE, srv);
  updateDoc(doc(db, "servicios", srv.id), { [o.campo]: p }).catch(() => {});
  errorRuta = ""; ruta = null; av = null; ultimoCalculoMs = 0;
  navSeguir = true; $("navCentrar")?.classList.add("hidden");
  if (navigator.vibrate) navigator.vibrate(60);
  pintar();
  asegurarRuta();
}

// Se llama con cada posición nueva del GPS
function navegar() {
  const o = objetivo();
  if (!o || !ultimaPos) return;
  if (!ruta || ruta.fase !== srv.fase) asegurarRuta();
  else {
    av = avance(ruta, ultimaPos, av ? av.idx : null);
    const tolerancia = Math.max(45, Math.min(ultimaPos.acc || 0, 100));
    if (av && av.fueraM > tolerancia) {
      if (++fueraN >= 2) {
        if (guiando && !calculando && Date.now() - ultimoCalculoMs >= RECALCULO_MIN_MS) hablar("Recalculando la ruta.");
        asegurarRuta(true);
      }
    }
    else fueraN = 0;
    anunciar();
  }
  moverCamara();
  // La llegada la marca el conductor con «Ya llegué», que solo aparece cerca del punto (pintarPanelNav).
  // (Antes se marcaba sola a LLEGADA_M; se dejó al botón para que el aviso al pasajero sea a propósito.)
}

async function cambiarFase(fase) {
  if (!srv) return;
  // Cada etapa se inicia con su botón «Iniciar viaje» (como Google Maps)
  if (guiando) salirGuia();
  srv.fase = fase;
  ruta = null; av = null; fueraN = 0; cercaN = 0; ultimoCalculoMs = 0; errorRuta = "";
  guardar(CLAVE, srv);
  pintar();
  const id = srv.id;
  if (fase === "en_punto") setDoc(doc(db, "servicios", id, "ruta", "actual"), { fase, poly: "", ms: Date.now() }).catch(() => {});
  try { await updateDoc(doc(db, "servicios", id), { fase, faseMs: Date.now() }); }
  catch (e) { /* se vuelve a enviar junto con la próxima posición */ }
  if (fase === "destino") { abrirNav(); asegurarRuta(); }
}

async function llegue() {
  await cambiarFase("en_punto");
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  avisarPasajero("llego", "waLlego");   // WhatsApp
  avisarLlegadaChat();                  // chat de la app (el pasajero lo ve en su enlace de seguimiento)
}

// Mensaje automático en el chat de la app: "Ya llegué…" (una sola vez por viaje)
async function avisarLlegadaChat() {
  if (!srv || srv.chatLlego) return;
  srv.chatLlego = true; guardar(CLAVE, srv);
  const texto = `🚕 Ya llegué al punto de recojo${srv.recojo ? ` (${srv.recojo})` : ""}. Te espero en la unidad #${srv.unidadNumero}, placa ${srv.placa}.`;
  try { await addDoc(collection(db, "servicios", srv.id, "mensajes"), { de: "chofer", texto, ms: Date.now(), auto: true }); }
  catch (e) { if (srv) { srv.chatLlego = false; guardar(CLAVE, srv); } }
}

// ---------------------------------------------------------------------------
// Chat con el pasajero y llamada (dentro de la app)
// ---------------------------------------------------------------------------
let dejarChat = null, noLeidos = 0, chatDeId = null;
function escucharChat() {
  if (!srv || chatDeId === srv.id) return;
  pararChat();
  chatDeId = srv.id;
  dejarChat = escucharNoLeidos(srv.id, "chofer", (n, ultimo) => {
    noLeidos = chatAbierto() ? 0 : n;
    pintarContacto();
    if (ultimo && !chatAbierto()) {
      if (navigator.vibrate) navigator.vibrate([150, 80, 150]);
      avisoFlotante(`💬 Pasajero: ${ultimo.texto}`, abrirChatPasajero);
    }
  });
}
function pararChat() {
  if (dejarChat) dejarChat();
  dejarChat = null; chatDeId = null; noLeidos = 0;
}
function abrirChatPasajero() {
  if (!srv) return;
  abrirChat({
    servicioId: srv.id, yo: "chofer",
    titulo: nombrePasajero() || "Pasajero",
    subtitulo: [srv.pasajeroContacto ? telTexto(srv.pasajeroContacto) : "", srv.recojo ? `Recojo: ${srv.recojo}` : ""].filter(Boolean).join(" · "),
    telefono: srv.pasajeroContacto,
    alLeer: () => { noLeidos = 0; pintarContacto(); }
  });
}
// Fila "Pasajero · número · Llamar · Chat" (en la navegación y en la tarjeta del portal)
function htmlContacto(idBadge) {
  const tel = telLink(srv && srv.pasajeroContacto);
  return `
    <div class="flex items-center gap-2 bg-[#f6f9f8] border border-slate-200 rounded-2xl px-3 py-2">
      <div class="min-w-0 flex-1">
        <p class="text-xs font-extrabold text-[#082022] truncate">${esc(nombrePasajero() || "Pasajero")}</p>
        <p class="text-[11px] text-slate-500 truncate">${srv && srv.pasajeroContacto ? esc(telTexto(srv.pasajeroContacto)) : "Sin número registrado"}</p>
      </div>
      ${tel ? `<a href="${tel}" class="shrink-0 flex items-center gap-1 bg-[#1fa855] text-white text-[11px] font-bold px-3 py-2 rounded-xl">
        <svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z"/></svg>Llamar</a>` : ""}
      <button type="button" data-chat="1" class="relative shrink-0 flex items-center gap-1 bg-[#082022] text-white text-[11px] font-bold px-3 py-2 rounded-xl">
        <svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M4 5h16v11H9l-5 4V5Z"/></svg>Chat
        <span id="${idBadge}" class="${noLeidos ? "" : "hidden"} absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center">${noLeidos}</span>
      </button>
    </div>`;
}
function pintarContacto() {
  ["navChatBadge", "srvChatBadge"].forEach(id => {
    const b = $(id);
    if (b) { b.textContent = noLeidos > 9 ? "9+" : String(noLeidos); b.classList.toggle("hidden", !noLeidos); }
  });
  // Tarjeta del portal
  let caja = $("srvContacto");
  const activo = !!srv && !srv.cerrando;
  if (!caja && activo) {
    caja = document.createElement("div");
    caja.id = "srvContacto";
    ui.enlaceBox.parentNode.insertBefore(caja, ui.enlaceBox);
  }
  if (caja) {
    if (!activo) { caja.innerHTML = ""; caja.dataset.id = ""; return; }
    if (caja.dataset.id !== srv.id) {
      caja.dataset.id = srv.id;
      caja.innerHTML = htmlContacto("srvChatBadge");
      caja.querySelector("[data-chat]").addEventListener("click", abrirChatPasajero);
      pintarContacto();
    }
  }
}
// Aviso flotante arriba de todo (también sobre el mapa de navegación); al tocarlo abre el chat
let avisoTimer = null;
function avisoFlotante(texto, alTocar) {
  let el = $("srvAvisoFlotante");
  if (!el) {
    el = document.createElement("button");
    el.id = "srvAvisoFlotante"; el.type = "button";
    el.className = "fixed left-3 right-3 z-[5500] text-left bg-[#082022] text-white text-sm font-bold rounded-2xl px-4 py-3 shadow-2xl border border-[#c5b496]/40 hidden";
    el.style.top = "calc(env(safe-area-inset-top,0px) + 90px)";
    document.body.appendChild(el);
  }
  el.textContent = texto.length > 120 ? texto.slice(0, 117) + "…" : texto;
  el.onclick = () => { el.classList.add("hidden"); if (alTocar) alTocar(); };
  el.classList.remove("hidden");
  clearTimeout(avisoTimer);
  avisoTimer = setTimeout(() => el.classList.add("hidden"), 6000);
}

// WhatsApp automático al pasajero (aceptado / llegó). Si no se puede, queda el botón manual.
async function avisarPasajero(evento, campo) {
  if (!srv || !srv.pasajeroContacto || srv[campo] === "ok" || srv[campo] === "enviando") return;
  const id = srv.id;
  srv[campo] = "enviando"; guardar(CLAVE, srv); pintar();
  const r = await avisarWhatsapp(evento, id);
  if (!srv || srv.id !== id) return;
  srv[campo] = r.ok ? "ok" : "fallo"; guardar(CLAVE, srv); pintar();
}

// ---------------------------------------------------------------------------
// Pantalla de navegación (ocupa toda la pantalla)
// ---------------------------------------------------------------------------
function crearNav() {
  if ($("navPantalla")) return;
  const el = document.createElement("div");
  el.id = "navPantalla";
  el.className = "hidden fixed inset-0 z-[5000] flex flex-col bg-[#eef2f1]";
  el.innerHTML = `
    <div class="bg-[#082022] text-white px-4 pb-3 flex items-center gap-3 shadow-lg relative z-[700]" style="padding-top:calc(env(safe-area-inset-top,0px) + 12px)">
      <div id="navFlecha" class="w-14 h-14 rounded-2xl bg-[#14504f] text-[#e7dcc6] text-3xl font-black flex items-center justify-center shrink-0">↑</div>
      <div class="min-w-0 flex-1">
        <p id="navDistPaso" class="text-2xl font-extrabold leading-none">—</p>
        <p id="navTexto" class="text-sm font-semibold text-white/85 mt-1 leading-snug">Calculando la ruta…</p>
      </div>
    </div>
    <div id="navLuego" class="hidden bg-[#14504f] text-white/90 text-xs font-bold px-4 py-1.5 relative z-[690] shadow"></div>
    <div class="relative flex-1 min-h-0">
      <div id="navMapa" class="absolute inset-0 z-0"></div>
      <button id="navVoz" type="button" aria-label="Voz" class="absolute right-3 top-3 z-[500] w-11 h-11 rounded-full bg-white text-lg shadow-md border border-slate-200 flex items-center justify-center"></button>
      <div id="navVel" class="hidden absolute left-3 bottom-7 z-[500] w-14 h-14 rounded-full bg-white border-2 border-slate-300 shadow-md flex flex-col items-center justify-center leading-none">
        <span id="navVelNum" class="text-lg font-extrabold text-[#082022]">0</span><span class="text-[8px] font-bold text-slate-500">km/h</span>
      </div>
      <button id="navCentrar" type="button" class="hidden absolute right-3 bottom-7 z-[500] bg-white text-[#2563eb] text-xs font-extrabold px-3.5 py-2.5 rounded-full shadow-md border border-slate-200">⌖ Volver a centrar</button>
    </div>
    <div id="navPanel" class="bg-white rounded-t-3xl -mt-4 relative z-[600] px-4 pt-3 space-y-2.5 shadow-[0_-10px_30px_-12px_rgba(8,32,34,.35)]" style="padding-bottom:calc(env(safe-area-inset-bottom,0px) + 30px)"></div>`;
  document.body.appendChild(el);
  $("navCentrar").addEventListener("click", () => {
    navSeguir = true; $("navCentrar").classList.add("hidden");
    if (guiando) { const o = objetivoCamara(); if (o) colocarCamara(cam.vis || o.pos, cam.rumboVis != null ? cam.rumboVis : o.rumbo, cam.zoom); }
    else if (ultimaPos && navMapa) navMapa.setView([ultimaPos.lat, ultimaPos.lng], Math.max(navMapa.getZoom(), 16));
  });
  const pintarVoz = () => { $("navVoz").textContent = vozActiva ? "🔊" : "🔇"; };
  pintarVoz();
  $("navVoz").addEventListener("click", () => {
    vozActiva = !vozActiva;
    try { localStorage.setItem("sh_voz", vozActiva ? "1" : "0"); } catch (e) {}
    pintarVoz();
    if (vozActiva) hablar("Indicaciones por voz activadas.");
    else if (VOZ) VOZ.detener().catch(() => {}); else { try { speechSynthesis.cancel(); } catch (e) {} }
  });
}

function abrirNav() {
  if (!conViaje()) return;
  crearNav();
  navAbierta = true;
  $("navPantalla").classList.remove("hidden");
  document.body.style.overflow = "hidden";
  if (!navMapa && typeof L !== "undefined") {
    // rotate: el mapa puede girar con el vehículo (complemento leaflet-rotate); sin él queda con el norte arriba
    navMapa = L.map("navMapa", { zoomControl: false, attributionControl: true, rotate: true, bearing: 0, touchRotate: false, rotateControl: false, shiftKeyRotate: false })
      .setView(ultimaPos ? [ultimaPos.lat, ultimaPos.lng] : [-14.7924, -71.4127], 16);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(navMapa);
    navMapa.on("dragstart", () => { navSeguir = false; $("navCentrar").classList.remove("hidden"); });
    // Marcar a mano el punto de recojo/destino cuando el pedido no trae ubicación
    navMapa.on("click", (ev) => { if (marcandoPunto) ponerPuntoManual({ lat: ev.latlng.lat, lng: ev.latlng.lng }); });
  }
  setTimeout(() => { if (navMapa) { navMapa.invalidateSize(); ajustarVista = true; actualizarNav(); } }, 80);
  panelDibujado = null;
  actualizarNav();
}
function cerrarNav() {
  navAbierta = false;
  const el = $("navPantalla");
  if (el) el.classList.add("hidden");
  document.body.style.overflow = "";
}
function limpiarNav() {
  if (guiando) salirGuia();
  cerrarNav();
  [navTaxi, navDestino, navLinea, navBorde, navRecta].forEach(c => { if (c && navMapa) navMapa.removeLayer(c); });
  navTaxi = navDestino = navLinea = navBorde = navRecta = null;
  ruta = null; av = null; errorRuta = ""; panelDibujado = null; tarjetaDibujada = null;
}

const svgFlechaTaxi = `<svg viewBox="0 0 40 40" width="40" height="40" style="transition:transform .6s ease"><circle cx="20" cy="20" r="17" fill="#2563eb" fill-opacity=".18"/><path d="M20 6 L30 31 L20 25 L10 31 Z" fill="#facc15" stroke="#082022" stroke-width="2" stroke-linejoin="round"/></svg>`;

function actualizarNav() {
  if (!navAbierta || !navMapa || !srv) return;
  const o = objetivo();

  // Taxi
  if (ultimaPos) {
    const ll = [ultimaPos.lat, ultimaPos.lng];
    if (!navTaxi) navTaxi = L.marker(ll, { icon: L.divIcon({ className: "", html: svgFlechaTaxi, iconSize: [40, 40], iconAnchor: [20, 20] }), zIndexOffset: 1000 }).addTo(navMapa);
    else if (!guiando) navTaxi.setLatLng(ll);          // en modo guía lo mueve la cámara, suave
    if (!guiando) girarTaxi(ultimaPos.rumbo);
  }
  // Punto de recojo o destino
  const punto = o && (o.pos || (ruta && ruta.hasta));
  if (punto) {
    const color = srv.fase === "destino" ? "#e11d48" : "#059669";
    const html = `<div style="width:22px;height:22px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${color};border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35)"></div>`;
    if (!navDestino) navDestino = L.marker([punto.lat, punto.lng], { icon: L.divIcon({ className: "", html, iconSize: [22, 22], iconAnchor: [11, 22] }) }).addTo(navMapa);
    else { navDestino.setLatLng([punto.lat, punto.lng]); navDestino.setIcon(L.divIcon({ className: "", html, iconSize: [22, 22], iconAnchor: [11, 22] })); }
  } else if (navDestino) { navMapa.removeLayer(navDestino); navDestino = null; }

  // Camino marcado (solo lo que falta)
  const tramo = ruta && o ? tramoRestante(ruta, av) : [];
  if (tramo.length > 1) {
    if (!navBorde) navBorde = L.polyline(tramo, { color: "#fff", weight: 10, opacity: .9, lineJoin: "round" }).addTo(navMapa);
    else navBorde.setLatLngs(tramo);
    if (!navLinea) navLinea = L.polyline(tramo, { color: "#2563eb", weight: 6, opacity: .95, lineJoin: "round" }).addTo(navMapa);
    else navLinea.setLatLngs(tramo);
  } else {
    if (navLinea) { navMapa.removeLayer(navLinea); navLinea = null; }
    if (navBorde) { navMapa.removeLayer(navBorde); navBorde = null; }
  }
  // Sin ruta por carretera: línea recta de referencia
  const recta = !ruta && punto && ultimaPos && errorRuta ? [[ultimaPos.lat, ultimaPos.lng], [punto.lat, punto.lng]] : null;
  if (recta) { if (!navRecta) navRecta = L.polyline(recta, { color: "#d97706", weight: 4, dashArray: "8 10" }).addTo(navMapa); else navRecta.setLatLngs(recta); }
  else if (navRecta) { navMapa.removeLayer(navRecta); navRecta = null; }

  // Vista: en modo guía la maneja la cámara; si no, primero toda la ruta y luego sigue al taxi
  if (guiando) { /* colocarCamara() */ }
  else if (ajustarVista && ultimaPos && (tramo.length > 1 || recta)) {
    ajustarVista = false;
    const b = L.latLngBounds(tramo.length > 1 ? tramo : recta).extend([ultimaPos.lat, ultimaPos.lng]);
    navMapa.fitBounds(b, { padding: [40, 40], maxZoom: 17 });
    navSeguir = false;
    setTimeout(() => { if (navAbierta && $("navCentrar").classList.contains("hidden")) { navSeguir = true; actualizarNav(); } }, 3500);
  } else if (navSeguir && ultimaPos) {
    navMapa.setView([ultimaPos.lat, ultimaPos.lng], Math.max(navMapa.getZoom(), 16), { animate: true });
  }

  // Indicación del próximo giro
  let flecha = "↑", dist = "—", texto = "Calculando la ruta…";
  if (srv.fase === "en_punto") { flecha = "◉"; dist = "Llegaste"; texto = `Espera al pasajero en ${srv.recojo || "el punto de recojo"}`; }
  else if (!ultimaPos) { texto = "Buscando señal GPS…"; }
  else if (ruta && av) {
    const ins = instruccion(av.siguiente && av.siguiente.tipo !== "arrive" ? av.siguiente : null, o ? o.texto : "");
    flecha = ins.flecha; texto = ins.texto; dist = av.distSiguiente < 15 ? "Ahora" : textoDist(av.distSiguiente);
    if (calculando) texto = "Recalculando la ruta…";
  } else if (errorRuta === "sinpunto") {
    flecha = "?"; texto = `No encontramos «${o ? o.texto : ""}» en el mapa`; dist = "Sin ruta";
  } else if (errorRuta === "sinruta" && punto) {
    flecha = "↗"; texto = navigator.onLine ? "No se pudo calcular el camino: sigue la línea naranja" : "Sin señal: sigue la línea naranja"; dist = textoDist(distancia(ultimaPos, punto));
  }
  $("navFlecha").textContent = flecha; $("navDistPaso").textContent = dist; $("navTexto").textContent = texto;

  // "Luego…": la maniobra que viene justo después (si está cerca de la siguiente)
  let luego = "";
  if (guiando && ruta && av && av.siguiente && av.siguiente.tipo !== "arrive") {
    const despues = ruta.pasos.find(p => p.idx > av.siguiente.idx && p.tipo !== "depart");
    if (despues && ruta.cum[despues.idx] - ruta.cum[av.siguiente.idx] < 300) {
      const i2 = instruccion(despues.tipo === "arrive" ? null : despues, o ? o.texto : "");
      luego = `Luego  ${i2.flecha}  ${i2.texto}`;
    }
  }
  $("navLuego").textContent = luego;
  $("navLuego").classList.toggle("hidden", !luego);
  // Velocímetro (solo en modo guía)
  $("navVel").classList.toggle("hidden", !guiando);
  if (guiando) $("navVelNum").textContent = ultimaPos && ultimaPos.vel != null && ultimaPos.vel >= 0 ? Math.round(ultimaPos.vel * 3.6) : 0;

  pintarPanelNav(o, punto);
}

function resumenRuta() {
  if (!ruta || !av) return "";
  const llega = new Date(Date.now() + av.faltaS * 1000).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" });
  return `${textoDist(av.faltaM)} · ${textoMin(av.faltaS)} · llegas ${llega}`;
}

function pintarPanelNav(o, punto) {
  const panel = $("navPanel");
  if (!panel) return;
  // "Ya llegué" solo aparece cerca del punto de recojo (150 m, más si el GPS es impreciso o el punto es de referencia)
  const umbral = Math.max(punto && punto.aprox ? 250 : 150, ultimaPos && ultimaPos.acc ? Math.min(ultimaPos.acc * 2, 300) : 0);
  const distRecojo = srv.fase === "recojo" && punto && ultimaPos ? distancia(ultimaPos, punto) : null;
  const cerca = distRecojo !== null && distRecojo <= umbral;
  if (cerca && !srv.avisoCercaDado) {
    srv.avisoCercaDado = true; guardar(CLAVE, srv);
    if (navigator.vibrate) navigator.vibrate([120, 80, 120]);
    if (guiando) hablar("Estás llegando al punto de recojo. Cuando veas al pasajero, toca Ya llegué.");
  }
  const cercaDestino = srv.fase === "destino" && !!ruta && !!av && av.faltaM <= 300;
  if (cercaDestino && guiando && !srv.avisoDestinoDado) {
    srv.avisoDestinoDado = true; guardar(CLAVE, srv);
    hablar(`Estás llegando a tu destino, ${srv.destino || ""}.`);
  }
  const clave = `${srv.fase}|${srv.waLlego || ""}|${errorRuta}|${!!ruta}|${marcandoPunto}|${cerca}|${guiando}|${cercaDestino}`;
  if (clave !== panelDibujado && guiando && (srv.fase === "recojo" || srv.fase === "destino")) {
    // Barra compacta mientras guía (como Google Maps): hora de llegada, lo que falta, salir y chat
    panelDibujado = clave;
    panel.innerHTML = `
      <div class="flex items-center gap-3">
        <button type="button" data-nav="salirGuia" aria-label="Salir de la navegación" class="w-12 h-12 rounded-full bg-[#f2f6f5] border border-slate-200 text-lg font-extrabold shrink-0">✕</button>
        <div class="flex-1 min-w-0 text-center">
          <p id="navEta" class="text-2xl font-extrabold text-emerald-700 leading-none">—</p>
          <p id="navFalta" class="text-xs font-semibold text-slate-600 mt-1">Calculando…</p>
        </div>
        <button type="button" data-chat="1" aria-label="Chat con el pasajero" class="relative w-12 h-12 rounded-full bg-[#082022] text-white text-lg shrink-0">💬<span id="navChatBadge" class="${noLeidos ? "" : "hidden"} absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center">${noLeidos}</span></button>
      </div>
      ${srv.fase === "recojo" && cerca ? `<button type="button" data-nav="llegue" class="w-full py-3.5 rounded-xl bg-emerald-600 text-white font-extrabold text-sm shadow-lg shadow-emerald-600/25">Ya llegué · avisar al pasajero</button>` : ""}
      ${srv.fase === "destino" && cercaDestino ? `<button type="button" data-nav="terminar" class="w-full py-3.5 rounded-xl bg-rose-600 text-white font-extrabold text-sm">Llegamos · terminar servicio</button>` : ""}
      <p class="text-[10px] text-slate-400 text-center truncate">${srv.fase === "destino" ? "Destino" : "Recojo"}: ${esc(o ? o.texto : "")}</p>`;
    panel.querySelectorAll("[data-chat]").forEach(b => b.addEventListener("click", abrirChatPasajero));
    panel.querySelectorAll("[data-nav]").forEach(b => b.addEventListener("click", () => {
      const a = b.dataset.nav;
      if (a === "salirGuia") salirGuia();
      else if (a === "llegue") { srv.llegadaAuto = true; llegue(); }
      else if (a === "terminar") ui.terminar.click();
    }));
  }
  else if (clave !== panelDibujado) {
    panelDibujado = clave;
    const pasoN = { recojo: 1, en_punto: 2, destino: 3 }[srv.fase] || 1;
    const etiqueta = { recojo: "Ve a recoger al pasajero", en_punto: "Espera al pasajero", destino: "Lleva al pasajero a su destino" }[srv.fase] || "";
    const cab = `
      <div class="flex items-center justify-between gap-2">
        <p class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Paso ${pasoN} de 3 · ${etiqueta}</p>
        <button type="button" data-nav="minimizar" class="text-[11px] font-bold text-[#14504f] px-2 py-1 rounded-lg bg-[#f2f8f7] border border-slate-200">Minimizar</button>
      </div>
      ${htmlContacto("navChatBadge")}`;
    const respaldo = errorRuta === "sinpunto" && o
      ? `<div class="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 space-y-2">
          <p>${marcandoPunto ? "<b>Toca en el mapa</b> el lugar exacto. Se trazará el camino y el pasajero también lo verá." : "Este lugar no tiene ubicación en el mapa. Márcalo tú (pregúntale al pasajero por el chat si no sabes dónde es)."}</p>
          <button type="button" data-nav="marcar" class="w-full py-2.5 rounded-xl ${marcandoPunto ? "bg-white border border-amber-300 text-amber-900" : "bg-amber-500 text-white"} font-bold text-xs">${marcandoPunto ? "Cancelar" : "📍 Marcar el punto en el mapa"}</button>
        </div>` : "";
    let cuerpo = "";
    if (srv.fase === "recojo") {
      cuerpo = `
        <p class="text-base font-extrabold text-[#082022] leading-tight">${esc(srv.recojo)}</p>
        <p id="navResumen" class="text-xs font-semibold text-slate-600"></p>
        ${ruta ? `<button type="button" data-nav="guiar" class="w-full py-3.5 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white font-extrabold text-base shadow-lg shadow-blue-600/30">▶ Iniciar viaje</button>` : ""}
        ${nombrePasajero() ? `<p class="text-[11px] text-slate-500">Pasajero: ${esc(nombrePasajero())}</p>` : ""}
        ${respaldo}
        ${cerca ? `
        <button type="button" data-nav="llegue" class="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm shadow-lg shadow-emerald-600/25">Ya llegué · avisar al pasajero</button>
        <p class="text-[10px] text-emerald-700 font-semibold text-center">Estás en el punto de recojo. Al tocar, el pasajero recibe un WhatsApp de que llegaste.</p>`
        : `<p class="text-[10px] text-slate-500 text-center">El botón «Ya llegué» aparecerá cuando estés a menos de ${Math.round(umbral / 10) * 10} m del punto de recojo.</p>`}`;
    } else if (srv.fase === "en_punto") {
      const msg = `Hola${nombrePasajero() ? " " + nombrePasajero() : ""}, soy ${srv.chofer} de Señor de Huanca. Ya llegué al punto de recojo (${srv.recojo}). Unidad #${srv.unidadNumero}, placa ${srv.placa}.`;
      const wa = srv.waLlego === "ok"
        ? `<p class="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">✓ Le avisamos al pasajero por WhatsApp que llegaste.</p>`
        : srv.waLlego === "enviando"
          ? `<p class="text-[11px] font-semibold text-sky-800 bg-sky-50 border border-sky-200 rounded-xl px-3 py-2">Avisando al pasajero por WhatsApp…</p>`
          : srv.pasajeroContacto
            ? `<a href="https://wa.me/${telefono(srv.pasajeroContacto)}?text=${encodeURIComponent(msg)}" target="_blank" class="block text-center py-3 rounded-xl bg-[#1fa855] text-white font-bold text-sm">Avisar al pasajero por WhatsApp</a>`
            : "";
      cuerpo = `
        <p class="text-base font-extrabold text-emerald-700 leading-tight">Llegaste al punto de recojo</p>
        <p class="text-xs text-slate-600">${esc(srv.recojo)}${nombrePasajero() ? " · " + esc(nombrePasajero()) : ""}</p>
        ${wa}
        <button type="button" data-fase="destino" class="w-full py-3.5 rounded-xl bg-[#082022] text-white font-bold text-sm">Pasajero a bordo · ir al destino</button>
        <button type="button" data-fase="recojo" class="w-full py-1 text-[10px] font-semibold text-slate-500 underline">Volver al paso anterior</button>`;
    } else {
      cuerpo = `
        <p class="text-base font-extrabold text-[#082022] leading-tight">${esc(srv.destino)}</p>
        <p id="navResumen" class="text-xs font-semibold text-slate-600"></p>
        ${ruta ? `<button type="button" data-nav="guiar" class="w-full py-3.5 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white font-extrabold text-base shadow-lg shadow-blue-600/30">▶ Iniciar viaje al destino</button>` : ""}
        ${respaldo}
        <button type="button" data-nav="terminar" class="w-full py-3 rounded-xl bg-rose-600 text-white font-bold text-sm">Llegamos · terminar servicio</button>`;
    }
    panel.innerHTML = cab + cuerpo;
    panel.querySelectorAll("[data-fase]").forEach(b => b.addEventListener("click", () => cambiarFase(b.dataset.fase)));
    panel.querySelectorAll("[data-chat]").forEach(b => b.addEventListener("click", abrirChatPasajero));
    panel.querySelectorAll("[data-nav]").forEach(b => b.addEventListener("click", () => {
      const a = b.dataset.nav;
      if (a === "minimizar") cerrarNav();
      else if (a === "llegue") { srv.llegadaAuto = true; llegue(); }
      else if (a === "guiar") iniciarGuia();
      else if (a === "marcar") { marcandoPunto = !marcandoPunto; if (marcandoPunto) { navSeguir = false; $("navCentrar").classList.remove("hidden"); } actualizarNav(); }
      else if (a === "terminar") ui.terminar.click();
    }));
  }
  const r = $("navResumen");
  if (r) r.textContent = ruta && av ? resumenRuta() : calculando ? "Calculando la ruta…" : (punto && ultimaPos ? `A ${textoDist(distancia(ultimaPos, punto))} en línea recta` : "");
  const eta = $("navEta");
  if (eta && ruta && av) {
    eta.textContent = new Date(Date.now() + av.faltaS * 1000).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" });
    $("navFalta").textContent = `${textoMin(av.faltaS)} · ${textoDist(av.faltaM)}`;
  }
}

// Tarjeta del portal: resumen del paso y botón para volver a la navegación
function pintarNavegacion() {
  const caja = $("srvNav"), cajaMapa = $("srvMapaBox");
  if (!caja || !cajaMapa) return;
  const activo = !!srv && !srv.cerrando;
  const viaje = conViaje();
  cajaMapa.classList.toggle("hidden", !activo || viaje);
  if (activo && !viaje) actualizarMapa();
  if (!viaje) { caja.classList.add("hidden"); caja.innerHTML = ""; tarjetaDibujada = null; if (navAbierta) cerrarNav(); return; }
  caja.classList.remove("hidden");

  if (tarjetaDibujada !== srv.fase) {
    tarjetaDibujada = srv.fase;
    const pasos = ["recojo", "en_punto", "destino"];
    const idx = Math.max(0, pasos.indexOf(srv.fase));
    const barra = ["Recoger", "Llegué", "Destino"].map((t, i) => `
      <div class="flex-1 text-center">
        <div class="mx-auto w-6 h-6 rounded-full text-[10px] font-extrabold flex items-center justify-center ${i < idx ? "bg-emerald-500 text-white" : i === idx ? "bg-[#082022] text-[#c5b496]" : "bg-slate-200 text-slate-400"}">${i < idx ? "✓" : i + 1}</div>
        <div class="text-[9px] font-bold mt-0.5 ${i <= idx ? "text-[#082022]" : "text-slate-400"}">${t}</div>
      </div>`).join(`<div class="flex-1 h-0.5 bg-slate-200 mt-3 -mx-4"></div>`);
    const lugar = srv.fase === "destino" ? srv.destino : srv.recojo;
    caja.innerHTML = `
      <div class="bg-[#f6f9f8] border border-slate-200 rounded-2xl p-3 space-y-2.5">
        <div class="flex items-start px-1">${barra}</div>
        <p class="text-sm font-extrabold text-[#082022]">${esc(lugar)}</p>
        <p id="srvNavDist" class="text-[11px] text-slate-600"></p>
        <button type="button" id="srvBtnAbrirNav" class="w-full py-3 rounded-xl bg-[#082022] hover:bg-[#0e3336] text-white font-bold text-sm">Abrir mapa de navegación</button>
      </div>`;
    $("srvBtnAbrirNav").addEventListener("click", abrirNav);
  }
  const d = $("srvNavDist");
  if (d) d.textContent = srv.fase === "en_punto" ? "Llegaste: espera al pasajero." : ruta && av ? resumenRuta() : calculando ? "Calculando la ruta…" : "";
  actualizarNav();
}

// Mini mapa para el servicio sin viaje asignado (solo la posición del taxi)
function actualizarMapa() {
  if (typeof L === "undefined") return;
  if (!mapa) {
    mapa = L.map("srvMapa", { zoomControl: false, attributionControl: false }).setView([-14.7924, -71.4127], 14);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19 }).addTo(mapa);
    setTimeout(() => mapa.invalidateSize(), 150);
  }
  if (ultimaPos) {
    const ll = [ultimaPos.lat, ultimaPos.lng];
    if (!mTaxi) mTaxi = L.circleMarker(ll, { radius: 9, color: "#fff", weight: 3, fillColor: "#eab308", fillOpacity: 1 }).addTo(mapa).bindTooltip("Tú");
    else mTaxi.setLatLng(ll);
    mapa.setView(ll, Math.max(mapa.getZoom(), 15), { animate: false });
  }
}
function limpiarMapa() {
  pararChat();
  if (mTaxi && mapa) mapa.removeLayer(mTaxi);
  mTaxi = null;
  limpiarNav();
}

// ---------------------------------------------------------------------------
// GPS
// ---------------------------------------------------------------------------
async function pedirPantallaEncendida() {
  if (nativo || !("wakeLock" in navigator)) return;
  try { wake = await navigator.wakeLock.request("screen"); } catch (e) {}
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && srv && !srv.cerrando && !nativo) pedirPantallaEncendida();
});

async function empezarGps() {
  if (watchId !== null) return;
  if (nativo && BG) {
    try {
      watchId = await BG.addWatcher({
        backgroundTitle: "Servicio en curso",
        backgroundMessage: "Compartiendo tu ubicación con la central de Señor de Huanca",
        requestPermissions: true, stale: false, distanceFilter: 8
      }, (loc, err) => {
        if (err) {
          if (err.code === "NOT_AUTHORIZED") {
            aviso("Activa el permiso de ubicación para la app (Permitir siempre o Mientras se usa).", "error");
            try { BG.openSettings(); } catch (e) {}
          }
          return;
        }
        recibir({ lat: loc.latitude, lng: loc.longitude, acc: loc.accuracy, vel: loc.speed, rumbo: loc.bearing, ms: loc.time || Date.now() });
      });
    } catch (e) { aviso("No se pudo iniciar el GPS de la app: " + (e.message || e), "error"); }
    return;
  }
  if (!("geolocation" in navigator)) { aviso("Este celular no permite compartir la ubicación desde el navegador.", "error"); return; }
  watchId = navigator.geolocation.watchPosition(
    p => recibir({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, vel: p.coords.speed, rumbo: p.coords.heading, ms: p.timestamp || Date.now() }),
    e => {
      const t = e.code === 1 ? "Diste permiso denegado a la ubicación. Actívalo en la configuración del navegador." : e.code === 3 ? "El GPS tarda en responder; sigue intentando…" : "No se pudo leer el GPS.";
      aviso(t, e.code === 3 ? "alerta" : "error");
    },
    { enableHighAccuracy: true, maximumAge: 3000, timeout: 30000 }
  );
  pedirPantallaEncendida();
}

async function detenerGps() {
  if (watchId === null) return;
  try {
    if (nativo && BG) await BG.removeWatcher({ id: watchId });
    else navigator.geolocation.clearWatch(watchId);
  } catch (e) {}
  watchId = null;
  if (wake) { try { await wake.release(); } catch (e) {} wake = null; }
}

function recibir(p) {
  if (!srv || srv.cerrando) return;
  // Rumbo: el del GPS, o calculado con el movimiento (algunos celulares no lo dan)
  if (p.rumbo == null || isNaN(p.rumbo)) {
    p.rumbo = ultimaPos && distancia(ultimaPos, p) > 4 ? rumboEntre(ultimaPos, p) : (ultimaPos ? ultimaPos.rumbo : null);
  }
  // Velocidad: la del GPS, o calculada con el movimiento (para el velocímetro y el zoom de la navegación)
  if ((p.vel == null || isNaN(p.vel)) && ultimaPos && p.ms > ultimaPos.ms) {
    const dt = (p.ms - ultimaPos.ms) / 1000;
    if (dt >= 0.5 && dt <= 30) p.vel = distancia(ultimaPos, p) / dt;
  }
  ultimaPos = p;
  navegar();
  const r = n => Math.round(n * 1e6) / 1e6;
  pendientes.push([r(p.lat), r(p.lng), Math.round(p.ms), p.vel == null ? null : Math.round(p.vel * 10) / 10, p.acc == null ? null : Math.round(p.acc)]);
  guardar(clavePts(srv.id), pendientes);
  if (ui.msg.textContent.startsWith("El GPS tarda")) aviso("");
  enviar(false);
  pintar();
}

// ---------------------------------------------------------------------------
// Envío a la central
// ---------------------------------------------------------------------------
async function enviar(forzar) {
  if (!srv || enviando || !navigator.onLine) { pintar(); return; }
  const ahora = Date.now();
  const desde = ahora - ultimoEnvio.ms;
  const movio = !ultimaPos || ultimoEnvio.lat === null || distancia(ultimoEnvio, ultimaPos) >= DIST_MIN_M;
  const tocaPos = !!ultimaPos && (forzar || (desde >= ENVIO_MIN_MS && movio) || desde >= ENVIO_MAX_MS);
  const tocaTramo = pendientes.length > 0 && (forzar || ahora - ultimoTramoMs >= TRAMO_MS || pendientes.length >= TRAMO_MAX_PTS);
  if (!tocaPos && !tocaTramo) return;

  enviando = true;
  try {
    if (tocaTramo) {
      const lote = pendientes.slice(0, 400);
      await addDoc(collection(db, "servicios", srv.id, "tramos"), {
        desdeMs: lote[0][2], hastaMs: lote[lote.length - 1][2], n: lote.length,
        pts: lote.map(a => ({ la: a[0], lo: a[1], t: a[2], v: a[3], p: a[4] }))
      });
      pendientes.splice(0, lote.length);
      guardar(clavePts(srv.id), pendientes);
      srv.puntos = (srv.puntos || 0) + lote.length;
      guardar(CLAVE, srv);
      ultimoTramoMs = ahora;
    }
    if (ultimaPos) {
      await updateDoc(doc(db, "servicios", srv.id), {
        ultimaPos: { lat: ultimaPos.lat, lng: ultimaPos.lng, acc: ultimaPos.acc ?? null, vel: ultimaPos.vel ?? null, rumbo: ultimaPos.rumbo ?? null, ms: ultimaPos.ms },
        actualizadoMs: ahora, puntos: srv.puntos || 0, ...(srv.fase ? { fase: srv.fase } : {})
      });
      ultimoEnvio = { ms: ahora, lat: ultimaPos.lat, lng: ultimaPos.lng };
    }
    ultimoOkMs = ahora;
    if (/Retomando|Sin conexión|Sin señal|Señal recuperada/.test(ui.msg.textContent)) aviso("");
  } catch (e) {
    if (e && e.code === "not-found") { enviando = false; servicioBorrado(); return; }
    if (esFallaDeRed(e)) aviso("Sin conexión con la central: la ubicación se guarda y se enviará al volver la señal.", "alerta");
    else aviso(`No se pudo enviar la ubicación a la central (${e.code || e.message || e}). Se reintentará sola.`, "error");
  } finally {
    enviando = false;
    pintar();
  }
  // Si quedaron muchos puntos (venía de una zona sin señal), sigue subiendo
  if (pendientes.length >= TRAMO_MAX_PTS && navigator.onLine) setTimeout(() => enviar(true), 500);
}

window.addEventListener("online", () => { aviso("Señal recuperada: enviando tu recorrido…", "ok"); if (srv && srv.cerrando) cerrar(); else enviar(true); });
window.addEventListener("offline", () => { aviso("Sin señal: tu recorrido se sigue guardando en el celular.", "alerta"); pintar(); });
// Cada 15 s: envío pendiente y revisión de llegada (un taxi detenido no genera posiciones nuevas)
setInterval(() => { if (srv && !srv.cerrando) { navegar(); enviar(false); } else if (srv && srv.cerrando) cerrar(); }, 15000);

// ---------------------------------------------------------------------------
// Iniciar / terminar
// ---------------------------------------------------------------------------
// asignado: servicio que creó gerencia al asignar un retorno (ya tiene su enlace); si no, uno nuevo
async function iniciarServicio(asignado) {
  if (!unidad) return;
  if (!navigator.onLine) { aviso("Necesitas señal para iniciar el servicio. Inténtalo de nuevo en un lugar con cobertura.", "error"); return; }
  ui.iniciar.disabled = true; ui.iniciar.textContent = "Iniciando…";
  try {
    const ahora = Date.now();
    let nuevo;
    if (asignado) {
      nuevo = {
        id: asignado.id, token: asignado.token, unidadId: unidad.id, unidadNumero: unidad.numero, placa: unidad.placa, chofer: unidad.chofer, inicioMs: ahora, puntos: 0,
        // Datos del viaje para la navegación: primero al recojo, luego al destino
        recojo: asignado.recojo || "", destino: asignado.destino || "", recojoPos: asignado.recojoPos || null, destinoPos: asignado.destinoPos || null,
        pasajero: asignado.pasajero || "", pasajeroContacto: asignado.pasajeroContacto || "", fase: "recojo"
      };
      await updateDoc(doc(db, "servicios", asignado.id), {
        estado: "activo", inicioMs: ahora, actualizadoMs: ahora, chofer: unidad.chofer, placa: unidad.placa, origen: nativo ? "app" : "web",
        fase: "recojo", faseMs: ahora, choferTelefono: unidad.telefono || ""
      });
    } else {
      const ref = doc(collection(db, "servicios"));
      nuevo = { id: ref.id, token: token(), unidadId: unidad.id, unidadNumero: unidad.numero, placa: unidad.placa, chofer: unidad.chofer, inicioMs: ahora, puntos: 0 };
      await setDoc(ref, {
        unidadId: nuevo.unidadId, unidadNumero: nuevo.unidadNumero, placa: nuevo.placa, chofer: nuevo.chofer,
        token: nuevo.token, estado: "activo", inicioMs: ahora, finMs: null, ultimaPos: null,
        actualizadoMs: ahora, puntos: 0, origen: nativo ? "app" : "web", choferTelefono: unidad.telefono || ""
      });
    }
    srv = nuevo; pendientes = []; ultimaPos = null; ultimoEnvio = { ms: 0, lat: null, lng: null }; ultimoTramoMs = Date.now(); ultimoOkMs = 0;
    guardar(CLAVE, srv); guardar(clavePts(srv.id), pendientes);
    aviso(nativo ? "Servicio iniciado. Puedes apagar la pantalla: la ubicación se seguirá enviando." : "Servicio iniciado. Deja esta pantalla abierta mientras dure el viaje.", "ok");
    await empezarGps();
    escucharChat();
    if (asignado) {
      // Viaje asignado: se abre el mapa con la ruta y el pasajero recibe su enlace por WhatsApp
      abrirNav();
      avisarPasajero("aceptado", "waAceptado");
    }
  } catch (e) {
    aviso("No se pudo iniciar el servicio: " + (e.message || e), "error");
  } finally {
    ui.iniciar.disabled = false; ui.iniciar.textContent = "Iniciar servicio";
    pintar();
  }
}
ui.iniciar.addEventListener("click", () => iniciarServicio(null));
// Viaje aceptado desde la pestaña "Viajes" (viajes.js): se inicia de inmediato
document.addEventListener("sh:iniciarAsignado", (e) => { if (e.detail && !srv) iniciarServicio(e.detail); });

// Servicios que la central asignó a esta unidad (retornos), listos para iniciar
let asignados = [];
function pintarAsignados() {
  const caja = $("srvAsignados");
  if (!caja) return;
  if (srv || !asignados.length) { caja.innerHTML = ""; caja.classList.add("hidden"); return; }
  caja.classList.remove("hidden");
  caja.innerHTML = asignados.map(a => `
    <div class="bg-amber-50 border border-amber-200 rounded-2xl p-3 space-y-2">
      <p class="text-[10px] font-bold uppercase tracking-wider text-amber-800">Servicio asignado por la central</p>
      <p class="text-sm font-extrabold text-[#082022]">${esc(a.recojo || "Recojo")} → ${esc(a.destino || "Destino")}</p>
      <p class="text-[11px] text-slate-600">${esc(a.horario || "")}${a.pasajero ? " · " + esc(a.pasajero) : ""}${a.notas ? " · " + esc(a.notas) : ""}</p>
      <button type="button" data-asignado="${a.id}" class="w-full py-2.5 rounded-xl bg-[#082022] hover:bg-[#0e3336] text-white font-bold text-xs">Iniciar este servicio</button>
    </div>`).join("");
  caja.querySelectorAll("[data-asignado]").forEach(b => b.addEventListener("click", () => {
    const a = asignados.find(x => x.id === b.dataset.asignado);
    if (a) iniciarServicio(a);
  }));
}
let dejarDeEscuchar = null;
function escucharAsignados() {
  if (dejarDeEscuchar) dejarDeEscuchar();
  asignados = [];
  dejarDeEscuchar = onSnapshot(query(collection(db, "servicios"), where("unidadId", "==", unidad.id)), (snap) => {
    asignados = [];
    snap.forEach(d => { const x = d.data(); if (x.estado === "asignado") asignados.push({ id: d.id, ...x }); });
    asignados.sort((a, b) => (a.creadoMs || 0) - (b.creadoMs || 0));
    pintarAsignados();
  });
}

ui.terminar.addEventListener("click", async () => {
  if (!srv) return;
  await detenerGps();
  srv.cerrando = true;
  guardar(CLAVE, srv);
  pintar();
  cerrar();
});

let cerrandoAhora = false;
async function cerrar() {
  if (!srv || !srv.cerrando || cerrandoAhora || !navigator.onLine) { pintar(); return; }
  cerrandoAhora = true;
  try {
    const esperar = async () => { while (enviando) await new Promise(r => setTimeout(r, 300)); };
    await esperar();
    while (pendientes.length) {
      await esperar();
      const antes = pendientes.length;
      await enviar(true);
      if (!srv) return;                       // el servicio ya no existía en la central
      if (pendientes.length >= antes) throw Object.assign(new Error("no se pudo subir el recorrido"), { code: navigator.onLine ? "envio" : "unavailable" });
    }
    await updateDoc(doc(db, "servicios", srv.id), { estado: "terminado", finMs: Date.now(), puntos: srv.puntos || 0 });
    guardar(clavePts(srv.id), null);
    guardar(CLAVE, null);
    srv = null; ultimaPos = null; limpiarMapa();
    aviso("Servicio terminado. El recorrido quedó guardado.", "ok");
  } catch (e) {
    if (e && e.code === "not-found") servicioBorrado();
    else if (esFallaDeRed(e)) aviso("No hay señal para cerrar el servicio. Se cerrará solo al recuperar la cobertura.", "alerta");
    else aviso(`No se pudo cerrar el servicio (${e.code || e.message || e}). Se reintentará solo en unos segundos.`, "error");
  } finally {
    cerrandoAhora = false;
    pintar();
  }
}

ui.copiar.addEventListener("click", async () => {
  if (!srv) return;
  try { await navigator.clipboard.writeText(enlaceSeguimiento()); ui.copiar.textContent = "¡Copiado!"; }
  catch (e) { ui.copiar.textContent = "No se pudo copiar"; }
  setTimeout(() => { ui.copiar.textContent = "Copiar enlace"; }, 1500);
});

// No se puede cambiar de unidad con un servicio en curso
document.getElementById("btnSalir")?.addEventListener("click", (e) => {
  if (srv && !srv.cerrando) {
    e.preventDefault(); e.stopImmediatePropagation();
    aviso("Termina el servicio antes de cambiar de unidad.", "alerta");
    ui.card.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}, true);

// ---------------------------------------------------------------------------
// Unidad en turno (la avisa chofer.html). Si había un servicio abierto, se retoma.
// ---------------------------------------------------------------------------
document.addEventListener("sh:unidad", async (e) => {
  const nueva = e.detail;
  if (unidad && unidad.id === nueva.id) { unidad = nueva; return; }   // misma unidad: solo datos actualizados
  // Ingresó otra unidad/conductor: se suelta todo lo del anterior (cada conductor es independiente)
  if (unidad) { await detenerGps(); limpiarMapa(); aviso(""); }
  unidad = nueva;
  CLAVE = CLAVE_BASE + "_" + unidad.id;
  srv = leer(CLAVE);
  if (srv && srv.unidadId && srv.unidadId !== unidad.id) srv = null;
  pendientes = srv ? (leer(clavePts(srv.id)) || []) : [];
  ultimaPos = null; ultimoEnvio = { ms: 0, lat: null, lng: null }; ultimoOkMs = 0;
  escucharAsignados();
  if (srv && srv.cerrando) cerrar();
  else if (srv) { aviso("Retomando tu servicio en curso…", "info"); empezarGps(); escucharChat(); if (conViaje()) abrirNav(); }
  pintar();
});

pintar();
