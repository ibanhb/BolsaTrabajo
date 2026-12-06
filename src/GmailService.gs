// ========================================================
// MÓDULO: EXTRACCIÓN INTELIGENTE DESDE GMAIL (GmailService.gs)
// ========================================================

/**
 * Consulta la bandeja de Gmail (máx. 10 hilos) prefiltrando por palabras clave antes de usar IA.
 */
function fetchGmailJobs(existingLinks, dateMap) {
  if (!ACTIVAR_GMAIL) return [];
  const vacantes = [];

  try {
    const threads = GmailApp.search(GMAIL_SEARCH_QUERY, 0, 10);
    let aiCalls = 0;
    threads.forEach(thread => {
      const res = parseGmailThread(thread, existingLinks, dateMap, aiCalls < 3);
      if (res.usedAi) aiCalls++;
      if (res.jobs.length > 0) vacantes.push(...res.jobs);
    });
  } catch (e) {
    Logger.log("Aviso al consultar Gmail: " + e.message);
  }

  Logger.log(`Total de vacantes extraídas desde Gmail: ${vacantes.length}`);
  return vacantes;
}

/**
 * Convierte el cuerpo HTML de un correo en texto estructurado con enlaces limpios.
 */
function cleanEmailHtmlToText(htmlBody, existingLinks) {
  if (!htmlBody) return "";
  const ignorar = ["unsubscribe", "privacy", "privacidad", "baja", "terms", "facebook", "twitter", "instagram", "linkedin.com/company", "preferences", "settings"];
  const sinCss = htmlBody.replace(/<(?:style|script|head)[\s\S]*?<\/(?:style|script|head)>/gi, " ");
  const conLinks = sinCss.replace(/<a\s+(?:[^>]*?\s+)?href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (m, url, inner) => {
    const cleanUrl = url.trim();
    const uMin = cleanUrl.toLowerCase();
    const label = inner.replace(/<[^>]*>?/gm, " ").replace(/\s+/g, " ").trim();
    if (!label || existingLinks.has(cleanUrl) || ignorar.some(w => uMin.includes(w) || label.toLowerCase().includes(w))) return " ";
    return ` ${label} [URL: ${cleanUrl}] `;
  });
  return conLinks.replace(/<[^>]*>?/gm, " ").replace(/\s+/g, " ").trim().substring(0, 7000);
}

/**
 * Convierte el JSON extraído por la IA desde un correo en vacantes candidatas válidas.
 */
