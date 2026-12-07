// ========================================================
// MÓDULO: EXTRACCIÓN INTELIGENTE DESDE GMAIL (GmailService.gs)
// ========================================================

const EMAIL_IGNORE_URLS = ["unsubscribe", "privacy", "privacidad", "baja", "terms", "facebook", "twitter", "instagram", "linkedin.com/company", "preferences", "settings", "help"];
const EMAIL_UI_NOISE = ["ver mas", "ver empleo", "ver empleos", "postularme", "postularse", "aplicar", "apply now", "view job", "learn more", "ver vacante", "ver empresa", "click here", "ver todas", "see all", "unsubscribe", "manage alerts", "darse de baja"];

/**
 * Normaliza URLs de correo eliminando entidades HTML y parámetros dinámicos de tracking.
 */
function normalizeTrackingUrl(rawUrl) {
  const clean = String(rawUrl || "").replace(/&amp;/gi, "&").trim();
  const qIdx = clean.indexOf("?");
  if (qIdx === -1) return clean;
  const base = clean.substring(0, qIdx);
  const trackingRe = /^(?:utm_[a-z0-9_]+|trk|trkinfo|trackingid|midtoken|midsig|eid|otp|lipi|refid|fbclid|gclid|mc_cid|mc_eid|__s|_hsenc|_hsmi)$/i;
  const kept = clean.substring(qIdx + 1).split("&").filter(p => p && !trackingRe.test(p.split("=")[0]));
  return kept.length > 0 ? `${base}?${kept.join("&")}` : base;
}

/**
 * Reemplaza enlaces útiles del HTML por códigos cortos [L1], [L2]... descartando ruido UI y duplicados.
 */
function extractEmailLinksMap(htmlBody, existingLinks) {
  const urlMap = {};
  const seenUrlToToken = new Map();
  let seq = 0;
  const sinCss = String(htmlBody || "").replace(/<(?:style|script|head)\b[\s\S]*?<\/(?:style|script|head)>/gi, " ");
  const textWithTokens = sinCss.replace(/<a\b[^>]*?\bhref=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (m, rawUrl, inner) => {
    const cleanUrl = normalizeTrackingUrl(rawUrl);
    const uMin = cleanUrl.toLowerCase();
    const label = inner.replace(/<[^>]*>?/gm, " ").replace(/\s+/g, " ").trim();
    const labelNorm = normalizeText(label);
    if (!label || existingLinks.has(rawUrl.trim()) || existingLinks.has(cleanUrl)) return " ";
    if (EMAIL_IGNORE_URLS.some(w => uMin.includes(w) || labelNorm.includes(w))) return " ";
    if (EMAIL_UI_NOISE.some(r => labelNorm === r)) return " ";
    if (seenUrlToToken.has(cleanUrl)) return ` ${label} [${seenUrlToToken.get(cleanUrl)}] `;
    const token = `L${++seq}`;
    seenUrlToToken.set(cleanUrl, token);
    urlMap[token] = cleanUrl;
    return ` ${label} [${token}] `;
  });
  return { textWithTokens, urlMap };
}

/**
 * Estructura un correo HTML en bloques por línea con referencias cortas [L#] para análisis IA rápido.
 */
function prepareEmailForAi(htmlBody, existingLinks) {
  if (!htmlBody) return { text: "", urlMap: {} };
  const { textWithTokens, urlMap } = extractEmailLinksMap(htmlBody, existingLinks);
  const text = textWithTokens
    .replace(/<\/?(?:tr|td|th|div|p|li|br|h[1-6]|section|article)[^>]*>/gi, "\n")
    .replace(/<[^>]*>?/gm, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\n[ \t]*\n+/g, "\n")
    .trim()
    .substring(0, 6500);
  return { text, urlMap };
}

/**
 * Convierte el cuerpo HTML de un correo en texto estructurado con enlaces limpios expandidos.
 */
function cleanEmailHtmlToText(htmlBody, existingLinks) {
  const { text, urlMap } = prepareEmailForAi(htmlBody, existingLinks);
  if (!text) return "";
  return text.replace(/\[(L\d+)\]/g, (m, id) => urlMap[id] ? `[URL: ${urlMap[id]}]` : m).substring(0, 7000);
}

/**
 * Resuelve la URL final de una vacante devuelta por la IA desde su código [L#] o enlace directo.
 */
