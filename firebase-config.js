// ============================================================================
// CONFIGURACIÓN CENTRAL DE FIREBASE - TRANSPORTES SEÑOR DE HUANCA S.A.C.
// Conectado al proyecto: transportes-sr-de-huanca
// ============================================================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
  runTransaction,
  where,
  limit
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Proyecto REAL (producción)
const firebaseConfigProduccion = {
  apiKey: "AIzaSyAcCCMIDyl5cdNItiKrelFY5iA-AwF0_FM",
  authDomain: "transportes-sr-de-huanca.firebaseapp.com",
  projectId: "transportes-sr-de-huanca",
  storageBucket: "transportes-sr-de-huanca.firebasestorage.app",
  messagingSenderId: "442018051416",
  appId: "1:442018051416:web:485a25687755c2a2f1612d"
};

// Proyecto de PRUEBAS: pega aquí la configuración del segundo proyecto Firebase
const firebaseConfigPruebas = {
  apiKey: "AIzaSyCtEgIr970Ru04HAqwn3UE4GfQ-PbPRYuc",
  authDomain: "pruebas-huanca.firebaseapp.com",
  projectId: "pruebas-huanca",
  storageBucket: "pruebas-huanca.firebasestorage.app",
  messagingSenderId: "780288306526",
  appId: "1:780288306526:web:11e91c59a7fb4f7fcff3cf"
};

// Selección de entorno:
//  - Abrir cualquier página con ?env=pruebas activa el modo pruebas (queda guardado en este navegador).
//  - ?env=produccion vuelve al proyecto real.
//  - En localhost y en la vista previa de la rama "pruebas" se usa pruebas por defecto.
function detectarEntorno() {
  let env = "";
  try {
    const p = new URLSearchParams(window.location.search).get("env");
    if (p === "pruebas" || p === "produccion") localStorage.setItem("sh_env", p);
    env = localStorage.getItem("sh_env") || "";
  } catch (e) {}
  if (!env) {
    const h = window.location.hostname;
    // localhost o la URL de vista previa de Vercel de la rama "pruebas" → Firebase de pruebas
    env = (h === "localhost" || h === "127.0.0.1" || h.includes("-git-pruebas-")) ? "pruebas" : "produccion";
  }
  return env;
}

export const ENTORNO = detectarEntorno();
export const firebaseConfig = ENTORNO === "pruebas" ? firebaseConfigPruebas : firebaseConfigProduccion;

// Aviso visible para no confundir pruebas con datos reales
if (ENTORNO === "pruebas") {
  const pintarAviso = () => {
    const b = document.createElement("div");
    b.textContent = "MODO PRUEBAS — los datos van al Firebase de pruebas";
    b.style.cssText = "position:fixed;left:0;right:0;bottom:0;z-index:9999;background:#b45309;color:#fff;font:700 11px sans-serif;text-align:center;padding:4px calc(4px + env(safe-area-inset-bottom,0px));";
    document.body.appendChild(b);
  };
  if (document.body) pintarAviso(); else document.addEventListener("DOMContentLoaded", pintarAviso);
}

// Datos operativos de tu empresa
export const EMPRESA_CONFIG = {
  nombre: "Señor de Huanca Espinar S.A.C.",
  ruc: "20612345678",
  whatsappCentral: "51984000111",
  yapeEmpresa: "984-000-111 (Señor de Huanca Espinar S.A.C.)",
  cuentaBCP: "BCP Soles: 285-9918273-0-44 | CCI: 002-28500991827304452",
  claveGerencia: "2026",
  retencionPorDefecto: 22,       // % que se queda la S.A.C. de cada viaje
  limiteDeudaBloqueo: 100,       // tope de seguridad (S/)
  diasMaximoDeuda: 7,            // cada retención debe pagarse dentro de estos días
  horasAlertaVerificacion: 48,   // alerta a gerencia por pagos a la S.A.C. sin verificar
  // Programa de metas (valores iniciales; gerencia los cambia desde su panel → config/programa)
  programa: {
    metaMensual: 1500,           // S/ en facturas de grifo/taller aprobadas en el mes
    premioMonto: 150,            // S/ de combustible gratis en el grifo aliado
    requiereAlDia: true,         // si está bloqueado al cierre, el premio queda retenido
    diasVencePremio: 30          // días para canjear el premio desde que está disponible
  }
};

