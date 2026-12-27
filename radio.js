// Radio de la empresa (como un walkie-talkie): canal general para conductores y central.
// - Mantener presionado el botón 📻 = hablar; soltar = enviar. Un toque abre el panel.
// - Los mensajes de voz de los demás se reproducen solos, uno tras otro.
// - Sin señal: el audio queda en cola y se envía al volver la cobertura (Firestore lo guarda).
// Datos en Firestore (los audios se borran a las 24 h):
//   radio/{id}      → { de, nombre, etiqueta, ms, dur, mime }   (lista liviana)
//   radioAudio/{id} → { audio (base64), mime }                   (se descarga solo al escuchar)
// Se activa solo: en el portal del conductor al ingresar la unidad (evento "sh:unidad"),
// en gerencia al entrar con la clave (evento "sh:gerencia").
import { db, collection, doc, setDoc, getDoc, getDocs, deleteDoc, onSnapshot, query, where, orderBy, limit, firebaseConfig } from "./firebase-config.js";

// En la app de Android: radio en segundo plano (servicio nativo RadioService).
// Con la app cerrada o la pantalla apagada suena el servicio; con la app a la vista, esta página.
const RF = (window.Capacitor && typeof window.Capacitor.isNativePlatform === "function" && window.Capacitor.isNativePlatform()
  && window.Capacitor.Plugins && window.Capacitor.Plugins.RadioFondo) || null;

const DIA = 24 * 3600 * 1000;
const MAX_S = 30;           // duración máxima de un mensaje
const MIN_MS = 600;         // más corto que esto se descarta (toque sin querer)
const MANTENER_MS = 250;    // cuánto hay que mantener el botón para empezar a hablar
const $ = id => document.getElementById(id);
const escH = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const hace = ms => { const s = Math.max(0, Math.round((Date.now() - ms) / 1000)); return s < 60 ? "ahora" : s < 3600 ? `hace ${Math.round(s / 60)} min` : `hace ${Math.round(s / 3600)} h`; };
const leerPref = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v === "1"; } catch (e) { return d; } };
const guardarPref = (k, v) => { try { localStorage.setItem(k, v ? "1" : "0"); } catch (e) {} };

let yo = null;                       // { id, nombre, etiqueta }
let mensajes = [], dejar = null, inicioMs = 0;
let auto = leerPref("sh_radio_auto", true);
let cola = [], sonando = null, audioEl = null, ctx = null;
let grabando = null, flujo = null, soltarFlujo = null, noOidos = 0, panelAbierto = false;

