// Función Serverless en Vercel: POST /api/whatsapp
// Envía mensajes automáticos de WhatsApp al pasajero con la API oficial de WhatsApp (Meta Cloud API).
//
// Cuerpo: { evento: "pedido" | "aceptado" | "llego", id: "<id del documento>", env: "pruebas" | "produccion" }
//   pedido   → retornos/{id}   : "Recibimos tu pedido de movilidad…"
//   aceptado → servicios/{id}  : "Tu conductor aceptó tu viaje… síguelo aquí: <enlace>"
//   llego    → servicios/{id}  : "Tu movilidad llegó al punto de recojo…"
//
// El número de destino SIEMPRE se lee del pedido guardado en Firestore (nunca del cuerpo de la
// petición), así esta función no se puede usar para escribir a cualquier número.
// Cada mensaje se envía una sola vez por pedido/servicio (queda marcado en el campo "wa").
//
// Variables de entorno en Vercel (Settings → Environment Variables):
//   WA_TOKEN       Token de acceso de la app de Meta (WhatsApp → API Setup)
//   WA_PHONE_ID    "Phone number ID" del número que envía
//   WA_IDIOMA      Idioma de las plantillas (por defecto "es")
//   WA_TPL_PEDIDO / WA_TPL_ACEPTADO / WA_TPL_LLEGO   Nombres de plantilla (opcional; ver valores por defecto)
// Sin WA_TOKEN / WA_PHONE_ID responde { ok:false, motivo:"no_configurado" } y la web sigue funcionando.

const PROYECTOS = {
  pruebas: { id: "pruebas-huanca", key: "AIzaSyCtEgIr970Ru04HAqwn3UE4GfQ-PbPRYuc" },
  produccion: { id: "transportes-sr-de-huanca", key: "AIzaSyAcCCMIDyl5cdNItiKrelFY5iA-AwF0_FM" }
};
const GRAPH = process.env.WA_API_BASE || "https://graph.facebook.com/v21.0";
const PEDIDO_MAX_MS = 30 * 60 * 1000;   // solo se confirma un pedido recién hecho

// --- Firestore REST (formato de valores) ------------------------------------
function desdeFs(v) {
  if (!v || typeof v !== "object") return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("timestampValue" in v) return Date.parse(v.timestampValue);
  if ("nullValue" in v) return null;
  if ("mapValue" in v) { const o = {}; for (const [k, x] of Object.entries(v.mapValue.fields || {})) o[k] = desdeFs(x); return o; }
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(desdeFs);
  return null;
}
function aFs(x) {
  if (x === null || x === undefined) return { nullValue: null };
  if (typeof x === "boolean") return { booleanValue: x };
  if (typeof x === "number") return Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x };
  if (typeof x === "object") { const f = {}; for (const [k, v] of Object.entries(x)) f[k] = aFs(v); return { mapValue: { fields: f } }; }
  return { stringValue: String(x) };
}
const urlDoc = (p, ruta) => `https://firestore.googleapis.com/v1/projects/${p.id}/databases/(default)/documents/${ruta}`;
async function leerDoc(p, ruta) {
  const r = await fetch(`${urlDoc(p, ruta)}?key=${p.key}`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error("firestore " + r.status);
  const j = await r.json();
  const o = {}; for (const [k, v] of Object.entries(j.fields || {})) o[k] = desdeFs(v);
  return o;
}
async function marcar(p, ruta, campo, valor) {
  const r = await fetch(`${urlDoc(p, ruta)}?key=${p.key}&updateMask.fieldPaths=${encodeURIComponent(campo)}`, {
    method: "PATCH", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields: { [campo.split(".")[0]]: campo.includes(".") ? aFs({ [campo.split(".")[1]]: valor }) : aFs(valor) } })
  });
  if (!r.ok) throw new Error("firestore " + r.status);
}

