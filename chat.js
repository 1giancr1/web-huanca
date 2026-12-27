// Chat dentro de la app entre el pasajero y su conductor (mientras dura el viaje).
// Mensajes en Firestore: servicios/{id}/mensajes/{…} = { de: "chofer" | "pasajero", texto, ms }
// Lo usan servicio.js (conductor) y seguir.html (pasajero).
//   abrirChat({ servicioId, yo, titulo, subtitulo, telefono, soloLectura })
//   escucharNoLeidos(servicioId, yo, (cantidad, ultimo) => …) → función para dejar de escuchar
import { db, collection, addDoc, onSnapshot, query, orderBy } from "./firebase-config.js";

const RAPIDAS = {
  chofer: ["Ya estoy en camino", "Llegué, te espero afuera", "Llego en 5 minutos", "¿Dónde estás exactamente?"],
  pasajero: ["Ya salgo", "Estoy esperando afuera", "Dame 5 minutos, por favor", "¿Por dónde vienes?"]
};
const MAX = 300;
const $ = id => document.getElementById(id);
const escH = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const hora = ms => new Date(ms).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" });
export const telLink = n => { const d = String(n || "").replace(/\D/g, ""); return d ? `tel:+${d.length === 9 ? "51" + d : d}` : ""; };
export const telTexto = n => { const d = String(n || "").replace(/\D/g, "").slice(-9); return d.length === 9 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : String(n || ""); };

// Último mensaje leído en este celular (por servicio y por quién lo lee)
const claveLeido = (id, yo) => `sh_chat_leido_${id}_${yo}`;
function leidoHasta(id, yo) { try { return +localStorage.getItem(claveLeido(id, yo)) || 0; } catch (e) { return 0; } }
function marcarLeido(id, yo, ms) { try { if (ms > leidoHasta(id, yo)) localStorage.setItem(claveLeido(id, yo), String(ms)); } catch (e) {} }

let abierto = null;          // { servicioId, yo, dejar }
let mensajes = [];

// ---------------------------------------------------------------------------
// Mensajes sin leer (para el globito del botón "Chat")
// ---------------------------------------------------------------------------
export function escucharNoLeidos(servicioId, yo, cb) {
  if (!db || !servicioId) return () => {};
  let primero = true;
  return onSnapshot(query(collection(db, "servicios", servicioId, "mensajes"), orderBy("ms")), (snap) => {
    const lista = [];
    snap.forEach(d => lista.push(d.data()));
    if (abierto && abierto.servicioId === servicioId && lista.length) marcarLeido(servicioId, yo, lista[lista.length - 1].ms);
    const desde = leidoHasta(servicioId, yo);
    const nuevos = lista.filter(m => m.de !== yo && m.ms > desde);
    const ultimo = nuevos[nuevos.length - 1] || null;
    cb(nuevos.length, primero ? null : ultimo);   // "ultimo" solo para avisar de mensajes que llegan ahora
    primero = false;
  }, () => {});
}

// ---------------------------------------------------------------------------
// Pantalla del chat
// ---------------------------------------------------------------------------
function ajustarAlto() {
  const r = $("chatRaiz");
  if (!r) return;
  const vv = window.visualViewport;
  r.style.height = (vv ? vv.height : window.innerHeight) + "px";
  r.style.top = (vv ? vv.offsetTop : 0) + "px";
}

function crear() {
  if ($("chatRaiz")) return;
  const el = document.createElement("div");
  el.id = "chatRaiz";
  el.className = "hidden fixed inset-x-0 top-0 z-[6000] bg-[#eef2f1] flex flex-col text-[#082022]";
  el.innerHTML = `
    <div class="bg-[#082022] text-white px-3 pb-3 flex items-center gap-2.5 shadow-lg" style="padding-top:calc(env(safe-area-inset-top,0px) + 10px)">
      <button id="chatCerrar" type="button" aria-label="Volver" class="w-10 h-10 rounded-xl bg-white/10 text-lg font-extrabold flex items-center justify-center shrink-0">←</button>
      <div class="min-w-0 flex-1">
        <p id="chatTitulo" class="text-sm font-extrabold truncate"></p>
        <p id="chatSub" class="text-[11px] text-white/70 truncate"></p>
      </div>
      <a id="chatLlamar" href="#" class="hidden shrink-0 flex items-center gap-1.5 bg-[#1fa855] text-white text-xs font-bold px-3 py-2.5 rounded-xl">
        <svg viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z"/></svg>Llamar</a>
    </div>
    <div id="chatLista" class="flex-1 overflow-y-auto overscroll-contain px-3 py-3 space-y-2"></div>
    <div id="chatPie" class="bg-white border-t border-slate-200 px-3 pt-2 space-y-2" style="padding-bottom:calc(env(safe-area-inset-bottom,0px) + 28px)">
      <div id="chatRapidas" class="flex gap-1.5 overflow-x-auto pb-0.5 -mx-1 px-1"></div>
      <form id="chatForm" class="flex items-end gap-2">
        <textarea id="chatTexto" rows="1" maxlength="${MAX}" placeholder="Escribe un mensaje…" autocomplete="off"
          class="flex-1 resize-none rounded-2xl bg-[#f2f6f5] border border-slate-200 px-3.5 py-2.5 font-medium outline-none focus:border-[#14504f] focus:bg-white max-h-28" style="font-size:16px"></textarea>
        <button id="chatEnviar" type="submit" aria-label="Enviar" class="w-11 h-11 rounded-full bg-[#082022] text-[#c5b496] flex items-center justify-center shrink-0 disabled:opacity-40">
          <svg viewBox="0 0 24 24" class="w-5 h-5" fill="currentColor"><path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z"/></svg>
        </button>
      </form>
      <p id="chatError" class="hidden text-[11px] font-semibold text-rose-600"></p>
    </div>
    <p id="chatCerrado" class="hidden bg-white border-t border-slate-200 text-center text-[11px] font-semibold text-slate-500 px-3 pt-3" style="padding-bottom:calc(env(safe-area-inset-bottom,0px) + 30px)">El viaje terminó. El chat quedó cerrado.</p>`;
  document.body.appendChild(el);
  $("chatCerrar").addEventListener("click", cerrarChat);
  $("chatForm").addEventListener("submit", (e) => { e.preventDefault(); enviar($("chatTexto").value); });
  $("chatTexto").addEventListener("input", () => {
    const t = $("chatTexto");
    t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight, 112) + "px";
  });
  $("chatTexto").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviar($("chatTexto").value); } });
  window.addEventListener("resize", ajustarAlto);
  if (window.visualViewport) { window.visualViewport.addEventListener("resize", ajustarAlto); window.visualViewport.addEventListener("scroll", ajustarAlto); }
}

