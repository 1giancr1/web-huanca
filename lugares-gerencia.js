// Gerencia → pestaña "Lugares": directorio propio de lugares de Espinar (hoteles, campamentos, empresas…).
// Los lugares "activos" salen primero en el buscador del pasajero (selector-lugar.js).
// Los "sugeridos" los marca un pasajero que no encontró su lugar; gerencia los revisa y aprueba.
// Colección Firestore "lugares": { nombre, tipo, referencia, lat, lng, estado: activo|oculto|sugerido, origen, creadoMs, actualizadoMs }
import { db, collection, doc, addDoc, updateDoc, deleteDoc, onSnapshot, esc } from "./firebase-config.js";
import { elegirLugar, TIPOS_LUGAR, coincide, olvidarLugaresEmpresa } from "./selector-lugar.js";

const panel = document.getElementById("tabLugares");
const boton = document.querySelector('[data-tab="tabLugares"]');
let lugares = [], escuchando = false, editando = null, filtro = "", porBorrar = null, guardando = false;

const normal = t => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
const fecha = ms => ms ? new Date(ms).toLocaleDateString("es-PE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
const verMapa = l => `https://www.openstreetmap.org/?mlat=${l.lat}&mlon=${l.lng}#map=18/${l.lat}/${l.lng}`;

function iniciar() {
  if (escuchando || !db || !panel) return;
  escuchando = true;
  pintar();
  onSnapshot(collection(db, "lugares"), (snap) => {
    lugares = [];
    snap.forEach(d => lugares.push({ id: d.id, ...d.data() }));
    lugares.sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"));
    olvidarLugaresEmpresa();
    pintar();
  }, () => { panel.querySelector("#lugLista").innerHTML = `<p class="text-rose-600 text-xs">No se pudieron cargar los lugares. Revisa la conexión.</p>`; });
}
if (boton) boton.addEventListener("click", iniciar);

// ---------------------------------------------------------------------------
// Pantalla
// ---------------------------------------------------------------------------
function pintar() {
  if (!panel) return;
  if (editando && panel.querySelector("#lugNombre")) leerFormulario();   // no perder lo escrito al redibujar
  const filtroConFoco = document.activeElement && document.activeElement.id === "lugFiltro";
  const sugeridos = lugares.filter(l => l.estado === "sugerido");
  panel.innerHTML = `
    <div class="bg-white border border-slate-200/90 rounded-3xl p-5 shadow-sm space-y-3">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 class="text-sm font-extrabold text-[#082022] uppercase tracking-wide">Lugares de la empresa</h2>
          <p class="text-[11px] text-slate-500 mt-0.5 max-w-xl">Hoteles, campamentos, empresas y puntos de recojo que no aparecen en el mapa gratuito. Salen primero en el buscador del pasajero y el conductor llega al punto exacto.</p>
        </div>
        ${editando ? "" : `<button type="button" data-acc="nuevo" class="bg-[#082022] hover:bg-[#0e3336] text-white font-bold px-4 py-2 rounded-xl text-xs">+ Agregar lugar</button>`}
      </div>
      ${editando ? formulario() : ""}
    </div>

    ${sugeridos.length ? `
    <div class="bg-amber-50 border border-amber-200 rounded-3xl p-5 shadow-sm space-y-3">
      <div class="flex items-center justify-between">
        <h2 class="text-sm font-extrabold text-amber-900 uppercase tracking-wide">Sugeridos por pasajeros</h2>
        <span class="text-xs font-extrabold bg-amber-500 text-white px-2.5 py-0.5 rounded-full">${sugeridos.length}</span>
      </div>
      <p class="text-[11px] text-amber-900/80">Un pasajero no encontró estos lugares y los marcó en el mapa. Revisa que el punto esté bien, ponle el tipo y apruébalo.</p>
      <div class="space-y-2">${sugeridos.map(filaSugerido).join("")}</div>
    </div>` : ""}

    <div class="bg-white border border-slate-200/90 rounded-3xl p-5 shadow-sm space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 class="text-sm font-extrabold text-[#082022] uppercase tracking-wide">Directorio <span class="text-slate-400 font-bold">(${lugares.filter(l => l.estado !== "sugerido").length})</span></h2>
        <input id="lugFiltro" type="text" value="${esc(filtro)}" placeholder="Buscar en el directorio…" class="rounded-xl bg-[#f8fafa] border border-slate-300 px-3 py-1.5 text-xs font-semibold text-[#082022] w-56" />
      </div>
      <div id="lugLista" class="space-y-2 text-xs"></div>
    </div>`;
  pintarLista();
  conectar();
  if (filtroConFoco) { const f = panel.querySelector("#lugFiltro"); f.focus(); f.setSelectionRange(f.value.length, f.value.length); }
}

function formulario() {
  const e = editando;
  return `
    <div class="rounded-2xl border border-[#14504f]/30 bg-[#f6f9f8] p-4 space-y-3">
      <p class="text-xs font-extrabold text-[#082022]">${e.id ? (e.estado === "sugerido" ? "Revisar lugar sugerido" : "Editar lugar") : "Nuevo lugar"}</p>
      <div class="grid md:grid-cols-3 gap-2.5">
        <label class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Nombre
          <input id="lugNombre" type="text" value="${esc(e.nombre || "")}" placeholder="Ej. Hotel Tikas Imperio" class="mt-1 w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-xs font-semibold text-[#082022] normal-case tracking-normal" />
        </label>
        <label class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Tipo
          <select id="lugTipo" class="mt-1 w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-xs font-semibold text-[#082022] normal-case tracking-normal">
            ${Object.entries(TIPOS_LUGAR).map(([k, v]) => `<option value="${k}" ${(e.tipo || "hotel") === k ? "selected" : ""}>${v}</option>`).join("")}
          </select>
        </label>
        <label class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Referencia (opcional)
          <input id="lugRef" type="text" value="${esc(e.referencia || "")}" placeholder="Ej. frente al mercado" class="mt-1 w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-xs font-semibold text-[#082022] normal-case tracking-normal" />
        </label>
      </div>
      <div class="flex flex-wrap items-center gap-2.5">
        <button type="button" data-acc="ubicar" class="bg-white border border-[#14504f] text-[#14504f] hover:bg-[#eef6f4] font-bold px-3.5 py-2 rounded-xl text-xs">${e.pos ? "Cambiar el punto en el mapa" : "Ubicar en el mapa"}</button>
        <span class="text-[11px] font-semibold ${e.pos ? "text-emerald-700" : "text-amber-700"}">
          ${e.pos ? `✓ Punto marcado${e.nombreMapa ? ": " + esc(e.nombreMapa) : ""} · <a class="underline" target="_blank" href="${verMapa(e.pos)}">ver</a>` : "Falta marcar el punto exacto en el mapa"}
        </span>
      </div>
      <p id="lugError" class="hidden text-[11px] font-bold text-rose-600"></p>
      <div class="flex gap-2">
        <button type="button" data-acc="guardar" class="bg-[#082022] hover:bg-[#0e3336] text-white font-bold px-4 py-2 rounded-xl text-xs">${e.estado === "sugerido" ? "Aprobar y guardar" : "Guardar lugar"}</button>
        <button type="button" data-acc="cancelar" class="bg-white border border-slate-300 hover:bg-slate-50 text-[#082022] font-bold px-4 py-2 rounded-xl text-xs">Cancelar</button>
      </div>
    </div>`;
}

function filaSugerido(l) {
  return `
    <div class="bg-white border border-amber-200 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2">
      <div class="min-w-0">
        <p class="font-extrabold text-[#082022] text-xs">${esc(l.nombre)}</p>
        <p class="text-[11px] text-slate-500">Marcado por un pasajero · ${fecha(l.creadoMs)} · <a class="underline" target="_blank" href="${verMapa(l)}">ver en el mapa</a></p>
      </div>
      <div class="flex gap-1.5">
        <button type="button" data-acc="revisar" data-id="${l.id}" class="bg-[#082022] hover:bg-[#0e3336] text-white font-bold px-3 py-1.5 rounded-xl text-[11px]">Revisar y aprobar</button>
        <button type="button" data-acc="borrar" data-id="${l.id}" class="bg-white border border-slate-300 hover:bg-rose-50 text-rose-700 font-bold px-3 py-1.5 rounded-xl text-[11px]">${porBorrar === l.id ? "¿Descartar? Toca otra vez" : "Descartar"}</button>
      </div>
    </div>`;
}

function pintarLista() {
  const caja = panel && panel.querySelector("#lugLista");
  if (!caja) return;
  const lista = lugares.filter(l => l.estado !== "sugerido" && (!filtro || coincide(`${l.nombre} ${l.referencia || ""} ${TIPOS_LUGAR[l.tipo] || ""}`, filtro)));
  if (!escuchando) { caja.innerHTML = `<p class="text-slate-500">Cargando…</p>`; return; }
  if (!lista.length) {
    caja.innerHTML = `<p class="text-slate-500">${filtro ? "Ningún lugar coincide con la búsqueda." : "Todavía no hay lugares. Toca «Agregar lugar» para cargar los hoteles y puntos más pedidos."}</p>`;
    return;
  }
  caja.innerHTML = lista.map(l => `
    <div class="border ${l.estado === "oculto" ? "border-slate-200 bg-slate-50 opacity-70" : "border-slate-200 bg-white"} rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2">
      <div class="min-w-0">
        <p class="font-extrabold text-[#082022]">${esc(l.nombre)} ${l.estado === "oculto" ? `<span class="ml-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-600">Oculto</span>` : ""}</p>
        <p class="text-[11px] text-slate-500">${esc(TIPOS_LUGAR[l.tipo] || "Otro")}${l.referencia ? " · " + esc(l.referencia) : ""} · <a class="underline" target="_blank" href="${verMapa(l)}">ver en el mapa</a></p>
      </div>
      <div class="flex gap-1.5">
        <button type="button" data-acc="editar" data-id="${l.id}" class="bg-white border border-slate-300 hover:bg-slate-50 text-[#082022] font-bold px-3 py-1.5 rounded-xl text-[11px]">Editar</button>
        <button type="button" data-acc="ocultar" data-id="${l.id}" class="bg-white border border-slate-300 hover:bg-slate-50 text-[#082022] font-bold px-3 py-1.5 rounded-xl text-[11px]">${l.estado === "oculto" ? "Mostrar" : "Ocultar"}</button>
        <button type="button" data-acc="borrar" data-id="${l.id}" class="bg-white border border-slate-300 hover:bg-rose-50 text-rose-700 font-bold px-3 py-1.5 rounded-xl text-[11px]">${porBorrar === l.id ? "¿Borrar? Toca otra vez" : "Borrar"}</button>
      </div>
    </div>`).join("");
  caja.querySelectorAll("[data-acc]").forEach(b => b.addEventListener("click", () => accion(b.dataset.acc, b.dataset.id)));
}

function conectar() {
  panel.querySelectorAll("[data-acc]").forEach(b => {
    if (b.closest("#lugLista")) return;   // la lista se conecta en pintarLista
    b.addEventListener("click", () => accion(b.dataset.acc, b.dataset.id));
  });
  const f = panel.querySelector("#lugFiltro");
  if (f) f.addEventListener("input", () => { filtro = f.value.trim(); pintarLista(); });
}

// ---------------------------------------------------------------------------
// Acciones
// ---------------------------------------------------------------------------
function leerFormulario() {
  if (!editando) return;
  const v = id => (panel.querySelector(id) || {}).value;
  editando.nombre = (v("#lugNombre") || "").trim();
  editando.tipo = v("#lugTipo") || "hotel";
  editando.referencia = (v("#lugRef") || "").trim();
}
function error(texto) {
  const p = panel.querySelector("#lugError");
  if (p) { p.textContent = texto; p.classList.remove("hidden"); }
}

async function accion(acc, id) {
  const l = id ? lugares.find(x => x.id === id) : null;
  if (acc === "nuevo") { editando = { nombre: "", tipo: "hotel", referencia: "", pos: null }; pintar(); panel.querySelector("#lugNombre")?.focus(); return; }
  if (acc === "cancelar") { editando = null; pintar(); return; }
  if (acc === "editar" || acc === "revisar") {
    if (!l) return;
    editando = { id: l.id, nombre: l.nombre, tipo: l.tipo || "otro", referencia: l.referencia || "", estado: l.estado, pos: { lat: l.lat, lng: l.lng } };
    if (acc === "revisar" && l.tipo === "otro") editando.tipo = "hotel";
    pintar();
    panel.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  if (acc === "ubicar") {
    leerFormulario();
    const r = await elegirLugar({
      titulo: editando.nombre ? `Ubica: ${editando.nombre}` : "Ubica el lugar",
      inicio: editando.pos ? { pos: editando.pos, texto: editando.nombre } : null
    });
    if (r && r.pos) {
      editando.pos = { lat: r.pos.lat, lng: r.pos.lng };
      editando.nombreMapa = r.texto;
      if (!editando.nombre && r.texto && !/^(Cerca de|Mi ubicación|Punto en el mapa)/.test(r.texto)) editando.nombre = r.texto.split(",")[0];
    }
    pintar();
    return;
  }
  if (acc === "guardar") {
    if (guardando) return;
    leerFormulario();
    const e = editando;
    if (e.nombre.length < 3) return error("Escribe el nombre del lugar (al menos 3 letras).");
    if (!e.pos) return error("Marca el punto exacto en el mapa con «Ubicar en el mapa».");
    const repetido = lugares.find(x => x.id !== e.id && x.estado !== "sugerido" && normal(x.nombre) === normal(e.nombre));
    if (repetido) return error(`Ya existe «${repetido.nombre}» en el directorio. Edítalo en lugar de crear otro.`);
    guardando = true;
    const datos = { nombre: e.nombre, tipo: e.tipo, referencia: e.referencia, lat: e.pos.lat, lng: e.pos.lng, estado: "activo", actualizadoMs: Date.now() };
    try {
      if (e.id) await updateDoc(doc(db, "lugares", e.id), datos);
      else await addDoc(collection(db, "lugares"), { ...datos, origen: "gerencia", creadoMs: Date.now() });
      editando = null;
      pintar();
    } catch (err) {
      error("No se pudo guardar: " + (err.code || err.message || err));
    } finally { guardando = false; }
    return;
  }
  if (acc === "ocultar" && l) {
    try { await updateDoc(doc(db, "lugares", l.id), { estado: l.estado === "oculto" ? "activo" : "oculto", actualizadoMs: Date.now() }); } catch (e) {}
    return;
  }
  if (acc === "borrar" && l) {
    // Dos toques para borrar (sin ventanas de confirmación)
    if (porBorrar !== l.id) {
      porBorrar = l.id; pintar();
      setTimeout(() => { if (porBorrar === l.id) { porBorrar = null; pintar(); } }, 4000);
      return;
    }
    porBorrar = null;
    try { await deleteDoc(doc(db, "lugares", l.id)); } catch (e) {}
    if (editando && editando.id === l.id) editando = null;
    pintar();
  }
}