// ---------------------------------------------------------------------------
// Sonidos (pitido de inicio y fin, como un radio)
// ---------------------------------------------------------------------------
function pitido(f1, f2) {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "sine"; o.frequency.setValueAtTime(f1, ctx.currentTime); o.frequency.linearRampToValueAtTime(f2, ctx.currentTime + 0.12);
    g.gain.setValueAtTime(0.18, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
    o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.17);
  } catch (e) {}
}
// El navegador solo deja reproducir audio después de un toque: se "desbloquea" con el primero
function desbloquearAudio() {
  if (!audioEl) { audioEl = new Audio(); audioEl.preload = "auto"; }
  try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === "suspended") ctx.resume(); } catch (e) {}
  if (!audioEl.dataset.ok) {
    audioEl.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
    audioEl.play().then(() => { audioEl.dataset.ok = "1"; }).catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// Pantalla
// ---------------------------------------------------------------------------
function crear() {
  if ($("radioBtn")) return;
  const est = document.createElement("style");
  est.textContent = `
    #radioBtn { touch-action: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
    #radioBtn.hablando { background: #e11d48; transform: translateY(-50%) scale(1.12); }
    #radioBtn.oyendo::after { content: ""; position: absolute; inset: -6px; border-radius: 9999px; border: 3px solid #34d399; animation: radioOnda 1.2s ease-out infinite; }
    #radioPtt { touch-action: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
    #radioPtt.hablando { background: #e11d48; box-shadow: 0 0 0 10px rgba(225,29,72,.18); }
    @keyframes radioOnda { from { opacity: 1; transform: scale(.9); } to { opacity: 0; transform: scale(1.35); } }
    @media (prefers-reduced-motion: reduce) { #radioBtn.oyendo::after { animation: none; } }`;
  document.head.appendChild(est);

  // Botón flotante: un toque abre el panel, mantenerlo presionado = hablar
  const b = document.createElement("button");
  b.id = "radioBtn"; b.type = "button"; b.setAttribute("aria-label", "Radio: toca para abrir, mantén presionado para hablar");
  b.className = "fixed right-3 z-[5600] w-14 h-14 rounded-full bg-[#082022] text-white shadow-xl border-2 border-[#c5b496] flex items-center justify-center text-2xl transition";
  b.style.top = "50%"; b.style.transform = "translateY(-50%)";
  b.innerHTML = `📻<span id="radioNoOidos" class="hidden absolute -top-1 -left-1 min-w-[20px] h-5 px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center">0</span>`;
  document.body.appendChild(b);
  conectarPtt(b, true);

  // Aviso de quién está hablando
  const t = document.createElement("button");
  t.id = "radioHabla"; t.type = "button";
  t.className = "hidden fixed left-1/2 -translate-x-1/2 z-[5650] bg-[#082022] text-white text-sm font-bold rounded-full pl-3 pr-4 py-2 shadow-2xl border border-emerald-400/60 flex items-center gap-2 max-w-[90vw]";
  t.style.top = "calc(env(safe-area-inset-top,0px) + 12px)";
  t.addEventListener("click", abrirPanel);
  document.body.appendChild(t);

  // Panel
  const p = document.createElement("div");
  p.id = "radioPanel";
  p.className = "hidden fixed inset-x-0 bottom-0 z-[5700] bg-white rounded-t-3xl shadow-[0_-20px_50px_-20px_rgba(8,32,34,.55)] flex flex-col text-[#082022]";
  p.style.maxHeight = "85vh";
  p.innerHTML = `
    <div class="px-4 pt-3 pb-2 flex items-center justify-between gap-2 border-b border-slate-100">
      <div>
        <p class="text-base font-extrabold">📻 Radio de la empresa</p>
        <p class="text-[11px] text-slate-500">Canal general · conductores y central</p>
      </div>
      <button id="radioCerrar" type="button" class="w-9 h-9 rounded-xl bg-[#f2f6f5] font-extrabold">✕</button>
    </div>
    <label class="px-4 py-2 flex items-center justify-between gap-2 text-xs font-bold border-b border-slate-100">
      <span>Reproducir los mensajes automáticamente</span>
      <input id="radioAuto" type="checkbox" class="w-5 h-5 accent-[#082022]" />
    </label>
    ${RF ? `
    <div class="px-4 py-2 border-b border-slate-100 space-y-1.5">
      <label class="flex items-center justify-between gap-2 text-xs font-bold">
        <span>Escuchar con la app cerrada<span class="block text-[10px] font-semibold text-slate-500">Queda una notificación «Radio encendida»</span></span>
        <input id="radioFondo" type="checkbox" class="w-5 h-5 accent-[#082022]" />
      </label>
      <button id="radioBateria" type="button" class="hidden w-full text-left text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">⚠️ Para que la radio no se duerma con el celular quieto, toca aquí y elige «Permitir»</button>
    </div>` : ""}
    <div id="radioLista" class="flex-1 overflow-y-auto px-3 py-2 space-y-1.5 min-h-[120px]"></div>
    <div class="px-4 pt-2 border-t border-slate-100 flex flex-col items-center gap-1.5" style="padding-bottom:calc(env(safe-area-inset-bottom,0px) + 30px)">
      <p id="radioMsg" class="text-[11px] font-semibold text-slate-500 text-center min-h-[16px]">Mantén presionado para hablar</p>
      <button id="radioPtt" type="button" class="w-28 h-28 rounded-full bg-[#082022] text-white font-extrabold text-xs shadow-xl transition flex flex-col items-center justify-center gap-1">
        <span class="text-3xl">🎙️</span><span id="radioPttTxt">Hablar</span>
      </button>
    </div>`;
  document.body.appendChild(p);
  $("radioCerrar").addEventListener("click", cerrarPanel);
  $("radioAuto").checked = auto;
  $("radioAuto").addEventListener("change", () => { auto = $("radioAuto").checked; guardarPref("sh_radio_auto", auto); if (!auto) { cola = []; } desbloquearAudio(); });
  conectarPtt($("radioPtt"), false);
  if (RF) {
    $("radioFondo").checked = fondoQuerido;
    $("radioFondo").addEventListener("change", () => { fondoQuerido = $("radioFondo").checked; guardarPref("sh_radio_fondo", fondoQuerido); aplicarFondo(); });
    $("radioBateria").addEventListener("click", async () => { try { await RF.pedirSinRestriccionBateria(); } catch (e) {} });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) revisarFondo(); });
  }
}

