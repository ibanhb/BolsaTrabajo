// ========================================================
// MÓDULO: CURACIÓN Y FILTRADO PROFUNDO CON IA (GeminiService.gs)
// ========================================================

/**
 * Construye el objeto de petición HTTP para UrlFetchApp hacia la API de Gemini.
 */
function buildGeminiFetchReq(systemPrompt, jobsChunk, apiKey, responseSchema, modelName) {
  const model = modelName || (typeof getGeminiModelChain === 'function' ? getGeminiModelChain()[0] : 'gemini-4-hydrogen');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const textPrompt = jobsChunk ? `${systemPrompt}\n\nOfertas:\n${JSON.stringify(jobsChunk)}` : systemPrompt;
  const genConfig = { temperature: 0.1, responseMimeType: "application/json" };
  if (responseSchema) genConfig.responseSchema = responseSchema;

  return {
    url, method: "post", contentType: "application/json", muteHttpExceptions: true,
    payload: JSON.stringify({ contents: [{ role: "user", parts: [{ text: textPrompt }] }], generationConfig: genConfig })
  };
}

/**
 * Ejecuta lotes en paralelo con fallback automático de modelos ante errores 429, 503 o 404.
 */
function fetchGeminiBatchesWithFallback(prompt, chunks, apiKey, schema) {
  const models = typeof getGeminiModelChain === 'function' ? getGeminiModelChain() : ['gemini-4-hydrogen'];
  const aprobadas = [];
  let pending = chunks.map((_, i) => i);

  for (let m = 0; m < models.length && pending.length > 0; m++) {
    const model = models[m];
    const reqs = pending.map(idx => buildGeminiFetchReq(prompt, chunks[idx], apiKey, schema, model));
    const responses = executeConcurrentRequests(reqs, false);
    const nextPending = [];

    responses.forEach((res, i) => {
      if (res && res.getResponseCode() === 200) {
        aprobadas.push(...parseGeminiResponse(res.getContentText()));
      } else {
        const code = res ? res.getResponseCode() : 'red';
        Logger.log(`Fallback Gemini (${model} -> HTTP ${code}) en lote ${pending[i] + 1}`);
        nextPending.push(pending[i]);
      }
    });
    pending = nextPending;
  }
  return aprobadas;
}

/**
 * Filtra y enriquece las vacantes candidatas en lotes paralelos con fallback multi-modelo.
 */
function curateJobsWithGemini(candidateJobs) {
  const apiKey = getGeminiApiKey();
  if (!apiKey || !candidateJobs || candidateJobs.length === 0) return [];

  const batchSize = typeof GEMINI_BATCH_SIZE !== 'undefined' ? GEMINI_BATCH_SIZE : 25;
  const cap = typeof MAX_ENRICH_CANDIDATES !== 'undefined' ? MAX_ENRICH_CANDIDATES : 75;
  const pool = candidateJobs.slice(0, cap);
  const chunks = [];

  for (let i = 0; i < pool.length; i += batchSize) chunks.push(pool.slice(i, i + batchSize));
  const aprobadas = fetchGeminiBatchesWithFallback(buildSystemPrompt(), chunks, apiKey, getGeminiResponseSchema());
  Logger.log(`Gemini aprobó ${aprobadas.length} de ${pool.length} vacantes (${chunks.length} lotes máx. por modelo).`);
  return aprobadas;
}

