// ========================================================
// MÓDULO: CURACIÓN Y FILTRADO PROFUNDO CON IA (GeminiService.gs)
// ========================================================

const UNAVAILABLE_GEMINI_MODELS = new Set();

/**
 * Reinicia el estado de modelos descartados para iniciar una nueva corrida limpia.
 */
function resetGeminiModelState() {
  UNAVAILABLE_GEMINI_MODELS.clear();
}

/**
 * Retorna los modelos Gemini activos omitiendo los que ya devolvieron 429 o 404 en esta corrida.
 */
function getActiveGeminiModels() {
  const chain = typeof getGeminiModelChain === 'function' ? getGeminiModelChain() : ['gemini-3.1-flash-lite'];
  const active = chain.filter(m => !UNAVAILABLE_GEMINI_MODELS.has(m));
  return active.length > 0 ? active : chain;
}

/**
 * Construye el objeto de petición HTTP para UrlFetchApp hacia la API de Gemini.
 */
function buildGeminiFetchReq(systemPrompt, jobsChunk, apiKey, responseSchema, modelName) {
  const model = modelName || getActiveGeminiModels()[0];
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
 * Ejecuta lotes en paralelo contra Gemini con fallback y bloqueo por ejecución de modelos 429/404.
 */
function fetchGeminiRawBatches(buildReqFn, count) {
  const models = getActiveGeminiModels();
  const rawResults = new Array(count).fill(null);
  let pending = Array.from({ length: count }, (_, i) => i);

  for (let m = 0; m < models.length && pending.length > 0; m++) {
    const model = models[m];
    const reqs = pending.map(idx => buildReqFn(model, idx));
    const responses = executeConcurrentRequests(reqs, false);
    const nextPending = [];

    responses.forEach((res, i) => {
      if (res && res.getResponseCode() === 200) {
        rawResults[pending[i]] = res.getContentText();
      } else {
        const code = res ? res.getResponseCode() : 'red';
        if (code === 429 || code === 404) UNAVAILABLE_GEMINI_MODELS.add(model);
        Logger.log(`Fallback Gemini (${model} -> HTTP ${code}) en lote ${pending[i] + 1}`);
        nextPending.push(pending[i]);
      }
    });
    pending = nextPending;
  }
  return rawResults;
}

/**
 * Ejecuta lotes de curación en paralelo con fallback automático de modelos.
 */
function fetchGeminiBatchesWithFallback(prompt, chunks, apiKey, schema) {
  const raws = fetchGeminiRawBatches((model, idx) => buildGeminiFetchReq(prompt, chunks[idx], apiKey, schema, model), chunks.length);
  const aprobadas = [];
  let hadSuccessResponse = false;
  raws.forEach(raw => {
    if (raw) {
      hadSuccessResponse = true;
      aprobadas.push(...parseGeminiResponse(raw));
    }
  });
  return { aprobadas, hadSuccessResponse };
}

/**
 * Filtra y enriquece las vacantes candidatas devolviendo aprobadas y estado de respuesta IA.
 */
function curateJobsWithStatus(candidateJobs) {
  const apiKey = getGeminiApiKey();
  if (!apiKey || !candidateJobs || candidateJobs.length === 0) return { aprobadas: [], hadSuccessResponse: false };
  const batchSize = typeof GEMINI_BATCH_SIZE !== 'undefined' ? GEMINI_BATCH_SIZE : 25;
  const cap = typeof MAX_ENRICH_CANDIDATES !== 'undefined' ? MAX_ENRICH_CANDIDATES : 75;
  const pool = candidateJobs.slice(0, cap);
  const chunks = [];
  for (let i = 0; i < pool.length; i += batchSize) chunks.push(pool.slice(i, i + batchSize));
  const res = fetchGeminiBatchesWithFallback(buildSystemPrompt(), chunks, apiKey, getGeminiResponseSchema());
  Logger.log(`Gemini aprobó ${res.aprobadas.length} de ${pool.length} vacantes (${chunks.length} lotes máx. por modelo).`);
  return res;
}

/**
 * Filtra y enriquece las vacantes candidatas en lotes paralelos con fallback multi-modelo.
 */
function curateJobsWithGemini(candidateJobs) {
  return curateJobsWithStatus(candidateJobs).aprobadas;
}

const PROMPT_NICHES_LIST = [
  "- Tecnología, Desarrollo e IA / Technology, Development, and AI (Software Engineer, Developer, Tech Lead, Líder Técnico, Full-Stack, Salesforce, QA Automatizador, Data Engineer, Business Analytics, IA/AI).",
  "- Infraestructura, Cloud y DevOps / Infrastructure, Cloud, and DevOps (DevOps, SRE, Cloud Technical Lead, Arquitecto de Integraciones, AWS, Azure, GCP, SysAdmin, Analista TI, IT Service Manager).",
  "- Ventas, Prospección y Comercial / Sales, Prospecting, and Commercial (SDR, BDR, Sales Closers, Account Executive).",
  "- Asistencia Remota y Administración / Remote Assistance and Administration (Virtual Assistant, Data Entry, Scheduling, Back Office).",
  "- Soporte Técnico y Atención al Cliente / Technical Support and Customer Service (Customer Support, Help Desk, Call Center, Customer Success, Billing Success, Onboarding & Implementation, Monitoreo y Experiencia, Agente Servicio).",
  "- Edición de Video, Diseño y Multimedia / Video Editing, Design, and Multimedia (Video Editor, Reels, Graphic Design, Diseñador de Producto UX/UI, Multimedia).",
  "- Marketing Digital y Redes Sociales / Digital Marketing and Social Media (Community Manager, Growth Marketing, Marketing Manager, Junior Marketing, Ads, Copywriting, SEO, E-commerce).",
  "- Educación y Capacitación / Education and Training (Tutors, Virtual Teachers, Instructional Designers).",
  "- Finanzas y Contabilidad / Finance and Accounting (Accounting Assistants, Billing, Collections, Bookkeeper).",
  "- Traducción y Transcripción / Translation and Transcription (Translators, Transcribers, Bilingual Interpreters).",
  "- Gestión de Proyectos, Producto y Operaciones / Project, Product, and Operations Management (Project Manager, Scrum Master, Product Owner, Operations Manager, RevOps).",
  "- Recursos Humanos y Reclutamiento IT / Human Resources and IT Recruiting (Talent Acquisition, Bilingual Recruiter, People Operations, HRBP).",
  "- Salud, Telemedicina y Bienestar / Healthcare, Telemedicine, and Wellness (Medical Billing, Health Coaches, Psychologists, Patient Coordinators).",
  "- Legal, Cumplimiento y Propiedad Intelectual / Legal, Compliance, and Intellectual Property (Remote Paralegals, Contract Managers, Compliance, Data Privacy).",
  "- Entrenamiento de IA y Calidad de Datos / AI Training and Data Quality (AI Trainers, Data Annotators, RLHF Evaluators, QA Testers).",
  "- Logística, Cadena de Suministro y Compras / Logistics, Supply Chain, and Procurement (Supply Chain Analyst, Logistics & Transportation, Dispatchers, Procurement, Freight Brokers).",
  "- Ciberseguridad y Auditoría / Cybersecurity and Auditing (SOC Analyst, Pentester, Security Consulting Architect, Information Security, IT Auditing).",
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
    "2. ACCESO 100% REMOTO (GLOBAL O HISPANOAMÉRICA / LATAM): Admite ÚNICAMENTE vacantes 100% remotas accesibles a nivel mundial (Worldwide, Global, Anywhere) O abiertas para hispanohablantes / LATAM (Latinoamérica, México, Colombia, Argentina, Chile, Perú, España, etc.).",
    "3. CERO REGIONALIZACIONES AJENAS Y CERO PRESENCIALIDAD: Descarta empleos presenciales, híbridos o limitados a países cerrados fuera de ese alcance (US-only, UK, Brasil, Filipinas, Canadá, Australia, Europa/EMEA exclusivo, India, Alemania). Para las aprobadas usa modalidad: 'Remoto', conserva la ubicación real ('Global', 'LATAM', 'México', etc.) e incluye en requisitos el indicio remoto real.",
    "4. IDIOMA ESPAÑOL E INGLÉS: Admite vacantes en Español e Inglés (descarta portugués, francés, alemán o tagalo). Asigna correctamente idioma ('Español' o 'Inglés') y sintetiza los requisitos en español indicando si requiere inglés.",
    "5. REQUISITOS ÚTILES Y CALIDAD: Resume herramientas/stack, experiencia requerida y sueldo (si aparece), sin inventar datos. Si una oferta solo trae título o texto genérico sin tareas ni requisitos verificables, DESCÁRTALA."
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
  const models = getActiveGeminiModels();
  for (let i = 0; i < models.length; i++) {
    const req = buildGeminiFetchReq(systemPrompt, jobsChunk, apiKey, responseSchema, models[i]);
    try {
      const res = UrlFetchApp.fetch(req.url, req);
      const code = res ? res.getResponseCode() : 'sin respuesta';
      if (code === 200) return res.getContentText();
      if (code === 429 || code === 404) UNAVAILABLE_GEMINI_MODELS.add(models[i]);
      Logger.log(`Fallback callGeminiApi (${models[i]} -> HTTP ${code})`);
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

/**
 * Resuelve la curación IA de un lote enriquecido o aplica heurística si la API falla.
 */
function resolveEltCuratedBatch(enriched, updates) {
  if (!enriched || enriched.length === 0) return [];
  const res = typeof curateJobsWithStatus === 'function' ? curateJobsWithStatus(enriched) : { aprobadas: [], hadSuccessResponse: false };
  if (res.hadSuccessResponse) {
    const approvedLinks = new Set(res.aprobadas.map(j => String(j.enlace || '').trim()));
    enriched.forEach(j => {
      if (approvedLinks.has(j.link)) updates.set(j._rawIdx, ['PUBLICADA', 'Aprobada y etiquetada por IA']);
      else updates.set(j._rawIdx, ['DESCARTADA', 'Descartada por curaduría IA']);
    });
    return res.aprobadas;
  }
  const fallback = [];
  enriched.forEach(j => {
    const item = j.modalidad === 'Remoto' ? buildFallbackCuratedJob(j) : null;
    if (item) {
      fallback.push(item);
      updates.set(j._rawIdx, ['PUBLICADA', 'Publicada con etiquetado heurístico']);
    }
  });
  return fallback;
}