// ---------------------------------------------------------------------------
// Radio en segundo plano (solo en la app de Android)
// ---------------------------------------------------------------------------
let fondoQuerido = leerPref("sh_radio_fondo", true), fondoActivo = false;
async function aplicarFondo() {
  if (!RF || !yo) return;
  try {
    if (fondoQuerido) {
      const r = await RF.iniciar({ projectId: firebaseConfig.projectId, apiKey: firebaseConfig.apiKey, appId: firebaseConfig.appId, miId: yo.id, etiqueta: yo.etiqueta || "" });
      fondoActivo = !!(r && r.activa);
      // Avisa al servicio que esta pantalla ya escucha (con la app a la vista suena aquí, no doble)
      try { await RF.pagina({ escucha: true }); } catch (e) {}
    } else {
      await RF.detener();
      fondoActivo = false;
    }
  } catch (e) { fondoActivo = false; aviso("No se pudo encender la radio en segundo plano."); }
  revisarFondo();
}
async function revisarFondo() {
  if (!RF) return;
  try {
    const r = await RF.estado();
    fondoActivo = !!r.activa;
    const b = $("radioBateria");
    if (b) b.classList.toggle("hidden", !fondoActivo || !!r.sinRestriccionBateria);
    if ($("radioFondo")) $("radioFondo").checked = fondoQuerido && fondoActivo;
  } catch (e) {}
}

function abrirPanel() { desbloquearAudio(); panelAbierto = true; $("radioPanel").classList.remove("hidden"); noOidos = 0; pintarNoOidos(); pintarLista(); }
function cerrarPanel() { panelAbierto = false; $("radioPanel").classList.add("hidden"); }
function pintarNoOidos() {
  const e = $("radioNoOidos");
  if (!e) return;
  e.textContent = noOidos > 9 ? "9+" : String(noOidos);
  e.classList.toggle("hidden", !noOidos);
}
function aviso(texto) { const m = $("radioMsg"); if (m) m.textContent = texto; }

function pintarLista() {
  const lista = $("radioLista");
  if (!lista || !panelAbierto) return;
  if (!mensajes.length) { lista.innerHTML = `<p class="text-center text-[12px] text-slate-500 py-6">Aún no hay mensajes hoy.<br>Mantén presionado el botón para hablar con todos.</p>`; return; }
  lista.innerHTML = mensajes.map(m => {
    const mio = yo && m.de === yo.id;
    const suena = sonando === m.id;
    return `<div class="flex items-center gap-2.5 rounded-2xl px-3 py-2 ${suena ? "bg-emerald-50 border border-emerald-200" : "bg-[#f6f9f8] border border-transparent"}">
      <button type="button" data-oir="${m.id}" class="w-9 h-9 rounded-full ${suena ? "bg-emerald-600" : "bg-[#082022]"} text-white text-xs font-extrabold flex items-center justify-center shrink-0">${suena ? "■" : "▶"}</button>
      <div class="min-w-0 flex-1">
        <p class="text-xs font-extrabold truncate">${mio ? "Tú" : escH(m.etiqueta || m.nombre || "Conductor")}</p>
        <p class="text-[10px] text-slate-500">${hace(m.ms)} · ${Math.max(1, Math.round(m.dur || 0))} s${m.enviando ? " · enviando…" : ""}</p>
      </div>
    </div>`;
  }).join("");
  lista.querySelectorAll("[data-oir]").forEach(b => b.addEventListener("click", () => {
    desbloquearAudio();
    if (sonando === b.dataset.oir) { detener(); return; }
    cola = [b.dataset.oir]; detener(); siguiente();
  }));
}

