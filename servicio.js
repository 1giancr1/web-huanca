// Servicio en curso: el chofer comparte su ubicación mientras atiende a un pasajero.
// - En la app de Android (Capacitor) usa el plugin de ubicación en segundo plano:
//   sigue enviando con la pantalla apagada y muestra una notificación "Servicio en curso".
// - En el navegador usa el GPS del navegador y mantiene la pantalla encendida.
// - Sin señal: los puntos se guardan en el celular y se envían al recuperar cobertura.
// Datos en Firestore:
//   servicios/{id}            → unidad, chofer, estado, token del enlace, última posición
//   servicios/{id}/tramos/{…} → lotes de puntos del recorrido
import { db, doc, setDoc, updateDoc, addDoc, collection, query, where, onSnapshot, generarTokenSeguimiento, enlaceSeguimiento as enlaceDe, esc } from "./firebase-config.js";

const enApp = !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === "function" && window.Capacitor.isNativePlatform());
// En la app el portal se carga desde la web: el plugin se toma de Capacitor.Plugins
// (registerPlugin no existe en ese caso)
const BG = enApp
  ? ((window.Capacitor.Plugins && window.Capacitor.Plugins.BackgroundGeolocation) ||
     (typeof window.Capacitor.registerPlugin === "function" ? window.Capacitor.registerPlugin("BackgroundGeolocation") : null))
  : null;
// Solo se considera "nativo" (sigue con la pantalla apagada) si el plugin está disponible
const nativo = !!BG;

const CLAVE = "sh_servicio_activo";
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
let srv = leer(CLAVE);             // servicio activo guardado en el celular
let pendientes = srv ? (leer(clavePts(srv.id)) || []) : [];
let watchId = null, wake = null, enviando = false;
let ultimaPos = null, ultimoEnvio = { ms: 0, lat: null, lng: null }, ultimoTramoMs = Date.now(), ultimoOkMs = 0;

function leer(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }
function guardar(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function clavePts(id) { return "sh_servicio_pts_" + id; }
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
  pintarAsignados();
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
    ui.detalle.textContent = `Quedan ${pendientes.length} punto(s) por enviar. Se cerrará solo al recuperar la señal.`;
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
  ultimaPos = p;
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
        actualizadoMs: ahora, puntos: srv.puntos || 0
      });
      ultimoEnvio = { ms: ahora, lat: ultimaPos.lat, lng: ultimaPos.lng };
    }
    ultimoOkMs = ahora;
    if (/Retomando|Sin conexión|Sin señal|Señal recuperada/.test(ui.msg.textContent)) aviso("");
  } catch (e) {
    aviso("Sin conexión con la central: la ubicación se guarda y se enviará al volver la señal.", "alerta");
  } finally {
    enviando = false;
    pintar();
  }
  // Si quedaron muchos puntos (venía de una zona sin señal), sigue subiendo
  if (pendientes.length >= TRAMO_MAX_PTS && navigator.onLine) setTimeout(() => enviar(true), 500);
}

window.addEventListener("online", () => { aviso("Señal recuperada: enviando tu recorrido…", "ok"); if (srv && srv.cerrando) cerrar(); else enviar(true); });
window.addEventListener("offline", () => { aviso("Sin señal: tu recorrido se sigue guardando en el celular.", "alerta"); pintar(); });
setInterval(() => { if (srv && !srv.cerrando) enviar(false); else if (srv && srv.cerrando) cerrar(); }, 15000);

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
      nuevo = { id: asignado.id, token: asignado.token, unidadId: unidad.id, unidadNumero: unidad.numero, placa: unidad.placa, chofer: unidad.chofer, inicioMs: ahora, puntos: 0 };
      await updateDoc(doc(db, "servicios", asignado.id), {
        estado: "activo", inicioMs: ahora, actualizadoMs: ahora, chofer: unidad.chofer, placa: unidad.placa, origen: nativo ? "app" : "web"
      });
    } else {
      const ref = doc(collection(db, "servicios"));
      nuevo = { id: ref.id, token: token(), unidadId: unidad.id, unidadNumero: unidad.numero, placa: unidad.placa, chofer: unidad.chofer, inicioMs: ahora, puntos: 0 };
      await setDoc(ref, {
        unidadId: nuevo.unidadId, unidadNumero: nuevo.unidadNumero, placa: nuevo.placa, chofer: nuevo.chofer,
        token: nuevo.token, estado: "activo", inicioMs: ahora, finMs: null, ultimaPos: null,
        actualizadoMs: ahora, puntos: 0, origen: nativo ? "app" : "web"
      });
    }
    srv = nuevo; pendientes = []; ultimaPos = null; ultimoEnvio = { ms: 0, lat: null, lng: null }; ultimoTramoMs = Date.now(); ultimoOkMs = 0;
    guardar(CLAVE, srv); guardar(clavePts(srv.id), pendientes);
    aviso(nativo ? "Servicio iniciado. Puedes apagar la pantalla: la ubicación se seguirá enviando." : "Servicio iniciado. Deja esta pantalla abierta mientras dure el viaje.", "ok");
    await empezarGps();
  } catch (e) {
    aviso("No se pudo iniciar el servicio: " + (e.message || e), "error");
  } finally {
    ui.iniciar.disabled = false; ui.iniciar.textContent = "Iniciar servicio";
    pintar();
  }
}
ui.iniciar.addEventListener("click", () => iniciarServicio(null));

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
function escucharAsignados() {
  onSnapshot(query(collection(db, "servicios"), where("unidadId", "==", unidad.id)), (snap) => {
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
      if (pendientes.length >= antes) throw new Error("sin conexión");
    }
    await updateDoc(doc(db, "servicios", srv.id), { estado: "terminado", finMs: Date.now(), puntos: srv.puntos || 0 });
    guardar(clavePts(srv.id), null);
    guardar(CLAVE, null);
    srv = null; ultimaPos = null;
    aviso("Servicio terminado. El recorrido quedó guardado.", "ok");
  } catch (e) {
    aviso("No hay señal para cerrar el servicio. Se cerrará solo al recuperar la cobertura.", "alerta");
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
document.addEventListener("sh:unidad", (e) => {
  const primera = !unidad;
  unidad = e.detail;
  if (!primera) return;
  escucharAsignados();
  if (srv && srv.unidadId !== unidad.id) {
    aviso(`Hay un servicio abierto de la Unidad #${srv.unidadNumero}. Ingresa con esa unidad para terminarlo.`, "alerta");
    ui.iniciar.classList.add("hidden");
    return;
  }
  if (srv && srv.cerrando) cerrar();
  else if (srv) { aviso("Retomando tu servicio en curso…", "info"); empezarGps(); }
  pintar();
});

pintar();