export const isFirebaseConfigured = !firebaseConfig.apiKey.includes("PEGA_AQUI");

let app = null;
let db = null;

if (isFirebaseConfigured) {
  app = initializeApp(firebaseConfig);
  db = getFirestore(app);
}

export {
  db,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
  runTransaction,
  where,
  limit
};

// ============================================================================
// SALDO ÚNICO DEL CHOFER + HISTORIAL DE MOVIMIENTOS
// unidad.deuda = saldo neto: positivo = el chofer debe a la S.A.C.;
//                            negativo = la S.A.C. le debe al chofer (saldo a favor)
// unidad.cargosAbiertos = [{monto, fecha}] partes de la deuda aún sin pagar, de la más
//                         antigua a la más nueva (para la regla de los 7 días)
// ============================================================================
export const r2 = n => Math.round(Number(n || 0) * 100) / 100;
export const DIA_MS = 86400000;

export function tsMs(val) {
  if (!val) return 0;
  if (typeof val === "number") return val;
  if (typeof val.toMillis === "function") return val.toMillis();
  if (val.seconds) return val.seconds * 1000;
  return 0;
}

// Aplica un movimiento al saldo. delta > 0 aumenta lo que debe el chofer; delta < 0 lo reduce.
// Los pagos y créditos cancelan primero la deuda más antigua.
export function aplicarDelta(u, delta, fechaMs = Date.now()) {
  let deuda = r2(u.deuda);
  let cargos = Array.isArray(u.cargosAbiertos)
    ? u.cargosAbiertos.map(c => ({ monto: r2(c.monto), fecha: c.fecha }))
    : (deuda > 0 ? [{ monto: deuda, fecha: fechaMs }] : []);
  delta = r2(delta);

  if (delta > 0) {
    const favor = deuda < 0 ? -deuda : 0;
    const nuevo = r2(delta - Math.min(favor, delta)); // primero se descuenta del saldo a favor
    if (nuevo > 0) cargos.push({ monto: nuevo, fecha: fechaMs });
  } else if (delta < 0) {
    let resto = -delta;
    while (resto > 0.004 && cargos.length) {
      if (cargos[0].monto <= resto + 0.004) {
        resto = r2(resto - cargos[0].monto);
        cargos.shift();
      } else {
        cargos[0].monto = r2(cargos[0].monto - resto);
        resto = 0;
      }
    }
  }
  deuda = r2(deuda + delta);
  if (deuda <= 0) cargos = [];
  return { deuda, cargosAbiertos: cargos };
}

// Regla única de bloqueo: deuda > tope, o alguna parte de la deuda con más de N días sin pagar
export function estadoBloqueo(u, ahora = Date.now()) {
  const deuda = r2(u?.deuda);
  const cargos = Array.isArray(u?.cargosAbiertos) ? u.cargosAbiertos : [];
  const masAntiguo = deuda > 0 && cargos.length ? cargos[0].fecha : null;
  const diasDeuda = masAntiguo ? (ahora - masAntiguo) / DIA_MS : 0;
  const venceEnDias = masAntiguo ? EMPRESA_CONFIG.diasMaximoDeuda - diasDeuda : null;

  if (deuda > EMPRESA_CONFIG.limiteDeudaBloqueo) {
    return { bloqueado: true, motivo: "tope", deuda, diasDeuda, venceEnDias,
      texto: `Deuda mayor a S/ ${EMPRESA_CONFIG.limiteDeudaBloqueo.toFixed(2)}.` };
  }
  if (masAntiguo && diasDeuda > EMPRESA_CONFIG.diasMaximoDeuda) {
    return { bloqueado: true, motivo: "antiguedad", deuda, diasDeuda, venceEnDias,
      texto: `Tienes deuda con más de ${EMPRESA_CONFIG.diasMaximoDeuda} días sin pagar.` };
  }
  return { bloqueado: false, motivo: null, deuda, diasDeuda, venceEnDias, texto: "" };
}

