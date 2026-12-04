// ========================================================
// MÓDULO: CURACIÓN Y FILTRADO PROFUNDO CON IA (GeminiService.gs)
// ========================================================

/**
 * Construye el objeto de petición HTTP para UrlFetchApp hacia la API de Gemini.
 */
function buildGeminiFetchReq(systemPrompt, jobsChunk, apiKey, responseSchema) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key=${apiKey}`;
  const textPrompt = jobsChunk ? `${systemPrompt}\n\nOfertas:\n${JSON.stringify(jobsChunk)}` : systemPrompt;
  const genConfig = { temperature: 0.1, responseMimeType: "application/json" };
  if (responseSchema) genConfig.responseSchema = responseSchema;

  return {
    url, method: "post", contentType: "application/json", muteHttpExceptions: true,
    payload: JSON.stringify({ contents: [{ role: "user", parts: [{ text: textPrompt }] }], generationConfig: genConfig })
  };
}

/**
 * Filtra y enriquece las vacantes candidatas en lotes paralelos para análisis profundo rápido.
 */
function curateJobsWithGemini(candidateJobs) {
  const apiKey = getGeminiApiKey();
  if (!apiKey || !candidateJobs || candidateJobs.length === 0) return [];

  const batchSize = typeof GEMINI_BATCH_SIZE !== 'undefined' ? GEMINI_BATCH_SIZE : 15;
  const cap = typeof MAX_ENRICH_CANDIDATES !== 'undefined' ? MAX_ENRICH_CANDIDATES : 30;
  const pool = candidateJobs.slice(0, cap);
  const prompt = buildSystemPrompt();
  const schema = getGeminiResponseSchema();
  const reqs = [];

  for (let i = 0; i < pool.length; i += batchSize) {
    reqs.push(buildGeminiFetchReq(prompt, pool.slice(i, i + batchSize), apiKey, schema));
  }

  const responses = executeConcurrentRequests(reqs, false);
  const aprobadas = [];
  responses.forEach(res => {
    if (res && res.getResponseCode() === 200) aprobadas.push(...parseGeminiResponse(res.getContentText()));
  });

  Logger.log(`Gemini aprobó ${aprobadas.length} de ${pool.length} vacantes (${reqs.length} lotes en paralelo).`);
  return aprobadas;
}

/**
 * Retorna la definición de nichos y esquemas descartados para el prompt de IA.
 */
function getPromptNiches() {
  return [
    "1. NICHOS PERMITIDOS:",
    "- Tecnología, Desarrollo e IA (Software Engineer, Frontend, Backend, Fullstack, IA, Data).",
    "- Infraestructura, Cloud y DevOps (DevOps, SRE, Cloud, AWS, Azure, GCP, SysAdmin, Soporte TI).",
    "- Ventas, Prospección y Comercial (SDR, BDR, Closers de ventas, Ejecutivos comerciales).",
    "- Asistencia Remota y Administración (asistente virtual, data entry, agenda, back office).",
    "- Soporte Técnico y Atención al Cliente (customer support, help desk, call center, customer success).",
    "- Edición de Video, Diseño y Multimedia (video editor, reels, diseño gráfico, ui/ux, multimedia).",
    "- Marketing Digital y Redes Sociales (community manager, ads, copywriting, seo, e-commerce).",
    "- Educación y Capacitación (tutores, profesores virtuales, diseñadores instruccionales).",
    "- Finanzas y Contabilidad (auxiliares contables, facturación, cobranza, bookkeeper).",
    "- Traducción y Transcripción (traductores, transcriptores, intérpretes bilingües).",
    "DESCARTA: Esquemas piramidales, multinivel, apuestas, oficios físicos o empleos sin remuneración."
  ].join("\n");
}

/**
 * Retorna las reglas estrictas de modalidad 100% remota, regionalización y síntesis de requisitos.
 */
function getPromptRules() {
  return [
    "2. FILTRO ESTRICTO 100% REMOTO: Esta bolsa publica ÚNICAMENTE empleos 100% REMOTOS. DESCARTA cualquier puesto presencial, en oficina, sucursal/tienda, trabajo de campo, HÍBRIDO o donde la ubicación sea solo física sin teletrabajo explícito.",
    "3. CONFIRMACIÓN OBLIGATORIA: Si no hay certeza clara de que es 100% remoto, omite la vacante de tu respuesta o marca es_remoto_confirmado: false y nivel_confianza: 'baja'. Todas las vacantes aprobadas deben llevar modalidad: 'Remoto'.",
    "4. REGIONALIZACIÓN E IDIOMA: Admitir puestos para México/LATAM o Global que acepten LATAM en Español o Inglés (descartar US-only, Europa o idiomas distintos).",
    "5. REQUISITOS ÚTILES: Sintetiza en español herramientas/stack, experiencia requerida, nivel de idioma y sueldo (si aparece), sin inventar datos."
  ].join("\n");
}

/**
 * Genera el System Prompt de reclutamiento especializado en México y LATAM bilingüe.
 */
function buildSystemPrompt() {
  const intro = "Eres un analista senior de empleo experto en curaduría de teletrabajo para México y América Latina (LATAM).";
  return `${intro}\n\n${getPromptNiches()}\n\n${getPromptRules()}`;
}

/**
 * Define el responseSchema estricto OpenAPI para evitar desviaciones o inversión de columnas.
 */
function getGeminiResponseSchema() {
  return {
    type: "ARRAY",
    items: {
      type: "OBJECT",
      properties: {
        fecha: { type: "STRING" }, titulo: { type: "STRING" }, empresa: { type: "STRING" },
        modalidad: { type: "STRING", enum: ["Remoto"] }, ubicacion: { type: "STRING" },
        requisitos: { type: "STRING" }, enlace: { type: "STRING" },
        idioma: { type: "STRING", enum: ["Español", "Inglés"] }, categoria: { type: "STRING" },
        es_remoto_confirmado: { type: "BOOLEAN" }, nivel_confianza: { type: "STRING", enum: ["alta", "media", "baja"] }
      },
      required: ["fecha", "titulo", "empresa", "modalidad", "ubicacion", "requisitos", "enlace", "idioma", "categoria", "es_remoto_confirmado", "nivel_confianza"]
    }
  };
}

/**
 * Realiza la llamada HTTP a la API de Google Gemini con responseSchema opcional.
 */
function callGeminiApi(systemPrompt, jobsChunk, apiKey, responseSchema) {
  const req = buildGeminiFetchReq(systemPrompt, jobsChunk, apiKey, responseSchema);
  try {
    return UrlFetchApp.fetch(req.url, req).getContentText();
  } catch (e) {
    Logger.log("Error de conexión con la API de Gemini: " + e.message);
    return null;
  }
}

/**
 * Parsea el JSON de Gemini y filtra únicamente vacantes remotas con confianza alta o media.
 */
function parseGeminiResponse(rawResponse) {
  if (!rawResponse) return [];
  try {
    const json = JSON.parse(rawResponse);
    if (!json.candidates || !json.candidates[0] || !json.candidates[0].content) return [];
    const list = JSON.parse(json.candidates[0].content.parts[0].text);
    if (!Array.isArray(list)) return [];
    return list.filter(item =>
      item && item.es_remoto_confirmado === true && item.nivel_confianza !== 'baja' &&
      item.modalidad === 'Remoto' && !isExcludedRole(item.titulo, `${item.requisitos || ''} ${item.ubicacion || ''}`)
    );
  } catch (e) {
    Logger.log("Error al deserializar la respuesta JSON de Gemini: " + e.message);
    return [];
  }
}