function resolveEmailJobLink(item, urlMap) {
  const rawId = String(item.enlace_id || item.enlace || "").replace(/[\[\]]/g, "").trim();
  const mapped = (urlMap && urlMap[rawId]) ? urlMap[rawId] : String(item.enlace || rawId);
  return normalizeTrackingUrl(mapped);
}

/**
 * Convierte el JSON extraído por la IA desde un correo en vacantes candidatas válidas.
 */
function mapEmailAiJobs(items, fecha, existingLinks, dateMap, urlMap) {
  if (!Array.isArray(items)) return [];
  const result = [];
  items.forEach(item => {
    const link = resolveEmailJobLink(item, urlMap);
    const title = String(item.titulo || "").trim();
    const desc = String(item.descripcion || "").trim();
    const loc = String(item.ubicacion || "").trim();
    if (!title || !/^https?:\/\//i.test(link) || existingLinks.has(link)) return;
    if (desc.length < 40 && !isRemoteBoardUrl(link)) return;
    if (isExcludedRole(title, desc, loc, link) || item.es_remoto_confirmado === false) return;
    if (!isConfirmedRemote(title, desc, loc, link)) return;
    dateMap.set(link, fecha);
    result.push({
      title, company: String(item.empresa || "").trim(), link, fechaPublicacion: fecha,
      modalidad: hasRemoteIndications(title, desc, loc) ? "Remoto" : "",
      location: loc, worldwideConfirmed: isWorldwideText(`${title} ${desc} ${loc}`),
      description: desc.substring(0, 1200), idioma: detectLanguage(title, link, desc), source: "Correo / Gmail"
    });
  });
  return result;
}

/**
 * Construye el esquema JSON esperado para extracción de vacantes desde correos.
 */
function getEmailAiSchema() {
  return {
    type: "ARRAY",
    items: {
      type: "OBJECT",
      properties: {
        titulo: { type: "STRING" }, empresa: { type: "STRING" }, ubicacion: { type: "STRING" },
        descripcion: { type: "STRING" }, enlace_id: { type: "STRING" }, es_remoto_confirmado: { type: "BOOLEAN" }
      },
      required: ["titulo", "empresa", "ubicacion", "descripcion", "enlace_id", "es_remoto_confirmado"]
    }
  };
}

/**
 * Genera el prompt de extracción estructural con códigos cortos [L#].
 */
function buildEmailAiPrompt(subject, sender, structuredText) {
  return [
    "Extrae ÚNICAMENTE vacantes 100% REMOTAS reales del correo. Cada enlace viene marcado como [L1], [L2], etc.; devuelve en enlace_id exactamente ese código (ej. 'L1').",
    "Conserva en ubicacion el lugar exacto que indique el correo (o '' si no dice) SIN inventar 'Global'. Resume en descripcion tareas, requisitos y sueldo reales del correo (sin texto genérico; si faltan detalles, déjala vacía). Descarta empleos presenciales, híbridos o limitados a un país/ciudad sin teletrabajo mundial.",
    `Asunto: ${subject} | Remitente: ${sender}\nContenido:\n${String(structuredText || "").substring(0, 6000)}`
  ].join("\n\n");
}

/**
 * Parsea la respuesta cruda de Gemini para un correo y la convierte en vacantes o null si falló el JSON.
 */
function parseGmailAiText(raw, fecha, existingLinks, dateMap, urlMap) {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(JSON.parse(raw).candidates[0].content.parts[0].text);
    return mapEmailAiJobs(parsed, fecha, existingLinks, dateMap, urlMap);
  } catch (e) {
    return null;
  }
}

/**
 * Usa Gemini de forma individual para extraer vacantes remotas de un correo.
 */
function extractEmailJobsWithAi(subject, sender, fecha, structuredText, urlMap, existingLinks, dateMap) {
  const apiKey = typeof getGeminiApiKey === "function" ? getGeminiApiKey() : "";
  if (!apiKey || !structuredText || !/\[L\d+\]/.test(structuredText)) return null;
  const raw = callGeminiApi(buildEmailAiPrompt(subject, sender, structuredText), null, apiKey, getEmailAiSchema());
  return parseGmailAiText(raw, fecha, existingLinks, dateMap, urlMap);
}

/**
 * Ejecuta el respaldo determinista HTML o texto plano sobre un mensaje preparado.
 */
function fallbackMsgJobs(entry, existingLinks, dateMap) {
  const htmlJobs = extractHtmlJobLinks(entry.htmlBody, entry.subject, entry.sender, entry.fecha, existingLinks, dateMap);
  return htmlJobs.length > 0 ? htmlJobs : extractPlainTextJob(entry.plainBody, entry.subject, entry.sender, entry.fecha, existingLinks, dateMap);
}