function mapEmailAiJobs(items, fecha, existingLinks, dateMap) {
  if (!Array.isArray(items)) return [];
  const result = [];
  items.forEach(item => {
    const link = String(item.enlace || "").trim();
    const title = String(item.titulo || "").trim();
    const desc = String(item.descripcion || "").trim();
    const loc = String(item.ubicacion || "").trim();
    if (!title || !/^https?:\/\//i.test(link) || existingLinks.has(link)) return;
    if (isExcludedRole(title, desc, loc, link) || item.es_remoto_confirmado === false) return;
    if (!isConfirmedRemote(title, desc, loc, link)) return;
    dateMap.set(link, fecha);
    result.push({
      title, company: String(item.empresa || "").trim(), link, fechaPublicacion: fecha,
      modalidad: "Remoto", location: loc, worldwideConfirmed: isWorldwideText(`${title} ${desc} ${loc}`),
      description: desc.substring(0, 1200), idioma: detectLanguage(title, link, desc), source: "Correo / Gmail"
    });
  });
  return result;
}

/**
 * Usa Gemini para leer el correo completo, ignorar botones/ruido y extraer solo vacantes remotas reales.
 */
function extractEmailJobsWithAi(subject, sender, fecha, structuredText, existingLinks, dateMap) {
  const apiKey = typeof getGeminiApiKey === "function" ? getGeminiApiKey() : "";
  if (!apiKey || !structuredText || !structuredText.includes("[URL:")) return null;
  const prompt = [
    "Extrae ÚNICAMENTE vacantes 100% REMOTAS reales del correo; conserva en ubicacion el lugar exacto que indique el correo (o '' si no dice) SIN inventar 'Global'.",
    "Se prefiere Español, pero admite otros idiomas si es remoto; ignora botones UI y descarta empleos presenciales, híbridos o limitados a una ciudad/país local sin teletrabajo mundial.",
    `Asunto: ${subject} | Remitente: ${sender}\nContenido:\n${structuredText}`
  ].join("\n\n");
  const schema = {
    type: "ARRAY",
    items: {
      type: "OBJECT",
      properties: {
        titulo: { type: "STRING" }, empresa: { type: "STRING" }, ubicacion: { type: "STRING" },
        descripcion: { type: "STRING" }, enlace: { type: "STRING" }, es_remoto_confirmado: { type: "BOOLEAN" }
      },
      required: ["titulo", "empresa", "ubicacion", "descripcion", "enlace", "es_remoto_confirmado"]
    }
  };
  const raw = callGeminiApi(prompt, null, apiKey, schema);
  if (!raw) return null;
  try {
    const json = JSON.parse(raw);
    const parsed = JSON.parse(json.candidates[0].content.parts[0].text);
    return mapEmailAiJobs(parsed, fecha, existingLinks, dateMap);
  } catch (e) { return null; }
}

/**
 * Procesa el mensaje más reciente de un hilo de correo de Gmail con límite de llamadas IA.
 */
function parseGmailThread(thread, existingLinks, dateMap, allowAi) {
  const messages = thread.getMessages();
  if (!messages || messages.length === 0) return { jobs: [], usedAi: false };
  const msg = messages[messages.length - 1];
  const fecha = normalizeDate(msg.getDate());
  if (!isRecentDate(fecha, DIAS_MAXIMOS_FEEDS)) return { jobs: [], usedAi: false };

  const subject = msg.getSubject() || "Oferta de empleo";
  const sender = msg.getFrom() || "";
  const htmlBody = msg.getBody() || "";
  const plainBody = msg.getPlainBody() || "";
  const structuredText = cleanEmailHtmlToText(htmlBody, existingLinks).substring(0, 3500);

  if (allowAi && matchesKeywords(subject, structuredText, "")) {
    const aiJobs = extractEmailJobsWithAi(subject, sender, fecha, structuredText, existingLinks, dateMap);
    if (aiJobs !== null) return { jobs: aiJobs, usedAi: true };
  }

  const htmlJobs = extractHtmlJobLinks(htmlBody, subject, sender, fecha, existingLinks, dateMap);
  const jobs = htmlJobs.length > 0 ? htmlJobs : extractPlainTextJob(plainBody, subject, sender, fecha, existingLinks, dateMap);
  return { jobs, usedAi: false };
}

/**
 * Extrae una ventana de texto limpio aislada dentro de la fila/tarjeta HTML del enlace.
 */
function extractEmailSnippet(htmlBody, match) {
  const afterStart = match.index + match[0].length;
  const tail = htmlBody.substring(afterStart, Math.min(htmlBody.length, afterStart + 450));
  const stopIdx = tail.search(/<\/li>|<a\s+/i);
  const boundedTail = stopIdx >= 0 ? tail.substring(0, stopIdx) : tail;
  const head = htmlBody.substring(Math.max(0, match.index - 120), match.index);
  return `${head} ${match[2]} ${boundedTail}`.replace(/<[^>]*>?/gm, " ").replace(/\s+/g, " ").trim();
}

/**
 * Extrae y valida una coincidencia individual de enlace HTML (respaldo determinista sin botones UI).
 */
function buildHtmlJobMatch(match, htmlBody, subject, fecha, existingLinks, dateMap) {
  const ignorarUrl = ["unsubscribe", "privacy", "privacidad", "baja", "terms", "facebook", "twitter", "linkedin.com/company", "help"];
  const ruidoUi = ["ver mas", "ver empleo", "ver empleos", "postularme", "postularse", "aplicar", "apply now", "view job", "learn more", "ver vacante", "ver empresa", "click here"];
  const url = match[1].trim();
  const texto = match[2].replace(/<[^>]*>?/gm, "").replace(/\s+/g, " ").trim();
  const textoNorm = normalizeText(texto);

  if (ignorarUrl.some(w => url.toLowerCase().includes(w)) || ruidoUi.some(r => textoNorm === r)) return null;
  if (texto.length <= 5 || existingLinks.has(url)) return null;

  const snippet = extractEmailSnippet(htmlBody, match);
  const cardText = `${texto} ${snippet}`;
  if (isExcludedRole(texto, cardText)) return null;
  const isRemote = isExplicitlyRemote(cardText);
  if (!isRemoteBoardUrl(url) && !isRemote) return null;

  const ww = isWorldwideText(cardText);
  dateMap.set(url, fecha);
  return {
    title: texto, link: url, fechaPublicacion: fecha, modalidad: "Remoto",
    location: ww ? 'Global' : '', worldwideConfirmed: ww,
    description: snippet.length > 25 ? `Detalle: ${snippet.substring(0, 450)}` : `Oferta vía correo: ${texto}`,
    idioma: detectLanguage(texto, url, snippet), source: "Correo / Gmail"
  };
}

/**
 * Extrae enlaces de empleo estructurados dentro del cuerpo HTML de un correo.
 */
function extractHtmlJobLinks(htmlBody, subject, sender, fecha, existingLinks, dateMap) {
  if (!htmlBody) return [];
  const linkRegex = /<a\s+(?:[^>]*?\s+)?href=["'](https?:\/\/[^"']+)["'][^>]*>(.*?)<\/a>/gi;
  const vacantes = [];
  let match;

  while ((match = linkRegex.exec(htmlBody)) !== null) {
    const job = buildHtmlJobMatch(match, htmlBody, subject, fecha, existingLinks, dateMap);
    if (job) vacantes.push(job);
  }
  return vacantes;
}

/**
 * Extrae una oferta directa desde texto plano cuando no contiene estructura HTML compleja.
 */
function extractPlainTextJob(plainBody, subject, sender, fecha, existingLinks, dateMap) {
  if (isExcludedRole(subject, plainBody) || isPresentialJob(subject, plainBody)) return [];
  if (!isExplicitlyRemote(`${subject} ${plainBody}`)) return [];

  const urlMatch = plainBody.match(/(https?:\/\/[^\s"'<>]+)/i);
  let link = urlMatch ? urlMatch[0] : "";

  if (!link) {
    const emailMatch = sender.match(/<([^>]+)>/) || [null, sender];
    const email = emailMatch[1] || sender;
    link = `mailto:${email}?subject=Postulación: ${encodeURIComponent(subject)}`;
  }

  if (existingLinks.has(link)) return [];
  const ww = isWorldwideText(`${subject} ${plainBody}`);
  dateMap.set(link, fecha);

  return [{
    title: subject, link: link, fechaPublicacion: fecha, modalidad: "Remoto", location: ww ? 'Global' : '',
    worldwideConfirmed: ww,
    description: `Contacto: ${sender}. ${plainBody.substring(0, 600).replace(/\s+/g, ' ')}`,
    idioma: detectLanguage(subject, link, plainBody), source: "Correo / Gmail"
  }];
}