const PROMPT_NICHES_LIST = [
  "- Tecnología, Desarrollo e IA / Technology, Development, and AI (Software Engineer, Frontend, Backend, Fullstack, IA/AI, Data).",
  "- Infraestructura, Cloud y DevOps / Infrastructure, Cloud, and DevOps (DevOps, SRE, Cloud, AWS, Azure, GCP, SysAdmin, Soporte TI / IT Support).",
  "- Ventas, Prospección y Comercial / Sales, Prospecting, and Commercial (SDR, BDR, Sales Closers, Account Executives).",
  "- Asistencia Remota y Administración / Remote Assistance and Administration (Virtual Assistant, Data Entry, Scheduling, Back Office).",
  "- Soporte Técnico y Atención al Cliente / Technical Support and Customer Service (Customer Support, Help Desk, Call Center, Customer Success).",
  "- Edición de Video, Diseño y Multimedia / Video Editing, Design, and Multimedia (Video Editor, Reels, Graphic Design, UI/UX, Multimedia).",
  "- Marketing Digital y Redes Sociales / Digital Marketing and Social Media (Community Manager, Ads, Copywriting, SEO, E-commerce).",
  "- Educación y Capacitación / Education and Training (Tutors, Virtual Teachers, Instructional Designers).",
  "- Finanzas y Contabilidad / Finance and Accounting (Accounting Assistants, Billing, Collections, Bookkeeper).",
  "- Traducción y Transcripción / Translation and Transcription (Translators, Transcribers, Bilingual Interpreters).",
  "- Gestión de Proyectos, Producto y Operaciones / Project, Product, and Operations Management (Project Manager, Scrum Master, Product Owner, Operations Manager, RevOps).",
  "- Recursos Humanos y Reclutamiento IT / Human Resources and IT Recruiting (Talent Acquisition, Bilingual Recruiter, People Operations, HRBP).",
  "- Salud, Telemedicina y Bienestar / Healthcare, Telemedicine, and Wellness (Medical Billing, Health Coaches, Psychologists, Patient Coordinators).",
  "- Legal, Cumplimiento y Propiedad Intelectual / Legal, Compliance, and Intellectual Property (Remote Paralegals, Contract Managers, Compliance, Data Privacy).",
  "- Entrenamiento de IA y Calidad de Datos / AI Training and Data Quality (AI Trainers, Data Annotators, RLHF Evaluators, QA Testers).",
  "- Logística, Cadena de Suministro y Compras / Logistics, Supply Chain, and Procurement (Supply Chain Analyst, Dispatchers, Procurement, Freight Brokers).",
  "- Ciberseguridad y Auditoría / Cybersecurity and Auditing (SOC Analyst, Pentester, Information Security, IT Auditing).",
  "- Bienes Raíces y Seguros / Real Estate and Insurance (Real Estate Virtual Assistant, Transaction Coordinator, Claims Adjusters)."
];

/**
 * Retorna la definición de nichos y esquemas descartados para el prompt de IA.
 */
function getPromptNiches() {
  return [
    "1. NICHOS PERMITIDOS:",
    ...PROMPT_NICHES_LIST,
    "DESCARTA: Esquemas piramidales, multinivel, apuestas, oficios físicos o empleos sin remuneración."
  ].join("\n");
}

/**
 * Retorna las reglas estrictas de modalidad 100% remota, regionalización y síntesis de requisitos.
 */
function getPromptRules() {
  return [
    "2. ACCESO 100% REMOTO GLOBAL (SIN RESTRICCIÓN DE PAÍS): Admite ÚNICAMENTE vacantes 100% remotas accesibles desde CUALQUIER PARTE DEL MUNDO (Worldwide, Global, Anywhere, o cuando worldwideConfirmed sea true sin restricción en el texto).",
    "3. CERO REGIONALIZACIONES POR PAÍS: Si la oferta proviene de un correo o portal general sin confirmación explícita de trabajo mundial ('Worldwide', 'Anywhere', 'Todo el mundo', 'Global') o está limitada a un país/ciudad/región (US-only, UK, Brasil, Filipinas, México, LATAM exclusivo, Europa/EMEA), DESCÁRTALA. Para las aprobadas usa modalidad: 'Remoto', ubicacion: 'Global' e incluye en requisitos el indicio remoto real.",
    "4. IDIOMA FLEXIBLE (PREFERENCIA ESPAÑOL): Se prefiere Español, pero se admiten Inglés u otros idiomas si cumplen acceso remoto mundial. Sintetiza los requisitos en español indicando el idioma requerido si no es español.",
    "5. REQUISITOS ÚTILES: Resume herramientas/stack, experiencia requerida y sueldo (si aparece), sin inventar datos."
  ].join("\n");
}

/**
 * Genera el System Prompt de reclutamiento remoto global sin barreras geográficas.
 */
function buildSystemPrompt() {
  const intro = "Eres un analista senior experto en curaduría de vacantes 100% remotas accesibles desde cualquier parte del mundo.";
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
        idioma: { type: "STRING", enum: ["Español", "Inglés", "Otro"] }, categoria: { type: "STRING" },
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
  const models = typeof getGeminiModelChain === 'function' ? getGeminiModelChain() : ['gemini-4-hydrogen'];
  for (let i = 0; i < models.length; i++) {
    const req = buildGeminiFetchReq(systemPrompt, jobsChunk, apiKey, responseSchema, models[i]);
    try {
      const res = UrlFetchApp.fetch(req.url, req);
      if (res && res.getResponseCode() === 200) return res.getContentText();
      Logger.log(`Fallback callGeminiApi (${models[i]} -> HTTP ${res ? res.getResponseCode() : 'sin respuesta'})`);
    } catch (e) {
      Logger.log(`Error con ${models[i]}: ${e.message}`);
    }
  }
  return null;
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
      item.modalidad === 'Remoto' && !isExcludedRole(item.titulo, item.requisitos, item.ubicacion, item.enlace)
    );
  } catch (e) {
    Logger.log("Error al deserializar la respuesta JSON de Gemini: " + e.message);
    return [];
  }
}