export function estaBloqueada(u) {
  return estadoBloqueo(u).bloqueado;
}

// Texto del saldo para mostrar: "Debe S/ 20.00" o "A favor S/ 15.00"
export function textoSaldo(deuda) {
  const d = r2(deuda);
  if (d > 0) return { etiqueta: "Debe", monto: d, aFavor: false };
  if (d < 0) return { etiqueta: "A favor", monto: -d, aFavor: true };
  return { etiqueta: "Al día", monto: 0, aFavor: false };
}

// Dentro de una transacción: escribe el nuevo saldo de la unidad y su movimiento en el historial.
// IMPORTANTE: llamar después de todas las lecturas (tx.get) de la transacción.
export function escribirMovimientoTx(tx, unidadId, unidadData, mov) {
  const ahora = Date.now();
  const nuevo = aplicarDelta(unidadData, mov.delta, ahora);
  tx.update(doc(db, "unidades", unidadId), nuevo);
  tx.set(doc(collection(db, "movimientos")), {
    unidadId,
    unidadNumero: unidadData.numero || "",
    chofer: unidadData.chofer || "",
    tipo: mov.tipo,                  // retencion | credito_viaje | abono | pago_chofer
    delta: r2(mov.delta),
    descripcion: mov.descripcion || "",
    ref: mov.ref || "",
    medio: mov.medio || "",
    operacion: mov.operacion || "",
    nota: mov.nota || "",
    registradoPor: mov.registradoPor || "gerencia",
    saldoAnterior: r2(unidadData.deuda),
    saldoResultante: nuevo.deuda,
    fechaMs: ahora,
    fechaTexto: new Date(ahora).toLocaleString("es-PE"),
    createdAt: serverTimestamp()
  });
  return nuevo;
}

// Números de operación (Yape/transferencia): se reservan para que no se usen dos veces
export function normalizarOperacion(op) {
  return String(op || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}
export function refOperacion(op) {
  return doc(db, "operaciones", normalizarOperacion(op));
}

// Mensaje de WhatsApp listo para abrir (la persona solo pulsa "Enviar")
export function linkWhatsapp(numero, texto) {
  const tel = String(numero || "").replace(/\D/g, "");
  const n = tel.length === 9 ? "51" + tel : tel;
  return `https://wa.me/${n}?text=${encodeURIComponent(texto)}`;
}

// ============================================================================
// METAS, PREMIOS Y RANKING
// ============================================================================
const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto",
  "Septiembre", "Octubre", "Noviembre", "Diciembre"];

// "2026-12" a partir de una fecha en ms (hora local)
export function mesClave(ms = Date.now()) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
export function mesAnterior(clave = mesClave()) {
  const [y, m] = clave.split("-").map(Number);
  return mesClave(new Date(y, m - 2, 15).getTime());
}
export function nombreMes(clave) {
  const [y, m] = String(clave || "").split("-").map(Number);
  return MESES[m - 1] ? `${MESES[m - 1]} ${y}` : clave;
}

// Serie y número de factura: "f001-00004521" → "F001-4521". Devuelve "" si no es válido.
export function normalizarSerie(serie) {
  const s = String(serie || "").toUpperCase().replace(/\s+/g, "");
  const m = s.match(/^([A-Z0-9]{4})-?0*(\d{1,8})$/);
  return m ? `${m[1]}-${m[2]}` : "";
}
// Llave única de un comprobante (mismo emisor + mismo número = misma factura)
export function claveComprobante(rucEmisor, serie) {
  return `${String(rucEmisor || "").replace(/\D/g, "")}_${normalizarSerie(serie)}`;
}