/**
 * Prepara la metadata de un mensaje reciente de Gmail e indica si califica para lote IA.
 */
function inspectGmailMsg(msg, existingLinks) {
  const fecha = normalizeDate(msg.getDate());
  if (!isRecentDate(fecha, DIAS_MAXIMOS_FEEDS)) return null;
  const subject = msg.getSubject() || "Oferta de empleo";
  const sender = msg.getFrom() || "";
  const htmlBody = msg.getBody() || "";
  const plainBody = msg.getPlainBody() || "";
  const prep = prepareEmailForAi(htmlBody, existingLinks);
  const isAiReady = /\[L\d+\]/.test(prep.text) && matchesKeywords(subject, prep.text, "");
  return { fecha, subject, sender, htmlBody, plainBody, prep, isAiReady };
}

/**
 * Recolecta entradas recientes de los hilos de Gmail separando el cupo IA del respaldo HTML.
 */
function collectGmailEntries(threads, existingLinks, aiLimit) {
  const aiEntries = [];
  const fallbackEntries = [];
  threads.forEach(thread => {
    const messages = thread.getMessages();
    if (!messages || messages.length === 0) return;
    messages.slice(-2).forEach(msg => {
      const entry = inspectGmailMsg(msg, existingLinks);
      if (!entry) return;
      if (entry.isAiReady && aiEntries.length < aiLimit) aiEntries.push(entry);
      else fallbackEntries.push(entry);
    });
  });
  return { aiEntries, fallbackEntries };
}

/**
 * Analiza en paralelo todos los correos elegibles con Gemini y usa respaldo HTML si alguno falla.
 */
function runGmailAiBatch(aiEntries, existingLinks, dateMap) {
  const apiKey = typeof getGeminiApiKey === "function" ? getGeminiApiKey() : "";
  if (!apiKey || aiEntries.length === 0) {
    return aiEntries.reduce((acc, e) => acc.concat(fallbackMsgJobs(e, existingLinks, dateMap)), []);
  }
  const schema = getEmailAiSchema();
  const raws = fetchGeminiRawBatches(
    (model, idx) => buildGeminiFetchReq(buildEmailAiPrompt(aiEntries[idx].subject, aiEntries[idx].sender, aiEntries[idx].prep.text), null, apiKey, schema, model),
    aiEntries.length
  );
  const jobs = [];
  aiEntries.forEach((e, idx) => {
    const parsed = parseGmailAiText(raws[idx], e.fecha, existingLinks, dateMap, e.prep.urlMap);
    jobs.push(...(parsed !== null ? parsed : fallbackMsgJobs(e, existingLinks, dateMap)));
  });
  return jobs;
}

/**
 * Consulta Gmail (máx. 10 hilos) ejecutando extracción IA en lote paralelo respetando el tiempo límite.
 */
function fetchGmailJobs(existingLinks, dateMap, deadline) {
  if (!ACTIVAR_GMAIL) return [];
  const vacantes = [];
  const aiMax = typeof MAX_GMAIL_AI_THREADS !== "undefined" ? MAX_GMAIL_AI_THREADS : 5;
  const allowAi = !deadline || Date.now() < deadline - 90000;

  try {
    const threads = GmailApp.search(GMAIL_SEARCH_QUERY, 0, 10);
    const { aiEntries, fallbackEntries } = collectGmailEntries(threads, existingLinks, allowAi ? aiMax : 0);
    if (aiEntries.length > 0) vacantes.push(...runGmailAiBatch(aiEntries, existingLinks, dateMap));
    fallbackEntries.forEach(e => vacantes.push(...fallbackMsgJobs(e, existingLinks, dateMap)));
    Logger.log(`Gmail (${threads.length} hilos): ${aiEntries.length} correos en lote IA paralelo, ${vacantes.length} vacantes.`);
  } catch (e) {
    Logger.log("Aviso al consultar Gmail: " + e.message);
  }
  return vacantes;
}

/**
 * Extrae una ventana de texto limpio eliminando atributos HTML ruidosos dentro de la tarjeta del enlace.
 */