// --- Mensajes ---------------------------------------------------------------
const telefono = c => { const d = String(c || "").replace(/\D/g, ""); return d.length === 9 ? "51" + d : d; };
const corto = (t, n = 60) => { const s = String(t || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : (s || "—"); };
const nombreDe = t => corto(String(t || "").split("(")[0], 40);

function armar(evento, d, enlace) {
  if (evento === "pedido") return {
    plantilla: process.env.WA_TPL_PEDIDO || "pedido_recibido",
    // Hola, recibimos tu pedido de movilidad {{1}}. Recojo: {{2}}. Destino: {{3}}. Te avisaremos por aquí cuando un conductor acepte tu viaje.
    params: [d.ticketCodigo || "", corto(d.origen), corto(d.destino)]
  };
  if (evento === "aceptado") return {
    plantilla: process.env.WA_TPL_ACEPTADO || "conductor_en_camino",
    // Tu conductor {{1}} aceptó tu viaje y va hacia {{2}} en la unidad #{{3}}, placa {{4}}. Síguelo en vivo aquí: {{5}}
    params: [nombreDe(d.chofer), corto(d.recojo), String(d.unidadNumero || "—"), d.placa || "—", enlace]
  };
  return {
    plantilla: process.env.WA_TPL_LLEGO || "movilidad_llego",
    // Tu movilidad llegó a {{1}}. Unidad #{{2}}, placa {{3}}. Tu conductor {{4}} te está esperando.
    params: [corto(d.recojo), String(d.unidadNumero || "—"), d.placa || "—", nombreDe(d.chofer)]
  };
}

async function enviarWhatsapp(numero, plantilla, params) {
  const r = await fetch(`${GRAPH}/${process.env.WA_PHONE_ID}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.WA_TOKEN}` },
    body: JSON.stringify({
      messaging_product: "whatsapp", to: numero, type: "template",
      template: {
        name: plantilla, language: { code: process.env.WA_IDIOMA || "es" },
        components: [{ type: "body", parameters: params.map(t => ({ type: "text", text: String(t) })) }]
      }
    })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && (j.error.message || j.error.code)) || ("whatsapp " + r.status));
  return (j.messages && j.messages[0] && j.messages[0].id) || "";
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ ok: false, motivo: "metodo" });

  let b = req.body || {};
  if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  const evento = String(b.evento || "");
  const id = String(b.id || "");
  const env = b.env === "pruebas" ? "pruebas" : "produccion";
  if (!["pedido", "aceptado", "llego"].includes(evento) || !/^[A-Za-z0-9_-]{6,40}$/.test(id)) {
    return res.status(400).json({ ok: false, motivo: "datos" });
  }
  if (!process.env.WA_TOKEN || !process.env.WA_PHONE_ID) return res.status(200).json({ ok: false, motivo: "no_configurado" });

  const p = PROYECTOS[env];
  const ruta = (evento === "pedido" ? "retornos/" : "servicios/") + id;
  try {
    const d = await leerDoc(p, ruta);
    if (!d) return res.status(404).json({ ok: false, motivo: "no_existe" });
    if (d.wa && d.wa[evento] && d.wa[evento].ok) return res.status(200).json({ ok: true, repetido: true });

    // Cada mensaje solo en su momento del viaje
    const ahora = Date.now();
    if (evento === "pedido" && !(d.createdAt && ahora - d.createdAt < PEDIDO_MAX_MS)) return res.status(409).json({ ok: false, motivo: "fuera_de_tiempo" });
    if (evento === "aceptado" && d.estado !== "activo") return res.status(409).json({ ok: false, motivo: "estado" });
    if (evento === "llego" && (d.estado !== "activo" || d.fase !== "en_punto")) return res.status(409).json({ ok: false, motivo: "estado" });

    const numero = telefono(evento === "pedido" ? d.contacto : d.pasajeroContacto);
    if (!/^\d{11,13}$/.test(numero)) return res.status(200).json({ ok: false, motivo: "sin_numero" });

    const host = req.headers["x-forwarded-host"] || req.headers.host || "";
    const enlace = d.token ? `https://${host}/seguir?t=${d.token}${env === "pruebas" ? "&env=pruebas" : ""}` : "";
    const m = armar(evento, d, enlace);
    try {
      const msgId = await enviarWhatsapp(numero, m.plantilla, m.params);
      await marcar(p, ruta, "wa." + evento, { ok: true, ms: ahora, id: msgId }).catch(() => {});
      return res.status(200).json({ ok: true });
    } catch (e) {
      const error = String(e.message || e).slice(0, 200);
      await marcar(p, ruta, "wa." + evento, { ok: false, ms: ahora, error }).catch(() => {});
      return res.status(200).json({ ok: false, motivo: "whatsapp", error });
    }
  } catch (e) {
    return res.status(500).json({ ok: false, motivo: "servidor" });
  }
};
