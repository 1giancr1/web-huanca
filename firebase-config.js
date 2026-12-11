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
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
  runTransaction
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
  retencionPorDefecto: 22,
  limiteDeudaBloqueo: 100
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
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
  runTransaction
};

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

// Regla única de bloqueo usada en todos los portales
export function estaBloqueada(u) {
  return Number(u?.deuda || 0) > EMPRESA_CONFIG.limiteDeudaBloqueo || u?.activo === false;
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
    for (const u of FLOTA_INICIAL) {
      await setDoc(doc(db, "unidades", u.id), u);
    }
  }
}