function extractEmailSnippet(htmlBody, match) {
  const winStart = Math.max(0, match.index - 220);
  const winEnd = Math.min(htmlBody.length, match.index + match[0].length + 1400);
  const stripAttrs = s => s.replace(/\s(?:style|class|id|width|height|align|valign|bgcolor|border|cellpadding|cellspacing|data-[a-z0-9-]+)=["'][^"']*["']/gi, "");
  const cleanHead = stripAttrs(htmlBody.substring(winStart, match.index)).slice(-120);
  const cleanTail = stripAttrs(htmlBody.substring(match.index + match[0].length, winEnd));
  const stopIdx = cleanTail.search(/<\/li>|<a\s+/i);
  const boundedTail = stopIdx >= 0 ? cleanTail.substring(0, stopIdx) : cleanTail.substring(0, 850);
  return `${cleanHead} ${match[2]} ${boundedTail}`.replace(/<[^>]*>?/gm, " ").replace(/\s+/g, " ").trim();
}

/**
 * Extrae y valida una coincidencia individual de enlace HTML descartando botones UI y tarjetas vacías.
 */
function buildHtmlJobMatch(match, htmlBody, subject, fecha, existingLinks, dateMap) {
  const rawUrl = match[1].trim();
  const url = normalizeTrackingUrl(rawUrl);
  const texto = match[2].replace(/<[^>]*>?/gm, "").replace(/\s+/g, " ").trim();
  const textoNorm = normalizeText(texto);

  if (EMAIL_IGNORE_URLS.some(w => url.toLowerCase().includes(w)) || EMAIL_UI_NOISE.some(r => textoNorm === r)) return null;
  if (texto.length <= 5 || existingLinks.has(rawUrl) || existingLinks.has(url)) return null;

  const snippet = extractEmailSnippet(htmlBody, match);
  const cardText = `${texto} ${snippet}`;
  if (isExcludedRole(texto, cardText)) return null;
  const isRemote = isExplicitlyRemote(cardText);
  if (!isRemoteBoardUrl(url) && !isRemote) return null;
  if (snippet.length < 30 && !isRemoteBoardUrl(url)) return null;

  const ww = isWorldwideText(cardText);
  dateMap.set(url, fecha);
  return {
    title: texto, link: url, fechaPublicacion: fecha, modalidad: isRemote ? "Remoto" : "",
    location: ww ? "Global" : "", worldwideConfirmed: ww,
    description: snippet.substring(0, 500), idioma: detectLanguage(texto, url, snippet), source: "Correo / Gmail"
  };
}

/**
 * Extrae enlaces de empleo estructurados dentro del cuerpo HTML de un correo.
 */
function extractHtmlJobLinks(htmlBody, subject, sender, fecha, existingLinks, dateMap) {
  if (!htmlBody) return [];
  const linkRegex = /<a\b[^>]*?\bhref=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  const vacantes = [];
  let match;

  while ((match = linkRegex.exec(htmlBody)) !== null) {
    const job = buildHtmlJobMatch(match, htmlBody, subject, fecha, existingLinks, dateMap);
    if (job) vacantes.push(job);
  }
  return vacantes;
}

/**
 * Extrae una oferta directa desde texto plano cuando contiene detalles sustanciales de vacante.
 */
function extractPlainTextJob(plainBody, subject, sender, fecha, existingLinks, dateMap) {
  const cleanText = String(plainBody || "").replace(/\s+/g, " ").trim();
  if (cleanText.length < 80 || isExcludedRole(subject, cleanText) || isPresentialJob(subject, cleanText)) return [];
  const isRemote = isExplicitlyRemote(`${subject} ${cleanText}`);
  if (!isRemote) return [];

  const urlMatch = plainBody.match(/(https?:\/\/[^\s"'<>]+)/i);
  const rawUrl = urlMatch ? urlMatch[0] : "";
  const emailMatch = sender.match(/<([^>]+)>/) || [null, sender];
  const link = rawUrl ? normalizeTrackingUrl(rawUrl) : `mailto:${emailMatch[1] || sender}?subject=Postulación: ${encodeURIComponent(subject)}`;
  if ((rawUrl && existingLinks.has(rawUrl)) || existingLinks.has(link)) return [];

  const ww = isWorldwideText(`${subject} ${cleanText}`);
  dateMap.set(link, fecha);
  return [{
    title: subject, link, fechaPublicacion: fecha, modalidad: "Remoto", location: ww ? "Global" : "",
    worldwideConfirmed: ww, description: `Contacto: ${sender}. ${cleanText.substring(0, 600)}`,
    idioma: detectLanguage(subject, link, cleanText), source: "Correo / Gmail"
  }];
}