// Escapa texto escrito por usuarios antes de meterlo en HTML
export function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// Estado de un gasto (los antiguos sin estado cuentan como "por revisar")
export function estadoGasto(g) {
  return g.estado || "por_revisar";
}
export function mesDeGasto(g) {
  return g.mes || mesClave(g.fechaMs || tsMs(g.createdAt) || Date.now());
}

// Combina la configuración guardada por gerencia con los valores iniciales
export function programaConDefaults(data) {
  return { ...EMPRESA_CONFIG.programa, ...(data || {}) };
}

// Estado visible de un premio (el vencimiento se calcula, no se guarda)
export function estadoPremio(p, ahora = Date.now()) {
  if (p.estado === "disponible" && p.venceMs && ahora > p.venceMs) return "vencido";
  return p.estado;
}

// Seguimiento en vivo: token aleatorio difícil de adivinar y enlace para el pasajero
export function generarTokenSeguimiento() {
  const a = new Uint8Array(15); crypto.getRandomValues(a);
  return Array.from(a, b => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
}
export function enlaceSeguimiento(token) {
  return `${location.origin}/seguir?t=${token}${ENTORNO === "pruebas" ? "&env=pruebas" : ""}`;
}

// WhatsApp automático al pasajero (lo envía el servidor: /api/whatsapp).
// evento: "pedido" (id del retorno) | "aceptado" | "llego" (id del servicio).
// Nunca lanza error: devuelve { ok:false, motivo } si no se pudo (sin internet, sin configurar…).
export async function avisarWhatsapp(evento, id) {
  try {
    const r = await fetch("/api/whatsapp", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ evento, id, env: ENTORNO })
    });
    return await r.json().catch(() => ({ ok: false, motivo: "respuesta" }));
  } catch (e) {
    return { ok: false, motivo: "red" };
  }
}

// Código de ticket corto y difícil de repetir: SH-7K3P9Q
export function generarTicket(prefijo) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return `${prefijo}-${s}`;
}

// Devuelve la flota desde Firestore (fuente real); si no hay conexión o está vacía, usa FLOTA_INICIAL
export async function cargarFlota() {
  if (!db) return [...FLOTA_INICIAL];
  try {
    const snap = await getDocs(collection(db, "unidades"));
    const arr = [];
    snap.forEach(d => arr.push({ id: d.id, ...d.data() }));
    if (!arr.length) return [...FLOTA_INICIAL];
    arr.sort((a, b) => String(a.numero).localeCompare(String(b.numero)));
    return arr;
  } catch (e) {
    return [...FLOTA_INICIAL];
  }
}