// ---------------------------------------------------------------------------
// Hablar (mantener presionado)
// ---------------------------------------------------------------------------
function conectarPtt(boton, esFlotante) {
  let temporizador = null, empezo = false;
  const bajar = (e) => {
    e.preventDefault();
    desbloquearAudio();
    try { boton.setPointerCapture(e.pointerId); } catch (x) {}
    empezo = false;
    clearTimeout(temporizador);
    temporizador = setTimeout(() => { empezo = true; empezarGrabacion(boton); }, esFlotante ? MANTENER_MS : 0);
  };
  const subir = (e) => {
    e.preventDefault();
    clearTimeout(temporizador);
    if (empezo) terminarGrabacion(true);
    else if (esFlotante) { if ($("radioPanel").classList.contains("hidden")) abrirPanel(); else cerrarPanel(); }
    empezo = false;
  };
  boton.addEventListener("pointerdown", bajar);
  boton.addEventListener("pointerup", subir);
  boton.addEventListener("pointercancel", (e) => { clearTimeout(temporizador); if (empezo) terminarGrabacion(true); empezo = false; });
  boton.addEventListener("contextmenu", e => e.preventDefault());
}

async function pedirMicrofono() {
  if (flujo && flujo.active) return flujo;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined") throw new Error("sin_micro");
  flujo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  return flujo;
}
// El micrófono se suelta 60 s después del último mensaje (para no gastar batería)
function programarSoltarMicro() {
  clearTimeout(soltarFlujo);
  soltarFlujo = setTimeout(() => { if (!grabando && flujo) { flujo.getTracks().forEach(t => t.stop()); flujo = null; } }, 60000);
}

