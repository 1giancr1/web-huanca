// Pestaña "Viajes" del conductor: pedidos de movilidad abiertos para todos.
// El primero que toca "Aceptar viaje" se lo lleva (transacción: si otro ganó, se le avisa).
// Al aceptar se crea el servicio y se inicia de inmediato (servicio.js): mapa al recojo,
// ubicación en vivo y WhatsApp al pasajero con su enlace de seguimiento.
// La central (gerencia) puede seguir asignando a mano si nadie acepta.
import { db, collection, doc, query, where, onSnapshot, runTransaction, generarTokenSeguimiento, esc, tsMs } from "./firebase-config.js";

const $ = id => document.getElementById(id);
const DIA = 24 * 3600 * 1000;
let unidad = null, pedidos = [], dejar = null, primeraCarga = true, aceptando = null, miPos = null, posMs = 0;

const hace = ms => { const m = Math.max(0, Math.round((Date.now() - ms) / 60000)); return m < 1 ? "recién" : m < 60 ? `hace ${m} min` : `hace ${Math.round(m / 60)} h`; };
function distancia(a, b) {
  const R = 6371000, r = x => x * Math.PI / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const km = m => m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`;
const enServicio = () => document.body.dataset.servicio === "activo";

// ---------------------------------------------------------------------------
// Pantalla
// ---------------------------------------------------------------------------
function badge() {
  const b = $("viajesBadge");
  if (!b) return;
  b.textContent = pedidos.length > 9 ? "9+" : String(pedidos.length);
  b.classList.toggle("hidden", !pedidos.length);
}
function msg(texto, tipo = "info") {
  const m = $("viajesMsg");
  if (!m) return;
  if (!texto) { m.classList.add("hidden"); return; }
  const c = { info: "bg-sky-50 border-sky-200 text-sky-800", error: "bg-rose-50 border-rose-200 text-rose-700", ok: "bg-emerald-50 border-emerald-200 text-emerald-800", alerta: "bg-amber-50 border-amber-200 text-amber-800" };
  m.className = `text-[11px] font-semibold rounded-xl px-3 py-2 border ${c[tipo] || c.info}`;
  m.textContent = texto;
}

function pintar() {
  badge();
  const lista = $("viajesLista");
  if (!lista) return;
  const aviso = $("viajesAviso");
  if (aviso) {
    const t = unidad && unidad.bloqueado ? "Tu unidad está bloqueada por deuda: paga en «Mi turno» para poder aceptar viajes."
      : enServicio() ? "Tienes un servicio en curso. Termínalo para aceptar otro viaje." : "";
    aviso.textContent = t;
    aviso.classList.toggle("hidden", !t);
  }
  if (!pedidos.length) {
    lista.innerHTML = `
      <div class="text-center py-8 px-4">
        <div class="text-4xl mb-2">🚕</div>
        <p class="text-sm font-extrabold text-[#082022]">No hay pedidos por ahora</p>
        <p class="text-[11px] text-slate-500 mt-1">Cuando un pasajero pida movilidad aparecerá aquí y te avisaremos con un sonido.</p>
      </div>`;
    return;
  }
  const bloqueado = !unidad || unidad.bloqueado || enServicio();
  lista.innerHTML = pedidos.map(p => {
    const horario = String(p.horaContacto || "").split("•")[0].trim() || "Lo antes posible";
    const dist = miPos && p.recojoPos ? distancia(miPos, p.recojoPos) : null;
    const nombre = String(p.empresa || "").replace(/\s*\(.*\)\s*$/, "");
    return `
      <div class="bg-white border ${aceptando === p.id ? "border-emerald-400 ring-2 ring-emerald-100" : "border-slate-200"} rounded-2xl p-3.5 space-y-2.5 shadow-sm">
        <div class="flex items-start justify-between gap-2">
          <span class="text-[10px] font-extrabold uppercase tracking-wider text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full">${esc(horario)}</span>
          <span class="text-[10px] font-semibold text-slate-400">${hace(tsMs(p.createdAt) || Date.now())}</span>
        </div>
        <div class="flex gap-2.5">
          <div class="flex flex-col items-center pt-1 shrink-0">
            <span class="w-2.5 h-2.5 rounded-full border-[3px] border-[#14504f] bg-white"></span>
            <span class="flex-1 w-px my-0.5 bg-slate-300 min-h-[18px]"></span>
            <span class="w-2.5 h-2.5 rounded-full bg-[#082022]"></span>
          </div>
          <div class="min-w-0 space-y-1.5">
            <p class="text-sm font-extrabold text-[#082022] leading-tight">${esc(p.origen)}</p>
            <p class="text-sm font-bold text-slate-600 leading-tight">${esc(p.destino)}</p>
          </div>
        </div>
        <p class="text-[11px] text-slate-500">${esc(p.pasajeros || "")}${nombre ? " · " + esc(nombre) : ""}${p.notas ? " · " + esc(p.notas) : ""}${dist != null ? ` · <b class="text-[#14504f]">a ${km(dist)} de ti</b>` : ""}</p>
        <button type="button" data-aceptar="${p.id}" ${bloqueado || aceptando ? "disabled" : ""}
          class="w-full py-3 rounded-xl font-extrabold text-sm ${bloqueado ? "bg-slate-200 text-slate-400" : "bg-[#1fa855] hover:bg-[#1a9a4d] text-white"} disabled:opacity-60">
          ${aceptando === p.id ? "Aceptando…" : "Aceptar viaje"}
        </button>
      </div>`;
  }).join("");
  lista.querySelectorAll("[data-aceptar]").forEach(b => b.addEventListener("click", () => aceptar(b.dataset.aceptar)));
}

// Aviso de pedido nuevo (sonido + vibración + cartel que lleva a la pestaña)
function avisarNuevo(p) {
  if (navigator.vibrate) navigator.vibrate([200, 100, 200, 100, 200]);
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.18].forEach((t, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = i ? 1175 : 880; o.type = "sine";
      g.gain.setValueAtTime(0.2, ctx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.16);
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.17);
    });
  } catch (e) {}
  let t = $("viajesToast");
  if (!t) {
    t = document.createElement("button");
    t.id = "viajesToast"; t.type = "button";
    t.className = "hidden fixed left-3 right-3 z-[5550] text-left bg-[#1fa855] text-white rounded-2xl px-4 py-3 shadow-2xl";
    t.style.top = "calc(env(safe-area-inset-top,0px) + 150px)";
    document.body.appendChild(t);
  }
  t.innerHTML = `<p class="text-[10px] font-extrabold uppercase tracking-wider text-white/80">🚕 Nuevo pedido de movilidad</p><p class="text-sm font-extrabold truncate">${esc(p.origen)} → ${esc(p.destino)}</p><p class="text-[11px] text-white/85">Toca para ver y aceptar</p>`;
  t.onclick = () => { t.classList.add("hidden"); irAViajes(); };
  t.classList.remove("hidden");
  clearTimeout(t._tm);
  t._tm = setTimeout(() => t.classList.add("hidden"), 9000);
}
function irAViajes() {
  document.querySelector('[data-chofer-tab="tabViajes"]')?.click();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// Ubicación del conductor para mostrar a qué distancia está cada pedido
function actualizarPos() {
  if (!("geolocation" in navigator) || Date.now() - posMs < 60000) return;
  posMs = Date.now();
  navigator.geolocation.getCurrentPosition(p => { miPos = { lat: p.coords.latitude, lng: p.coords.longitude }; pintar(); }, () => {}, { enableHighAccuracy: false, timeout: 15000, maximumAge: 120000 });
}

// ---------------------------------------------------------------------------
// Aceptar (el primero gana)
// ---------------------------------------------------------------------------
async function aceptar(id) {
  if (!unidad || aceptando) return;
  if (unidad.bloqueado) { msg("Tu unidad está bloqueada por deuda: no puedes aceptar viajes.", "error"); return; }
  if (enServicio()) { msg("Termina tu servicio actual antes de aceptar otro viaje.", "alerta"); return; }
  if (!navigator.onLine) { msg("Necesitas señal para aceptar el viaje.", "error"); return; }
  aceptando = id; msg(""); pintar();
  try {
    const servicio = await runTransaction(db, async (tx) => {
      const refRet = doc(db, "retornos", id);
      const rs = await tx.get(refRet);
      if (!rs.exists()) throw new Error("no_existe");
      const r = rs.data();
      if (r.estado !== "pendiente") throw new Error("tomado");
      const refSrv = doc(collection(db, "servicios"));
      const ahora = Date.now();
      const datos = {
        unidadId: unidad.id, unidadNumero: unidad.numero, placa: unidad.placa, chofer: unidad.chofer,
        token: generarTokenSeguimiento(), estado: "asignado", creadoMs: ahora, inicioMs: null, finMs: null,
        ultimaPos: null, actualizadoMs: ahora, puntos: 0,
        retornoId: id, recojo: r.origen || "", destino: r.destino || "",
        recojoPos: r.recojoPos || null, destinoPos: r.destinoPos || null, pasajeroContacto: r.contacto || "", fase: null,
        horario: String(r.horaContacto || "").split("•")[0].trim(), pasajero: r.empresa || "", notas: r.notas || "",
        aceptadoPor: "conductor", aceptadoMs: ahora
      };
      tx.set(refSrv, datos);
      tx.update(refRet, { estado: "asignado", unidadAsignada: unidad.numero, servicioId: refSrv.id, aceptadoPor: "conductor", aceptadoMs: ahora });
      return { id: refSrv.id, ...datos };
    });
    msg("¡Viaje aceptado! Abriendo el mapa hacia el pasajero…", "ok");
    document.querySelector('[data-chofer-tab="tabTurno"]')?.click();
    // servicio.js inicia el servicio: navegación, ubicación en vivo y WhatsApp al pasajero
    document.dispatchEvent(new CustomEvent("sh:iniciarAsignado", { detail: servicio }));
  } catch (e) {
    const t = e && e.message === "tomado" ? "Otro conductor ya tomó este viaje." :
      e && e.message === "no_existe" ? "Este pedido ya no existe (el pasajero lo canceló)." : "No se pudo aceptar el viaje. Revisa tu señal e inténtalo de nuevo.";
    msg(t, "alerta");
  } finally {
    aceptando = null;
    pintar();
  }
}

// ---------------------------------------------------------------------------
// Pedidos en vivo
// ---------------------------------------------------------------------------
function escuchar() {
  if (dejar) dejar();
  primeraCarga = true;
  dejar = onSnapshot(query(collection(db, "retornos"), where("estado", "==", "pendiente")), (snap) => {
    const antes = new Set(pedidos.map(p => p.id));
    pedidos = [];
    snap.forEach(d => {
      const p = { id: d.id, ...d.data() };
      const ms = tsMs(p.createdAt) || Date.now();
      if (Date.now() - ms < DIA) pedidos.push(p);
    });
    pedidos.sort((a, b) => (tsMs(a.createdAt) || 0) - (tsMs(b.createdAt) || 0));
    if (!primeraCarga && unidad && !unidad.bloqueado && !enServicio()) {
      const nuevo = pedidos.find(p => !antes.has(p.id));
      if (nuevo) avisarNuevo(nuevo);
    }
    primeraCarga = false;
    pintar();
  }, () => msg("No se pudieron cargar los pedidos. Revisa tu conexión.", "error"));
}

document.addEventListener("sh:unidad", (e) => {
  const nueva = e.detail || {};
  const cambio = !unidad || unidad.id !== nueva.id;
  unidad = nueva;
  if (cambio) escuchar();
  pintar();
});
document.querySelector('[data-chofer-tab="tabViajes"]')?.addEventListener("click", () => { actualizarPos(); pintar(); });
// El estado "en servicio" cambia en servicio.js: se refresca la pestaña cada tanto
setInterval(() => { if (!$("tabViajes")?.classList.contains("hidden")) { actualizarPos(); } pintar(); }, 20000);