// Flota inicial de 20 unidades
export const FLOTA_INICIAL = [
  { id: "U01", numero: "01", placa: "V8B-512", chofer: "Carlos Mamani Quispe", dni: "41234501", vehiculo: "Toyota Corolla Sedan", yape: "984-111-001", deuda: 45.00, activo: true },
  { id: "U02", numero: "02", placa: "X4K-219", chofer: "Juan Quispe Condori", dni: "41234502", vehiculo: "Hyundai Elantra", yape: "984-111-002", deuda: 130.00, activo: false },
  { id: "U03", numero: "03", placa: "V9M-804", chofer: "Luis Huamán Ccama", dni: "41234503", vehiculo: "Toyota Yaris", yape: "984-111-003", deuda: 22.00, activo: true },
  { id: "U04", numero: "04", placa: "B7T-331", chofer: "Marco Antonio Choque", dni: "41234504", vehiculo: "Kia Cerato", yape: "984-111-004", deuda: 0.00, activo: true },
  { id: "U05", numero: "05", placa: "C2R-615", chofer: "Edgar Flores Apaza", dni: "41234505", vehiculo: "Toyota Hilux 4x4", yape: "984-111-005", deuda: 60.00, activo: true },
  { id: "U06", numero: "06", placa: "D5N-902", chofer: "Wilber Cárdenas Tito", dni: "41234506", vehiculo: "Nissan Sentra", yape: "984-111-006", deuda: 15.00, activo: true },
  { id: "U07", numero: "07", placa: "F1P-448", chofer: "René Vilca Huanca", dni: "41234507", vehiculo: "Toyota Corolla", yape: "984-111-007", deuda: 0.00, activo: true },
  { id: "U08", numero: "08", placa: "G8L-773", chofer: "Héctor Mendoza Puma", dni: "41234508", vehiculo: "Hyundai Tucson", yape: "984-111-008", deuda: 35.00, activo: true },
  { id: "U09", numero: "09", placa: "H3S-129", chofer: "José Luis Cutipa", dni: "41234509", vehiculo: "Toyota Avanza", yape: "984-111-009", deuda: 0.00, activo: true },
  { id: "U10", numero: "10", placa: "J6W-550", chofer: "Percy Supo Mamani", dni: "41234510", vehiculo: "Kia Sportage", yape: "984-111-010", deuda: 50.00, activo: true },
  { id: "U11", numero: "11", placa: "K9Y-304", chofer: "Raúl Calcina Chura", dni: "41234511", vehiculo: "Toyota Yaris", yape: "984-111-011", deuda: 0.00, activo: true },
  { id: "U12", numero: "12", placa: "L2Z-817", chofer: "Óscar Hancco Nina", dni: "41234512", vehiculo: "Nissan Versa", yape: "984-111-012", deuda: 40.00, activo: true },
  { id: "U13", numero: "13", placa: "M4X-662", chofer: "David Ticona Larico", dni: "41234513", vehiculo: "Toyota Hilux 4x4", yape: "984-111-013", deuda: 0.00, activo: true },
  { id: "U14", numero: "14", placa: "N7V-941", chofer: "Víctor Hugo Turpo", dni: "41234514", vehiculo: "Hyundai Accent", yape: "984-111-014", deuda: 25.00, activo: true },
  { id: "U15", numero: "15", placa: "P1Q-208", chofer: "Ángel Cruz Pacori", dni: "41234515", vehiculo: "Toyota Corolla", yape: "984-111-015", deuda: 0.00, activo: true },
  { id: "U16", numero: "16", placa: "Q5B-739", chofer: "Rolando Quispe Yana", dni: "41234516", vehiculo: "Kia Rio Sedan", yape: "984-111-016", deuda: 70.00, activo: true },
  { id: "U17", numero: "17", placa: "R8D-415", chofer: "César Augusto Merma", dni: "41234517", vehiculo: "Toyota RAV4", yape: "984-111-017", deuda: 0.00, activo: true },
  { id: "U18", numero: "18", placa: "S3F-890", chofer: "Fredy Coaquira Huarca", dni: "41234518", vehiculo: "Hyundai Elantra", yape: "984-111-018", deuda: 18.00, activo: true },
  { id: "U19", numero: "19", placa: "T6G-154", chofer: "Mario Alberto Jara", dni: "41234519", vehiculo: "Nissan Frontier 4x4", yape: "984-111-019", deuda: 0.00, activo: true },
  { id: "U20", numero: "20", placa: "U9H-627", chofer: "Efraín Condori Salas", dni: "41234520", vehiculo: "Toyota Corolla", yape: "984-111-020", deuda: 30.00, activo: true }
];

export async function asegurarFlotaInicial() {
  if (!db) return;
  const u01Ref = doc(db, "unidades", "U01");
  const snap = await getDoc(u01Ref);
  if (!snap.exists()) {
    const ahora = Date.now();
    for (const u of FLOTA_INICIAL) {
      const { activo, ...datos } = u;
      await setDoc(doc(db, "unidades", u.id), {
        ...datos,
        cargosAbiertos: u.deuda > 0 ? [{ monto: u.deuda, fecha: ahora }] : []
      });
    }
  }
}