async function empezarGrabacion(boton) {
  if (grabando || !yo) return;
  detener(); // si estaba sonando algo, se corta para hablar
  const g = { boton, partes: [], inicio: 0, listo: false, cancelado: false };
  grabando = g;
  boton.classList.add("hablando");
  $("radioBtn").classList.add("hablando");
  aviso("Conectando el micrófono…");
  try {
    const f = await pedirMicrofono();
    if (grabando !== g) return;
    const tipos = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4", "audio/webm"];
    const mime = tipos.find(t => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || "";
    g.rec = new MediaRecorder(f, mime ? { mimeType: mime, audioBitsPerSecond: 24000 } : { audioBitsPerSecond: 24000 });
    g.rec.ondataavailable = ev => { if (ev.data && ev.data.size) g.partes.push(ev.data); };
    g.rec.onstop = () => enviarGrabacion(g);
    g.rec.start(250);
    g.inicio = Date.now(); g.listo = true;
    pitido(880, 1320);
    if (navigator.vibrate) navigator.vibrate(40);
    const tick = () => {
      if (grabando !== g) return;
      const s = Math.floor((Date.now() - g.inicio) / 1000);
      aviso(`🔴 Hablando… ${s} s · suelta para enviar`);
      $("radioPttTxt") && ($("radioPttTxt").textContent = `${s} s`);
      if (s >= MAX_S) { terminarGrabacion(true); return; }
      setTimeout(tick, 250);
    };
    tick();
  } catch (e) {
    grabando = null;
    boton.classList.remove("hablando"); $("radioBtn").classList.remove("hablando");
    const permiso = e && (e.name === "NotAllowedError" || e.name === "SecurityError");
    aviso(permiso ? "Activa el permiso del micrófono para usar la radio." : "Este celular no permite grabar audio aquí.");
    if (!panelAbierto) abrirPanel();
  }
}

function terminarGrabacion(enviar) {
  const g = grabando;
  if (!g) return;
  grabando = null;
  g.boton.classList.remove("hablando"); $("radioBtn").classList.remove("hablando");
  $("radioPttTxt") && ($("radioPttTxt").textContent = "Hablar");
  if (!g.listo) { g.cancelado = true; aviso("Mantén presionado para hablar"); return; }
  g.cancelado = !enviar || Date.now() - g.inicio < MIN_MS;
  g.dur = (Date.now() - g.inicio) / 1000;
  try { g.rec.stop(); } catch (e) {}
  pitido(1320, 760);
  programarSoltarMicro();
  aviso(g.cancelado ? "Muy corto: mantén presionado mientras hablas." : "Mantén presionado para hablar");
  setTimeout(siguiente, 300);   // si llegaron mensajes mientras hablabas, ahora suenan
}

function aBase64(blob) {
  return new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = mal; r.readAsDataURL(blob); });
}
async function enviarGrabacion(g) {
  if (g.cancelado || !g.partes.length) return;
  const mime = (g.rec.mimeType || g.partes[0].type || "audio/webm").split(";")[0];
  const blob = new Blob(g.partes, { type: mime });
  const audio = await aBase64(blob);
  if (audio.length > 900000) { aviso("El mensaje es muy largo. Habla menos de 30 segundos."); return; }
  const ref = doc(collection(db, "radio"));
  const meta = { de: yo.id, nombre: yo.nombre || "", etiqueta: yo.etiqueta || "", ms: g.inicio, dur: Math.round(g.dur * 10) / 10, mime };
  // Se ve en la lista al instante; Firestore lo envía cuando haya señal
  const local = { id: ref.id, ...meta, enviando: true };
  mensajes = [local, ...mensajes.filter(m => m.id !== ref.id)];
  cacheAudio.set(ref.id, `data:${mime};base64,${audio}`);
  pintarLista();
  try {
    await setDoc(doc(db, "radioAudio", ref.id), { audio, mime, ms: g.inicio });
    await setDoc(ref, meta);
    if (!navigator.onLine) aviso("Sin señal: tu mensaje se enviará al volver la cobertura.");
  } catch (e) {
    aviso("No se pudo enviar el mensaje. Revisa tu conexión.");
    mensajes = mensajes.filter(m => m.id !== ref.id); pintarLista();
  }
}