function pintar() {
  const lista = $("chatLista");
  if (!lista || !abierto) return;
  if (!mensajes.length) {
    lista.innerHTML = `<div class="text-center text-[12px] text-slate-500 mt-6 px-6">Escribe aquí para coordinar el recojo.<br>Los mensajes solo los ven tú y ${abierto.yo === "chofer" ? "el pasajero" : "tu conductor"}.</div>`;
    return;
  }
  lista.innerHTML = mensajes.map(m => {
    const mio = m.de === abierto.yo;
    return `<div class="flex ${mio ? "justify-end" : "justify-start"}">
      <div class="max-w-[80%] rounded-2xl px-3.5 py-2 shadow-sm ${mio ? "bg-[#082022] text-white rounded-br-md" : "bg-white text-[#082022] rounded-bl-md border border-slate-200"}">
        <p class="text-sm whitespace-pre-wrap break-words">${escH(m.texto)}</p>
        <p class="text-[9px] mt-0.5 text-right ${mio ? "text-white/60" : "text-slate-400"}">${hora(m.ms)}${m.enviando ? " · enviando…" : ""}</p>
      </div></div>`;
  }).join("");
  lista.scrollTop = lista.scrollHeight;
}

async function enviar(texto) {
  const t = String(texto || "").trim().slice(0, MAX);
  if (!t || !abierto || abierto.soloLectura) return;
  const { servicioId, yo } = abierto;
  $("chatTexto").value = ""; $("chatTexto").style.height = "auto";
  $("chatError").classList.add("hidden");
  const temporal = { de: yo, texto: t, ms: Date.now(), enviando: true };
  mensajes.push(temporal); pintar();
  try {
    await addDoc(collection(db, "servicios", servicioId, "mensajes"), { de: yo, texto: t, ms: temporal.ms });
  } catch (e) {
    mensajes = mensajes.filter(m => m !== temporal); pintar();
    $("chatTexto").value = t;
    $("chatError").textContent = "No se pudo enviar. Revisa tu conexión e inténtalo de nuevo.";
    $("chatError").classList.remove("hidden");
  }
}

export function abrirChat(op) {
  if (!db || !op || !op.servicioId) return;
  crear();
  if (abierto && abierto.dejar) abierto.dejar();
  abierto = { ...op };
  mensajes = [];
  $("chatTitulo").textContent = op.titulo || "Chat";
  $("chatSub").textContent = op.subtitulo || "";
  const tel = telLink(op.telefono);
  $("chatLlamar").classList.toggle("hidden", !tel || !!op.soloLectura);
  $("chatLlamar").href = tel || "#";
  $("chatPie").classList.toggle("hidden", !!op.soloLectura);
  $("chatCerrado").classList.toggle("hidden", !op.soloLectura);
  $("chatRapidas").innerHTML = (RAPIDAS[op.yo] || []).map(r => `<button type="button" class="shrink-0 text-[11px] font-bold text-[#14504f] bg-[#f2f8f7] border border-[#14504f]/25 rounded-full px-3 py-1.5">${escH(r)}</button>`).join("");
  $("chatRapidas").querySelectorAll("button").forEach(b => b.addEventListener("click", () => enviar(b.textContent)));
  $("chatRaiz").classList.remove("hidden");
  abierto.overflowPrevio = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  ajustarAlto();
  pintar();
  abierto.dejar = onSnapshot(query(collection(db, "servicios", op.servicioId, "mensajes"), orderBy("ms")), (snap) => {
    const pendientes = mensajes.filter(m => m.enviando);
    mensajes = [];
    snap.forEach(d => mensajes.push(d.data()));
    // Los que aún se están enviando se muestran hasta que llegan
    pendientes.forEach(p => { if (!mensajes.some(m => m.ms === p.ms && m.de === p.de && m.texto === p.texto)) mensajes.push(p); });
    mensajes.sort((a, b) => a.ms - b.ms);
    if (mensajes.length) marcarLeido(op.servicioId, op.yo, mensajes[mensajes.length - 1].ms);
    pintar();
    if (op.alLeer) op.alLeer();
  }, () => {});
}

export function cerrarChat() {
  const r = $("chatRaiz");
  if (r) r.classList.add("hidden");
  const a = abierto;
  document.body.style.overflow = a ? (a.overflowPrevio || "") : "";
  if (a && a.dejar) a.dejar();
  abierto = null;
  if (a && a.alCerrar) a.alCerrar();
}
export const chatAbierto = () => !!abierto;