// ---------------------------------------------------------------------------
// Escuchar (cola de reproducción)
// ---------------------------------------------------------------------------
const cacheAudio = new Map();
async function urlDe(id) {
  if (cacheAudio.has(id)) return cacheAudio.get(id);
  const s = await getDoc(doc(db, "radioAudio", id));
  if (!s.exists()) return null;
  const d = s.data();
  const url = `data:${d.mime || "audio/webm"};base64,${d.audio}`;
  cacheAudio.set(id, url);
  if (cacheAudio.size > 40) cacheAudio.delete(cacheAudio.keys().next().value);
  return url;
}
function detener() {
  if (audioEl) { try { audioEl.pause(); } catch (e) {} }
  sonando = null;
  $("radioBtn") && $("radioBtn").classList.remove("oyendo");
  $("radioHabla") && $("radioHabla").classList.add("hidden");
  pintarLista();
}
async function siguiente() {
  if (sonando || grabando || !cola.length) return;
  const id = cola.shift();
  const m = mensajes.find(x => x.id === id);
  if (!m) { siguiente(); return; }
  sonando = id;
  if (!audioEl) { audioEl = new Audio(); audioEl.preload = "auto"; }
  $("radioBtn").classList.add("oyendo");
  const quien = yo && m.de === yo.id ? "Tú" : (m.etiqueta || m.nombre || "Conductor");
  const t = $("radioHabla");
  t.innerHTML = `<span class="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0"></span><span class="truncate">🔊 ${escH(quien)}</span>`;
  t.classList.remove("hidden");
  pintarLista();
  try {
    const url = await urlDe(id);
    if (sonando !== id) return;
    if (!url) throw new Error("sin audio");
    audioEl.src = url;
    audioEl.onended = () => { if (sonando === id) { sonando = null; detener(); setTimeout(siguiente, 250); } };
    audioEl.onerror = () => { if (sonando === id) { sonando = null; detener(); setTimeout(siguiente, 250); } };
    await audioEl.play();
  } catch (e) {
    if (sonando !== id) return;
    sonando = null; detener();
    // El navegador no dejó reproducir sin un toque: se avisa para que lo toquen
    if (e && e.name === "NotAllowedError") {
      t.innerHTML = `🔊 Mensaje de ${escH(quien)} · toca para escuchar`;
      t.classList.remove("hidden");
      t.onclick = () => { t.onclick = null; desbloquearAudio(); cola.unshift(id); t.classList.add("hidden"); siguiente(); };
      return;
    }
    setTimeout(siguiente, 250);
  }
}

// ---------------------------------------------------------------------------
// Conexión con Firestore
// ---------------------------------------------------------------------------
function escuchar() {
  if (dejar) dejar();
  inicioMs = Date.now();
  dejar = onSnapshot(query(collection(db, "radio"), where("ms", ">", Date.now() - DIA), orderBy("ms", "desc"), limit(40)), (snap) => {
    const locales = mensajes.filter(m => m.enviando && !snap.docs.some(d => d.id === m.id));
    mensajes = [...locales, ...snap.docs.map(d => ({ id: d.id, ...d.data() }))].sort((a, b) => b.ms - a.ms);
    snap.docChanges().forEach(c => {
      if (c.type !== "added") return;
      const m = { id: c.doc.id, ...c.doc.data() };
      if (!yo || m.de === yo.id || m.ms < inicioMs - 5000) return;   // los propios y los antiguos no suenan solos
      // En la app, con la pantalla oculta suena el servicio de fondo (y lo que llegó atrasado ya sonó ahí)
      if (RF && fondoActivo && (document.hidden || Date.now() - m.ms > 20000)) return;
      if (!panelAbierto) { noOidos++; pintarNoOidos(); }
      if (auto && !cola.includes(m.id)) { cola.push(m.id); }
      if (navigator.vibrate) navigator.vibrate(60);
    });
    pintarLista();
    siguiente();
  }, () => {});
}
// Borra los mensajes de más de 24 h (lo hace la central al entrar)
async function limpiarViejos() {
  try {
    const s = await getDocs(query(collection(db, "radio"), where("ms", "<", Date.now() - DIA), limit(60)));
    for (const d of s.docs) { await deleteDoc(doc(db, "radioAudio", d.id)).catch(() => {}); await deleteDoc(d.ref).catch(() => {}); }
  } catch (e) {}
}

function iniciar(nuevoYo) {
  if (!db) return;
  const cambio = !yo || yo.id !== nuevoYo.id;
  yo = nuevoYo;
  crear();
  if (cambio) { cola = []; detener(); escuchar(); if (RF && yo.id !== "central") aplicarFondo(); }
}
document.addEventListener("sh:unidad", (e) => {
  const u = e.detail || {};
  iniciar({ id: u.id, nombre: u.chofer || "", etiqueta: `Unidad #${u.numero || "—"} · ${String(u.chofer || "").split(" ")[0]}` });
});
document.addEventListener("sh:gerencia", () => {
  iniciar({ id: "central", nombre: "Central", etiqueta: "Central · Señor de Huanca" });
  limpiarViejos();
});
