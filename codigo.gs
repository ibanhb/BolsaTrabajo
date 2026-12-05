// ========================================================
// SISTEMA AUTOMATIZADO DE CURADURÍA Y BOLSA DE EMPLEO
// ARCHIVO MAESTRO DE PRODUCCIÓN (codigo.gs)
// Versión: 2.7.3 - Senior Engineering Architecture
// Generado automáticamente a partir de los módulos en src/
// ========================================================

// ========================================================
// MÓDULO: CONFIGURACIÓN GENERAL DEL SISTEMA (Config.gs)
// ========================================================

const VERSION_SISTEMA = "2.7.3";
const DIAS_MAXIMOS_FEEDS = 7; // Ingesta de feeds y Gmail: analiza solo vacantes de los últimos 7 días
const DIAS_MAXIMOS_PORTAL = 15; // Portal Web: muestra ofertas de hasta 15 días y luego se ocultan
const DIAS_MAXIMOS = DIAS_MAXIMOS_PORTAL; // Compatibilidad retroactiva
const MAX_ENRICH_CANDIDATES = 75; // Máximo de vacantes candidatas priorizadas para curaduría
const MAX_DEEP_FETCH = 12; // Tope de URLs a inspeccionar vía Deep Fetch HTML
const GEMINI_BATCH_SIZE = 15; // Lote por petición paralela a Gemini
const FILTRAR_SOLO_ESPANOL = false; // Permite vacantes en español y en inglés elegibles para LATAM

// Feeds RSS / Atom para vacantes remotas
const RSS_FEEDS = [
  "https://jobicy.com/jobs/feed",
  "https://weworkremotely.com/remote-jobs.rss",
  "https://weworkremotely.com/categories/remote-programming-jobs.rss",
  "https://weworkremotely.com/categories/remote-devops-sysadmin-jobs.rss",
  "https://weworkremotely.com/categories/remote-design-jobs.rss",
  "https://weworkremotely.com/categories/remote-product-jobs.rss",
  "https://weworkremotely.com/categories/remote-management-and-finance-jobs.rss",
  "https://weworkremotely.com/categories/remote-customer-support-jobs.rss",
  "https://weworkremotely.com/categories/remote-sales-and-marketing-jobs.rss",
  "https://findjobit.com/rss-feed",
  "https://jobs.wordpress.net/feed/",
  "https://www.freelancer.com/rss.xml",
  "https://bolsadetrabajo.com/rss",
  "https://nodesk.co/remote-jobs/index.xml"
];

// Endpoints estructurados (JSON APIs)
const JSON_FEEDS = [
  { name: "Remotive", url: "https://remotive.com/api/remote-jobs?limit=100" },
  { name: "RemoteOK", url: "https://remoteok.com/api" },
  { name: "GetOnBoard", url: "https://www.getonbrd.com/api/v0/categories/operations-admin/jobs" },
  { name: "GetOnBoard", url: "https://www.getonbrd.com/api/v0/categories/digital-marketing/jobs" },
  { name: "GetOnBoard", url: "https://www.getonbrd.com/api/v0/categories/sales-bd/jobs" },
  { name: "GetOnBoard", url: "https://www.getonbrd.com/api/v0/categories/design-ux/jobs" },
  { name: "GetOnBoard", url: "https://www.getonbrd.com/api/v0/categories/customer-support/jobs" },
  { name: "GetOnBoard", url: "https://www.getonbrd.com/api/v0/categories/content-creation/jobs" },
  { name: "Arbeitnow", url: "https://www.arbeitnow.com/api/job-board-api" }
];

// Integración con Gmail
const ACTIVAR_GMAIL = true;
const GMAIL_LABEL_NAME = "ofertas de empleo";
const GMAIL_SEARCH_QUERY = `(label:"${GMAIL_LABEL_NAME}" OR label:ofertas-de-empleo) newer_than:${DIAS_MAXIMOS_FEEDS}d`;

// Palabras clave de los 18 nichos permitidos (sincronizado con GeminiService.gs)
const PALABRAS_CLAVE = [
  "asistente virtual", "virtual assistant", "data entry", "captura de datos", "gestion de agenda",
  "back office", "executive assistant", "auxiliar administrativo", "atencion a clientes",
  "customer support", "customer service", "soporte tecnico", "help desk", "call center",
  "moderacion", "content moderator", "customer success", "video editor", "edicion de video",
  "diseno grafico", "graphic designer", "ui/ux", "creador de contenido", "community manager",
  "social media", "marketing digital", "copywriting", "copywriter", "seo", "e-commerce",
  "shopify", "ejecutivo de ventas", "ventas", "sales", "sdr", "bdr", "closer de ventas",
  "tutor", "profesor virtual", "online tutor", "auxiliar contable", "contabilidad",
  "bookkeeper", "facturacion", "cobranza", "traductor", "translator", "interprete", "bilingue",
  "software", "developer", "desarrollador", "programador", "engineer", "ingeniero",
  "frontend", "backend", "fullstack", "full stack", "react", "node", "python", "javascript",
  "devops", "cloud", "aws", "azure", "gcp", "kubernetes", "docker", "sre", "sysadmin",
  "machine learning", "ia ", " ai", "data science", "data analyst", "ciberseguridad", "qa",
  "project manager", "scrum master", "product owner", "product manager", "operations manager", "revops",
  "talent acquisition", "reclutador", "recruiter", "recruiting", "people operations", "hrbp", "recursos humanos", "human resources",
  "medical billing", "health coach", "telemedicina", "telemedicine", "healthcare", "patient coordinator", "psicologo",
  "paralegal", "contract manager", "compliance", "data privacy", "propiedad intelectual", "legal counsel",
  "ai trainer", "ai training", "data annotator", "rlhf", "qa tester", "data quality",
  "supply chain", "dispatcher", "procurement", "freight broker", "logistica", "compras",
  "soc analyst", "pentester", "information security", "cybersecurity", "auditoria", "auditor",
  "real estate", "transaction coordinator", "claims adjuster", "bienes raices", "seguros", "insurance"
];

// Exclusión de fraudes, empleos no remunerados y oficios físicos no teletrabajables
const ROLES_EXCLUIDOS = [
  "sin sueldo", "no remunerado", "unpaid", "multinivel", "esquema piramidal", "onlyfans",
  "auxiliar de cafe", "barista", "mesero", "cocinero", "repartidor", "chofer",
  "almacenista", "bodeguero", "intendencia", "limpieza", "guardia de seguridad"
];

/**
 * Obtiene la API Key de Gemini desde Script Properties con validación defensiva.
 * @return {string} Clave de API activa
 */
function getGeminiApiKey() {
  try {
    const key = PropertiesService.getScriptProperties().getProperty("GEMINI_API_KEY");
    if (!key) throw new Error("Falta la propiedad 'GEMINI_API_KEY' en Configuración.");
    return key.trim();
  } catch (error) {
    Logger.log("Error crítico al obtener GEMINI_API_KEY: " + error.message);
    return "";
  }
}

/**
 * Resuelve la pestaña destino de Google Sheets leyendo Propiedades del Script.
 * @return {GoogleAppsScript.Spreadsheet.Sheet|null} Hoja destino o null
 */
function getTargetSheet() {
  try {
    const props = PropertiesService.getScriptProperties();
    const id = String(props.getProperty("SPREADSHEET_ID") || "").trim();
    const name = String(props.getProperty("SHEET_NAME") || "").trim();
    const ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) throw new Error("Falta la propiedad 'SPREADSHEET_ID' en Configuración.");
    const sheet = name ? ss.getSheetByName(name) : ss.getSheets()[0];
    if (!sheet) throw new Error(`No se encontró la hoja destino ('${name || "primera pestaña"}').`);
    return sheet;
  } catch (error) {
    Logger.log("Error crítico al abrir Google Sheets: " + error.message);
    return null;
  }
}


// ========================================================
// MÓDULO: SANITIZACIÓN Y NORMALIZACIÓN (TextSanitizer.gs)
// ========================================================

/**
 * Normaliza una cadena removiendo acentos y caracteres diacríticos.
 * @param {string} text - Texto a normalizar.
 * @return {string} Texto limpio en minúsculas y sin acentos.
 */
function normalizeText(text) {
  if (!text) return "";
  return String(text)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Detecta si el texto está redactado en portugués o exige portugués como idioma principal.
 * @param {string} rawText - Texto original sin normalizar (conserva ã, õ, ç).
 * @param {string} paddedNorm - Texto normalizado con espacios delimitadores.
 * @return {boolean} True si contiene marcadores inequívocos de portugués.
 */
function hasPortugueseMarkers(rawText, paddedNorm) {
  if (/[ãõ]|ç[aãõo]/i.test(rawText)) return true;
  const ptMarkers = [
    " vaga ", " vagas ", " desenvolvedor ", " desenvolvedora ", " atendimento ", " estagio ",
    " estagiario ", " estagiaria ", " voce ", " nao ", " tambem ", " sao paulo ", " rio de janeiro ",
    " belo horizonte ", " porto alegre ", " florianopolis ", " trabalhar com ", " atuar como ",
    " experiencia com ", " conhecimento em ", " candidatar ", " inscreva ", " procuramos um ",
    " procuramos uma ", " buscamos um ", " buscamos uma ", " para uma ", " em uma ", " regime pj ",
    " contratacao pj ", " inicio imediato ", " segunda a sexta ", " fluent in portuguese",
    " native portuguese", " portuguese speaker", " lingua portuguesa",
    " infraestrutura ", " executivo ", " executiva ", " de contas ", " pleno ", " plena ",
    " vendas ", " suporte ", " projetos ", " de dados ", " engenheiro ", " engenheira ",
    " engenharia ", " desenvolvimento ", " servicos ", " home office sp ", " home office rj "
  ];
  return ptMarkers.some(m => paddedNorm.includes(m));
}

/**
 * Detecta si el texto está redactado en filipino / tagalog o exige dicho idioma.
 * @param {string} paddedNorm - Texto normalizado con espacios delimitadores.
 * @return {boolean} True si contiene marcadores de filipino / tagalog.
 */
function hasFilipinoMarkers(paddedNorm) {
  const tlMarkers = [
    " trabaho ", " naghahanap ", " kailangan ", " marunong ", " magaling ", " empleyado ",
    " sahod ", " suweldo ", " pilipinas ", " tagalog ", " taglish ", " kabayan ", " sa bahay ",
    " mag apply ", " mag-apply ", " para sa ", " mabilis na ", " karaniwang ", " bilang ",
    " aming ", " iyong ", " ikaw ", " namin ", " lahat ", " lamang ", " meron ", " salamat ",
    " fluent in tagalog", " tagalog speaker", " native tagalog", " filipino only", " filipinos only"
  ];
  return tlMarkers.some(m => paddedNorm.includes(m));
}

/**
 * Detecta si el texto está redactado en un idioma no objetivo (portugués, filipino, neerlandés, alemán, francés).
 * @param {string} title - Título del puesto.
 * @param {string} text - Descripción o requisitos del puesto.
 * @return {boolean} True si contiene marcadores de idiomas extranjeros no admitidos.
 */
function isForeignLanguage(title, text) {
  const raw = `${title || ''} ${text || ''}`;
  const full = " " + normalizeText(raw) + " ";
  if (hasPortugueseMarkers(raw, full) || hasFilipinoMarkers(full)) return true;
  const foreignMarkers = [
    " voor ", " gezocht ", " vacature ", " medewerker ", " beheerder ", " ontwikkelaar ",
    " stagiair ", " ervaring ", " solliciteer ", " functie ", " voltijds ", " deeltijds ",
    " fur ", " fuer ", " gesucht ", " stellenangebot ", " entwickler ", " mitarbeiter ",
    " berater ", " werkstudent ", " vollzeit ", " teilzeit ", " standort ",
    " pour ", " recrute ", " recherche ", " developpeur ", " developpeuse ", " stagiaire ",
    " teletravail ", " cdi ", " cdd "
  ];
  return foreignMarkers.some(m => full.includes(m));
}

/**
 * Evalúa si una oferta coincide con las palabras clave de los nichos permitidos.
 * @param {string} title - Título de la vacante.
 * @param {string} description - Descripción o resumen.
 * @param {string} location - Ubicación indicada.
 * @return {boolean} True si coincide con alguna palabra clave.
 */
function matchesKeywords(title, description, location) {
  const fullText = normalizeText(`${title} ${description} ${location}`);
  return PALABRAS_CLAVE.some(kw => {
    const kwNorm = normalizeText(kw);
    if (!kwNorm) return false;
    if (kwNorm.length <= 4) {
      const regex = new RegExp(`(^|[^a-z0-9])${kwNorm}([^a-z0-9]|$)`, 'i');
      return regex.test(fullText);
    }
    return fullText.includes(kwNorm);
  });
}

/**
 * Verifica si alguno de los términos aparece como palabra completa en un texto normalizado.
 * @param {string} normText - Texto previamente normalizado.
 * @param {string[]} terms - Lista de términos a buscar.
 * @return {boolean} True si existe coincidencia de palabra completa.
 */
function hasWordMatch(normText, terms) {
  if (!normText) return false;
  return terms.some(term => {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`, 'i').test(normText);
  });
}

/**
 * Detecta si una vacante exige presencia física en oficina, sucursal o modalidad híbrida.
 * @param {string} title - Título del puesto.
 * @param {string} text - Descripción o requisitos del puesto.
 * @return {boolean} True si contiene marcadores explícitos de trabajo presencial/híbrido.
 */
function isPresentialJob(title, text) {
  const full = normalizeText(`${title} ${text || ''}`);
  const markers = [
    "presencial", "presenciales", "100% presencial", "esquema presencial", "modalidad presencial",
    "en sitio", "on-site", "onsite", "on site", "en oficina", "in-office", "in office",
    "office-based", "office based", "in-person", "in person", "trabajo de campo",
    "en sucursal", "en tienda", "en planta", "cedis", "oficinas en", "acudir a instalaciones",
    "disponibilidad para trasladarse", "radicar en", "residencia en",
    "hibrido", "hibrida", "hybrid", "no remoto", "not remote", "non-remote", "no es remoto"
  ];
  return hasWordMatch(full, markers);
}

/**
 * Valida si un texto confirma explícitamente trabajo a distancia (acepta signos/paréntesis).
 * @param {string} text - Texto a evaluar.
 * @return {boolean} True si contiene términos de teletrabajo confirmados.
 */
function isExplicitlyRemote(text) {
  const norm = normalizeText(text);
  const markers = [
    "remoto", "remota", "remotos", "remotas", "remote", "remotely",
    "home office", "teletrabajo", "a distancia", "en linea", "desde casa",
    "trabajo desde casa", "work from home", "wfh", "telecommute",
    "work from anywhere", "100% virtual", "trabajo virtual", "modalidad virtual"
  ];
  return hasWordMatch(norm, markers);
}

/**
 * Elimina frases sintéticas autogeneradas por versiones anteriores para evaluar indicios reales.
 * @param {string} text - Texto de descripción o ubicación.
 * @return {string} Texto libre de plantillas heredadas.
 */
function stripSyntheticRemoteText(text) {
  return String(text || '')
    .replace(/oportunidad remota (?:para|en)[^.]*\./gi, '')
    .replace(/vacante remota en[^.]*\./gi, '')
    .replace(/latam\s*\/\s*remoto/gi, '')
    .replace(/general\s*\/\s*remoto/gi, '')
    .trim();
}

/**
 * Reemplaza textos sintéticos "Oportunidad remota" cuando una vacante no tiene indicios reales.
 * @param {string} reqs - Descripción o requisitos de la oferta.
 * @param {boolean} isRemote - True si existen indicios reales de modalidad remota.
 * @return {string} Descripción saneada.
 */
function cleanSyntheticReqs(reqs, isRemote) {
  const txt = String(reqs || '');
  if (isRemote) return txt;
  return txt.replace(/Oportunidad remota/gi, 'Oportunidad laboral').replace(/Vacante remota/gi, 'Vacante laboral');
}

/**
 * Evalúa si la vacante tiene indicios explícitos de ser remota en título, descripción o ubicación real.
 * @param {string} title - Título de la vacante.
 * @param {string} description - Descripción o requisitos.
 * @param {string} location - Ubicación original (ignora valores genéricos heredados).
 * @return {boolean} True si existen indicios reales de modalidad remota.
 */
function hasRemoteIndications(title, description, location) {
  const cleanDesc = stripSyntheticRemoteText(description);
  const cleanLoc = stripSyntheticRemoteText(location);
  return isExplicitlyRemote(`${title || ''} ${cleanDesc} ${cleanLoc}`);
}

/**
 * Valida estrictamente que la oferta sea 100% remota (plataforma remota o indicio real sin presencialidad).
 * @param {string} title - Título de la vacante.
 * @param {string} description - Descripción o requisitos.
 * @param {string} location - Ubicación declarada.
 * @param {string} link - URL de la oferta.
 * @return {boolean} True únicamente si la modalidad 100% remota está confirmada.
 */
function isConfirmedRemote(title, description, location, link) {
  if (isPresentialJob(title, `${description || ''} ${location || ''}`)) return false;
  return hasRemoteIndications(title, description, location) || isRemoteBoardUrl(link);
}

/**
 * Identifica si la URL pertenece a una plataforma dedicada exclusivamente a empleo remoto.
 * @param {string} link - URL de la oferta.
 * @return {boolean} True si el dominio publica vacantes remotas dedicadas.
 */
function isRemoteBoardUrl(link) {
  if (!link) return false;
  const l = link.toLowerCase();
  const remoteBoards = [
    "jobicy.com", "remoteok.com", "weworkremotely.com", "nodesk.co",
    "himalayas.app", "remotive.com", "freelancer.com", "lemon.io"
  ];
  return remoteBoards.some(d => l.includes(d));
}

/**
 * Determina si una fuente o enlace pertenece a plataformas dedicadas 100% a empleo remoto.
 * @param {string} sourceName - Nombre de la fuente (ej. 'Remotive', 'RSS').
 * @param {string} link - URL de la oferta.
 * @return {boolean} True si es una fuente dedicada de teletrabajo.
 */
function isTrustedRemoteSource(sourceName, link) {
  const src = String(sourceName || '').toLowerCase();
  if (src === 'remotive' || src === 'remoteok') return true;
  return isRemoteBoardUrl(link);
}

/**
 * Detecta si un texto o campo de ubicación confirma explícitamente alcance mundial (Worldwide/Anywhere).
 * @param {string} text - Ubicación o metadato a evaluar.
 * @return {boolean} True si indica explícitamente trabajo desde cualquier lugar del mundo.
 */
function isWorldwideText(text) {
  const norm = normalizeText(text || '');
  return ["global", "worldwide", "anywhere", "work from anywhere", "todo el mundo", "cualquier parte del mundo", "sin restriccion"].some(w => norm.includes(w));
}

/**
 * Evalúa si la ubicación restringe la oferta a un país, ciudad o región cerrada (solo admite Global / Worldwide / Anywhere).
 * @param {string} location - Ubicación declarada en la oferta.
 * @return {boolean} True si exige residir en un país o región específica.
 */
function isRestrictedLocation(location) {
  const loc = normalizeText(stripSyntheticRemoteText(location || ''));
  if (!loc) return false;
  const isWorldwide = isWorldwideText(loc);
  const restrictedAreas = [
    "uk", "gb", "united kingdom", "reino unido", "great britain", "england", "scotland", "wales", "london", "londres",
    "usa", "united states", "estados unidos", "eeuu", "us only", "north america", "latam", "latin america", "latinoamerica",
    "brazil", "brasil", "sao paulo", "rio de janeiro", "philippines", "filipinas", "philippine", "manila", "cebu", "davao", "makati",
    "europe", "europa", "emea", "apac", "canada", "australia", "new zealand", "germany", "alemania", "berlin",
    "france", "francia", "paris", "portugal", "lisboa", "netherlands", "amsterdam", "ireland", "dublin",
    "italy", "italia", "poland", "polonia", "switzerland", "india", "singapore", "spain", "espana", "madrid", "barcelona",
    "mexico", "cdmx", "guadalajara", "monterrey", "colombia", "bogota", "chile", "santiago", "argentina", "buenos aires", "peru", "lima"
  ];
  if (hasWordMatch(loc, restrictedAreas) && (!isWorldwide || /\bonly\b|\bsolo\b|\bexclusiv/.test(loc))) return true;
  const shortCodes = /\b(?:us|gb|ph|br|sp|rj|mx|co|cl|ar|es|de|fr|nl|ca|au)\b/i;
  return !isWorldwide && loc.length <= 25 && shortCodes.test(loc);
}

/**
 * Detecta restricciones de país/región en título, descripción o ubicación para garantizar acceso mundial.
 * @param {string} title - Título de la vacante.
 * @param {string} description - Descripción o requisitos.
 * @param {string} location - Ubicación declarada.
 * @return {boolean} True si la oferta limita la contratación a un país o región cerrada.
 */
function isRestrictedRegion(title, description, location) {
  if (isRestrictedLocation(location)) return true;
  const t = normalizeText(title || '');
  const titleCountries = ["brasil", "brazil", "sao paulo", "rio de janeiro", "philippines", "filipinas", "manila", "cebu", "davao", "makati", "united kingdom", "reino unido", "england", "london", "united states", "estados unidos", "germany", "alemania", "australia", "portugal", "colombia", "argentina", "chile", "mexico", "canada"];
  if (hasWordMatch(t, titleCountries)) return true;
  if (/\bhome\s*office\s*(?:sp|rj|mg|brasil|brazil|br|ph|mx|cdmx)\b/i.test(t) || /(?:\(|\[|\/|-|\|)\s*(?:uk|gb|us|usa|ph|br|sp|rj|au|ca|de|eu|emea|apac|mx|co|cl|ar)\s*(?:\)|\]|$|\s+(?:only|remoto|remote))/i.test(t)) return true;

  const full = normalizeText(`${title || ''} ${description || ''} ${location || ''}`);
  const hardRestrictions = [
    "united states only", "us only", "usa only", "only in the us", "us residents only", "us citizens only", "authorized to work in the united states",
    "uk only", "only in the uk", "based in the uk", "residing in the uk", "right to work in the uk", "uk residents only", "united kingdom only",
    "brazil only", "only in brazil", "based in brazil", "residir no brasil", "somente brasil", "exclusivo para brasil", "apenas brasil", "solo brasil", "regime clt", "contratacao clt", "home office sp", "home office rj",
    "philippines only", "only in the philippines", "based in the philippines", "residents of the philippines", "ph only", "ph-based", "filipino only", "filipinos only",
    "must reside in the us", "must reside in the uk", "must reside in canada", "must reside in europe", "must reside in brazil", "must reside in the philippines",
    "must be based in the us", "must be based in the uk", "must be based in europe", "europe only", "eu only", "emea only", "apac only", "canada only", "australia only", "latam only"
  ];
  return hasWordMatch(full, hardRestrictions);
}

/**
 * Filtra esquemas fraudulentos, empleos no remunerados, presenciales o con restricción geográfica por país/región.
 * @param {string} title - Título de la vacante.
 * @param {string} text - Descripción o requisitos opcionales.
 * @param {string} location - Ubicación declarada opcional.
 * @param {string} link - URL opcional de la oferta.
 * @return {boolean} True si el puesto debe ser excluido.
 */
function isExcludedRole(title, text, location, link) {
  if (!title) return false;
  const combined = `${text || ""} ${location || ""}`;
  if (isPresentialJob(title, combined)) return true;
  if (isRestrictedRegion(title, text || "", location || "")) return true;
  if (/himalayas\.app/i.test(link || "") && !/\b(?:worldwide|anywhere|work from anywhere|todo el mundo|cualquier parte del mundo)\b/i.test(`${title} ${text || ""}`)) return true;
  const normTitle = normalizeText(title);
  return ROLES_EXCLUIDOS.some(role => normTitle.includes(role));
}

/**
 * Identifica si la URL proviene de una plataforma de empleo 100% en inglés.
 * @param {string} link - URL de postulación.
 * @return {boolean} True si el dominio es conocido por publicar en inglés.
 */
function isEnglishDomain(link) {
  if (!link) return false;
  const l = link.toLowerCase();
  const enDomains = [
    "jobicy.com", "remoteok.com", "weworkremotely.com", "nodesk.co",
    "himalayas.app", "remotive.com", "arbeitnow.com", "jobs.wordpress.net",
    "freelancer.com", "lemon.io"
  ];
  return enDomains.some(d => l.includes(d));
}

/**
 * Detecta marcadores gramaticales o nombres de puesto inequívocamente en español.
 * @param {string} title - Título del puesto.
 * @return {boolean} True si contiene marcadores unívocos en español.
 */
function hasSpanishTitleMarkers(title) {
  if (!title) return false;
  const t = " " + normalizeText(title) + " ";
  const markers = [
    "desarrollador", "desarrolladora", "ingeniero", "ingeniera", "asistente", "ejecutivo", "ejecutiva",
    "analista", "coordinador", "coordinadora", "agente", "servicio al cliente", "atencion al cliente",
    "ventas", "facturacion", "cobranza", "contable", "disenador", "disenadora", "profesor", "profesora",
    "traductor", "traductora", "redactor", "redactora", "creador", "creadora", "pasante", "practicante",
    "practicas", "becario", "especialista", "experto", "gerente", "lider", " de ", " con ", " del ",
    " para ", " por ", "bilingue", "en espanol", "en linea", "en remoto"
  ];
  return markers.some(m => t.includes(m));
}

/**
 * Detecta términos clave y títulos de puesto típicamente anglosajones.
 * @param {string} title - Título del puesto.
 * @return {boolean} True si contiene marcadores unívocos en inglés.
 */
function hasEnglishTitleMarkers(title) {
  if (!title) return false;
  const t = " " + normalizeText(title) + " ";
  const markers = [
    "engineer", "developer", "designer", "manager", "lead", "director", "specialist",
    "analyst", "coordinator", "writer", "editor", "copywriter", "assistant", "associate",
    "officer", "contractor", "architect", "recruiter", "consultant", "representative",
    "senior", "junior", "staff", "principal", "head of", "vp of", "intern", "buyer",
    "expert", "support", "sales", "growth", "product", "marketing", "tutor", "management"
  ];
  return markers.some(m => t.includes(m));
}

/**
 * Clasifica de forma determinista y multi-capa el idioma ('Español', 'Inglés' u 'Otro').
 * @param {string} title - Título de la vacante.
 * @param {string} link - URL de postulación.
 * @param {string} rawDesc - Descripción cruda original previa a traducción.
 * @return {string} "Español", "Inglés" u "Otro".
 */
function detectLanguage(title, link, rawDesc) {
  if (isForeignLanguage(title, rawDesc)) return "Otro";
  const normTitle = normalizeText(title);
  const isEnDomain = isEnglishDomain(link);
  const hasEsMarkers = hasSpanishTitleMarkers(title);
  const hasEnMarkers = hasEnglishTitleMarkers(title);

  if (isEnDomain && !hasEsMarkers) return "Inglés";
  if (hasEsMarkers && !normTitle.includes("english tutor")) return "Español";
  if (hasEnMarkers && !hasEsMarkers) return "Inglés";

  const t = " " + normalizeText(rawDesc || title) + " ";
  const markersEs = [" de ", " la ", " el ", " en ", " y ", " los ", " las ", " del ", " por ", " para ", " con ", " una ", " un "];
  const markersEn = [" the ", " and ", " to ", " of ", " in ", " for ", " with ", " is ", " you ", " will ", " our ", " are ", " team "];

  let scoreEs = 0;
  let scoreEn = 0;
  markersEs.forEach(w => { if (t.includes(w)) scoreEs++; });
  markersEn.forEach(w => { if (t.includes(w)) scoreEn++; });

  if (scoreEn > scoreEs) return "Inglés";
  if (scoreEs > scoreEn) return "Español";
  return isEnDomain ? "Inglés" : "Español";
}

const CATEGORY_RULES = [
  { name: "Asistencia Virtual", terms: ["data entry", "asistent", "agenda", "back office"] },
  { name: "Entrenamiento de IA y Calidad de Datos", terms: ["ai trainer", "data annotator", "rlhf", "qa tester", "data quality"] },
  { name: "DevOps y Cloud", terms: ["devops", "sre", "reliability", "cloud", "kubernetes", "azure", "aws", "weblogic", "architect", "sysadmin"] },
  { name: "Ciberseguridad y Soporte TI", terms: ["cibersegur", "cybersecurity", "security", "soc analyst", "pentester", "audit", "soporte ti", "it support", "redes", "help desk"] },
  { name: "Gestión de Proyectos y Operaciones", terms: ["project manager", "scrum master", "product owner", "product manager", "operations manager", "revops", "gestion de proyectos"] },
  { name: "Recursos Humanos y Reclutamiento", terms: ["talent acquisition", "reclutad", "recruiter", "recruiting", "people operations", "hrbp", "recursos humanos", "human resources"] },
  { name: "Salud y Telemedicina", terms: ["medical billing", "health coach", "telemedicin", "healthcare", "patient coordinator", "psicolog"] },
  { name: "Legal y Cumplimiento", terms: ["paralegal", "contract manager", "compliance", "data privacy", "propiedad intelectual", "legal counsel"] },
  { name: "Logística y Cadena de Suministro", terms: ["supply chain", "dispatcher", "procurement", "freight broker", "logist", "compras"] },
  { name: "Bienes Raíces y Seguros", terms: ["real estate", "transaction coordinator", "claims adjuster", "bienes raices", "seguros", "insurance"] },
  { name: "Ventas y SDR", terms: ["sdr", "bdr", "ventas", "sales", "closer", "comercial"] },
  { name: "IA y Datos", test: t => t.includes("machine learning") || (t.includes("data") && !t.includes("data entry")) || /(?:^|[^a-z0-9])(?:ia|ai)(?:[^a-z0-9]|$)/.test(t) || t.includes("artificial") || t.includes("analytics") },
  { name: "Desarrollo de Software", terms: ["develop", "software", "frontend", "backend", "programad", "full stack", "fullstack", "react", "python", "java", "node"] },
  { name: "Diseño / Multimedia", terms: ["ui/ux", "diseno", "design", "video", "multimedia"] },
  { name: "Marketing Digital", terms: ["marketing", "social media", "community", "seo", "ads", "copywriter"] },
  { name: "Atención al Cliente", terms: ["soporte", "support", "customer", "atencion"] },
  { name: "Finanzas y Contabilidad", terms: ["contab", "accountant", "factura", "cobranza", "finanz"] },
  { name: "Educación", terms: ["tutor", "profesor", "teacher", "capacitad", "educa"] },
  { name: "Traducción", terms: ["traduc", "translat", "biling", "interpre"] }
];

/**
 * Clasifica automáticamente el nicho de trabajo cubriendo todos los verticales del sistema.
 * @param {string} title - Título de la vacante.
 * @param {string} description - Requisitos o descripción del puesto.
 * @return {string} Nombre estandarizado de la categoría.
 */
function detectCategory(title, description) {
  const t = normalizeText(`${title} ${description}`);
  for (let i = 0; i < CATEGORY_RULES.length; i++) {
    const rule = CATEGORY_RULES[i];
    if (rule.test ? rule.test(t) : rule.terms.some(term => t.includes(term))) return rule.name;
  }
  return "General";
}

/**
 * Detecta si el contenido recibido es una página HTML en vez de un feed XML.
 * @param {string} xml - Cadena XML a evaluar.
 * @return {boolean} True si es una página web HTML en lugar de un feed.
 */
function isHtmlDocument(xml) {
  const head = xml.substring(0, 500).toLowerCase();
  if (head.includes("<!doctype html")) return true;
  return head.includes("<html") && !head.includes("<rss") && !head.includes("<feed");
}

/**
 * Sanea XML de feeds RSS/Atom eliminando scripts, estilos, comentarios y entidades HTML.
 * @param {string} rawXml - Cadena XML sin procesar recibida del servidor.
 * @return {string|null} XML limpio o null si es inválido o documento HTML falso.
 */
function sanitizeXml(rawXml) {
  if (!rawXml) return null;
  let xml = String(rawXml).trim().replace(/^\uFEFF/, "");
  if (!xml.startsWith("<") || isHtmlDocument(xml)) return null;

  return xml
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<script[^>]*>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, "")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)[a-zA-Z0-9]+;/g, " ")
    .replace(/<!DOCTYPE[^>]*>/gi, "");
}

/**
 * Parsea múltiples formatos de fecha (Date, Unix seg/ms, YYYY-MM-DD, DD/MM/YYYY, RFC822) a YYYY-MM-DD.
 * @param {string|number|Date} rawDate - Fecha cruda a analizar.
 * @return {string} Fecha estandarizada YYYY-MM-DD en GMT-6 o "" si es inválida o vacía.
 */
function parseYmdDate(rawDate) {
  if (!rawDate) return "";
  if (rawDate instanceof Date) return isNaN(rawDate.getTime()) ? "" : Utilities.formatDate(rawDate, "GMT-6", "yyyy-MM-dd");
  const str = String(rawDate).trim();
  if (/^\d{9,13}$/.test(str)) {
    const num = Number(str);
    const d = new Date(num < 100000000000 ? num * 1000 : num);
    return isNaN(d.getTime()) ? "" : Utilities.formatDate(d, "GMT-6", "yyyy-MM-dd");
  }
  const iso = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  const dmy = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  try {
    const d = new Date(str);
    if (!isNaN(d.getTime())) return Utilities.formatDate(d, "GMT-6", "yyyy-MM-dd");
  } catch (e) { Logger.log("Aviso al parsear fecha: " + e.message); }
  const embedded = str.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  return embedded ? `${embedded[1]}-${embedded[2].padStart(2, '0')}-${embedded[3].padStart(2, '0')}` : "";
}

/**
 * Normaliza fechas provenientes de RSS (RFC 822), ISO-8601, Unix o Date a formato YYYY-MM-DD.
 * @param {string|number|Date} rawDate - Fecha cruda leída del nodo.
 * @return {string} Fecha normalizada YYYY-MM-DD en GMT-6.
 */
function normalizeDate(rawDate) {
  return parseYmdDate(rawDate) || Utilities.formatDate(new Date(), "GMT-6", "yyyy-MM-dd");
}

/**
 * Verifica por día calendario en GMT-6 si una fecha está dentro de la ventana permitida.
 * @param {string|number|Date} rawDate - Fecha a validar.
 * @param {number} maxDays - Límite de días permitidos.
 * @return {boolean} True si la fecha está dentro de la ventana.
 */
function isRecentDate(rawDate, maxDays) {
  const ymd = parseYmdDate(rawDate);
  if (!ymd) return false;
  if (!maxDays) return true;
  const hoyYmd = Utilities.formatDate(new Date(), "GMT-6", "yyyy-MM-dd");
  const toUtc = s => { const p = s.split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2]); };
  return Math.floor((toUtc(hoyYmd) - toUtc(ymd)) / 86400000) <= maxDays;
}


// ========================================================
// MÓDULO: SERVICIO DE FEEDS Y APIS EXTERNAS (FeedsService.gs)
// ========================================================

/**
 * Descarga y extrae vacantes crudas desde todos los feeds RSS y APIs JSON en paralelo.
 */
function fetchRawJobsFromFeeds(existingLinks, dateMap) {
  const headers = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" };
  const rssReqs = RSS_FEEDS.map(url => ({ url, muteHttpExceptions: true, headers }));
  const jsonReqs = JSON_FEEDS.map(src => ({ url: src.url, muteHttpExceptions: true, headers }));

  const rssResponses = executeConcurrentRequests(rssReqs, true);
  const jsonResponses = executeConcurrentRequests(jsonReqs, true);
  const jobs = [];

  RSS_FEEDS.forEach((url, i) => {
    const list = parseRssResponse(url, rssResponses[i], existingLinks, dateMap);
    if (list.length > 0) jobs.push(...list);
  });

  JSON_FEEDS.forEach((src, i) => {
    const list = parseJsonResponse(src, jsonResponses[i], existingLinks, dateMap);
    if (list.length > 0) jobs.push(...list);
  });

  return jobs;
}

/**
 * Reintenta un lote pequeño con límite estricto de tiempo para evitar timeouts de Apps Script.
 */
function retryRequestChunk(chunk, startMs) {
  return chunk.map(req => {
    if (Date.now() - startMs > 15000) return null;
    try { return UrlFetchApp.fetch(req.url, req); } catch (err) { return null; }
  });
}

/**
 * Ejecuta peticiones concurrentes en bloques de 5 para aislar fallos sin bloquear por 60s.
 */
function executeConcurrentRequests(requests, allowRetry) {
  if (!requests || requests.length === 0) return [];
  const results = [];
  const startMs = Date.now();

  for (let i = 0; i < requests.length; i += 5) {
    const chunk = requests.slice(i, i + 5);
    try {
      results.push(...UrlFetchApp.fetchAll(chunk));
    } catch (e) {
      Logger.log(`Aviso en bloque de red: ${e.message}`);
      results.push(...(allowRetry === false ? chunk.map(() => null) : retryRequestChunk(chunk, startMs)));
    }
  }
  return results;
}

/**
 * Extrae metadatos regionales o de restricción geográfica en RSS/Atom incluyendo etiquetas con namespace XML.
 */
function extractRssRegionTags(item) {
  const vals = [];
  if (typeof item.getChildren === 'function') {
    item.getChildren().forEach(c => {
      if (/region|location|restriction|country|anywhere/i.test(c.getName() || '')) {
        const txt = String(c.getText() || '').trim();
        if (txt) vals.push(txt);
      }
    });
  }
  return Array.from(new Set(vals)).join(', ');
}

/**
 * Extrae los campos básicos de un nodo de feed RSS o Atom.
 */
function extractRssNodeData(item, isAtom, ns) {
  const region = extractRssRegionTags(item);
  if (isAtom) {
    const titleEl = ns ? item.getChild('title', ns) : item.getChild('title');
    const linkEl = ns ? item.getChild('link', ns) : item.getChild('link');
    const pubEl = ns ? (item.getChild('published', ns) || item.getChild('updated', ns)) : (item.getChild('published') || item.getChild('updated'));
    const descEl = ns ? (item.getChild('summary', ns) || item.getChild('content', ns)) : (item.getChild('summary') || item.getChild('content'));
    const href = linkEl && linkEl.getAttribute('href') ? linkEl.getAttribute('href').getValue() : (linkEl ? linkEl.getText() : '');
    return { title: titleEl ? titleEl.getText() : '', link: href, date: pubEl ? pubEl.getText() : '', desc: descEl ? descEl.getText() : '', region };
  }
  const guid = item.getChild('guid');
  const guidLink = guid && guid.getText().startsWith('http') ? guid.getText() : '';
  return {
    title: item.getChildText('title') || '',
    link: item.getChildText('link') || guidLink,
    date: item.getChildText('pubDate') || item.getChildText('date') || '',
    desc: item.getChildText('description') || '',
    region: region || item.getChildText('region') || item.getChildText('location') || ''
  };
}

/**
 * Procesa un nodo individual de RSS/Atom y genera el objeto de vacante si es válido.
 */
function processSingleRssItem(item, isAtom, ns, existingLinks, dateMap) {
  const data = extractRssNodeData(item, isAtom, ns);
  const link = (data.link || '').trim();
  const fullDesc = data.desc.replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim();
  if (!link || existingLinks.has(link) || isExcludedRole(data.title, fullDesc, data.region, link)) return null;

  const fecha = normalizeDate(data.date);
  if (!isRecentDate(fecha, DIAS_MAXIMOS_FEEDS)) return null;
  if (!isConfirmedRemote(data.title, fullDesc, data.region, link)) return null;

  const ww = isWorldwideText(`${data.region} ${data.title} ${fullDesc}`);
  dateMap.set(link, fecha);
  return {
    title: data.title, link, fechaPublicacion: fecha, modalidad: "Remoto",
    location: ww ? (data.region || 'Global / Remoto') : '',
    worldwideConfirmed: ww,
    description: fullDesc.substring(0, 1800),
    idioma: detectLanguage(data.title, link, fullDesc), source: "RSS"
  };
}

/**
 * Procesa la respuesta de un feed RSS o Atom y extrae vacantes no duplicadas.
 */
function parseRssResponse(urlFeed, response, existingLinks, dateMap) {
  if (!response || response.getResponseCode() !== 200) return [];
  const xmlLimpio = sanitizeXml(response.getContentText());
  if (!xmlLimpio) return [];

  const vacantes = [];
  try {
    const root = XmlService.parse(xmlLimpio).getRootElement();
    const ns = root.getNamespace();
    const isAtom = root.getName().toLowerCase() === 'feed';
    const items = isAtom ? (ns ? root.getChildren('entry', ns) : root.getChildren('entry')) : (root.getChild('channel') ? root.getChild('channel').getChildren('item') : []);

    items.slice(0, 100).forEach(item => {
      const job = processSingleRssItem(item, isAtom, ns, existingLinks, dateMap);
      if (job) vacantes.push(job);
    });
  } catch (e) {
    Logger.log(`Error parseando feed RSS (${urlFeed}): ${e.message}`);
  }
  return vacantes;
}

/**
 * Determina modalidad remota estricta: null si presencial o mixta sin indicio, 'Remoto' si confirmada.
 */
function resolveJsonRemoteModality(job, fuente, title, fullDesc, loc) {
  const attrs = job.attributes || {};
  if (job.remote === false || attrs.remote === false) return null;
  if (attrs.remote_modality === 'no_remote' || attrs.remote_modality === 'hybrid' || attrs.remote_modality === 'remote_local') return null;
  if (isPresentialJob(title, `${fullDesc} ${loc}`)) return null;

  const apiRemote = job.remote === true || attrs.remote === true || attrs.remote_modality === 'fully_remote';
  if (apiRemote || hasRemoteIndications(title, fullDesc, loc) || isTrustedRemoteSource(fuente.name, '')) return 'Remoto';
  return null;
}

/**
 * Mapea un elemento individual de un endpoint JSON a una vacante estandarizada.
 */
function mapSingleJsonJob(job, fuente, existingLinks, dateMap) {
  const link = String(job.url || (job.links && job.links.public_url) || '').trim();
  const title = String(job.title || job.position || (job.attributes && job.attributes.title) || '');
  const rawDesc = String(job.description || (job.attributes && job.attributes.description) || '').replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim();
  const rawLoc = String(job.candidate_required_location || job.location || '').trim();
  if (!link || existingLinks.has(link) || isExcludedRole(title, rawDesc, rawLoc, link)) return null;

  const rawDate = job.publication_date || job.date || job.created_at || job.epoch || (job.attributes && (job.attributes.published_at || job.attributes.created_at));
  const fecha = normalizeDate(rawDate);
  if (!isRecentDate(fecha, DIAS_MAXIMOS_FEEDS)) return null;

  const modalidad = resolveJsonRemoteModality(job, fuente, title, rawDesc, rawLoc);
  if (modalidad === null) return null;

  const ww = isWorldwideText(`${rawLoc} ${title} ${rawDesc}`) || (fuente.name === 'RemoteOK' && !rawLoc);
  dateMap.set(link, fecha);
  return {
    title, link, fechaPublicacion: fecha, modalidad,
    location: rawLoc || (ww ? 'Global / Remoto' : ''),
    worldwideConfirmed: ww,
    description: rawDesc.substring(0, 1800),
    idioma: detectLanguage(title, link, rawDesc), source: fuente.name
  };
}

/**
 * Mapea la respuesta JSON de proveedores estructurados (Remotive, RemoteOK, GetOnBoard, Arbeitnow).
 */
function parseJsonResponse(fuente, response, existingLinks, dateMap) {
  if (!response || response.getResponseCode() !== 200) return [];
  const vacantes = [];

  try {
    const json = JSON.parse(response.getContentText());
    const rawJobs = json.jobs || json.data || (Array.isArray(json) ? json.slice(1) : []);

    rawJobs.slice(0, 100).forEach(job => {
      const item = mapSingleJsonJob(job, fuente, existingLinks, dateMap);
      if (item) vacantes.push(item);
    });
  } catch (e) {
    Logger.log(`Error procesando API JSON (${fuente.name}): ${e.message}`);
  }
  return vacantes;
}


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
      modalidad: "Remoto", location: loc || "Global / Remoto",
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
    "Extrae ÚNICAMENTE vacantes 100% REMOTAS accesibles desde CUALQUIER PARTE DEL MUNDO (sin restricción de país ni presencialidad); pon ubicacion: 'Global / Remoto'.",
    "Se prefiere Español, pero admite cualquier idioma si es remoto global; ignora botones UI y descarta empleos locales, híbridos o limitados a un solo país.",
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

  dateMap.set(url, fecha);
  return {
    title: texto, link: url, fechaPublicacion: fecha, modalidad: "Remoto",
    location: 'Global / Remoto',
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
  dateMap.set(link, fecha);

  return [{
    title: subject, link: link, fechaPublicacion: fecha, modalidad: "Remoto", location: 'Global / Remoto',
    description: `Contacto: ${sender}. ${plainBody.substring(0, 600).replace(/\s+/g, ' ')}`,
    idioma: detectLanguage(subject, link, plainBody), source: "Correo / Gmail"
  }];
}


// ========================================================
// MÓDULO: ENRIQUECIMIENTO PROFUNDO Y JSON-LD (EnrichmentService.gs)
// ========================================================

/**
 * Busca de forma recursiva un nodo schema.org/JobPosting dentro de un bloque JSON-LD.
 * @param {Object|Array} parsed - Objeto JSON-LD deserializado.
 * @return {Object|null} Nodo JobPosting o null si no existe.
 */
function findJobPostingNode(parsed) {
  if (!parsed || typeof parsed !== 'object') return null;
  if (Array.isArray(parsed)) {
    for (let i = 0; i < parsed.length; i++) {
      const found = findJobPostingNode(parsed[i]);
      if (found) return found;
    }
    return null;
  }
  const t = parsed['@type'];
  if (t === 'JobPosting' || (Array.isArray(t) && t.includes('JobPosting'))) return parsed;
  if (parsed['@graph']) return findJobPostingNode(parsed['@graph']);
  return null;
}

/**
 * Extrae países o regiones requeridas desde applicantLocationRequirements en JSON-LD.
 */
function extractApplicantLocation(reqLoc) {
  if (!reqLoc) return '';
  if (Array.isArray(reqLoc)) return reqLoc.map(r => (typeof r === 'string' ? r : r && r.name) || '').filter(Boolean).join(', ');
  return typeof reqLoc === 'string' ? reqLoc : String(reqLoc.name || '');
}

/**
 * Extrae metadatos estructurados de un nodo schema.org/JobPosting.
 * @param {Object} node - Objeto JobPosting válido.
 * @return {Object} Campos normalizados de la vacante.
 */
function parseJobPostingNode(node) {
  const org = node.hiringOrganization;
  const company = org ? (typeof org === 'string' ? org : String(org.name || '')) : '';
  const locType = String(node.jobLocationType || '').toUpperCase();
  const isTelecommute = locType.includes('TELECOMMUTE');
  const locObj = Array.isArray(node.jobLocation) ? node.jobLocation[0] : node.jobLocation;
  const addr = locObj && locObj.address ? locObj.address : {};
  const place = [addr.addressLocality, addr.addressRegion, addr.addressCountry].filter(Boolean).join(', ');
  const applicantLoc = extractApplicantLocation(node.applicantLocationRequirements);
  const desc = String(node.description || '').replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim();
  const salary = node.baseSalary && node.baseSalary.value ? `${node.baseSalary.value.value || node.baseSalary.value} ${node.baseSalary.currency || ''}`.trim() : '';

  return {
    title: String(node.title || '').trim(),
    company: company.trim(),
    isTelecommute,
    hasPhysicalLocation: Boolean(place && !isTelecommute),
    location: applicantLoc || place,
    description: salary ? `Sueldo: ${salary}. ${desc}` : desc
  };
}

/**
 * Extrae el primer bloque JSON-LD JobPosting desde el HTML de una oferta.
 * @param {string} html - Código HTML completo de la página de vacante.
 * @return {Object|null} Datos estructurados o null si no hay JSON-LD.
 */
function extractJobPostingJsonLd(html) {
  if (!html) return null;
  const regex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;

  while ((match = regex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      const node = findJobPostingNode(parsed);
      if (node) return parseJobPostingNode(node);
    } catch (e) {
      Logger.log('Aviso JSON-LD inválido omitido: ' + e.message);
    }
  }
  return null;
}

/**
 * Extrae texto limpio legible de una página HTML cuando no contiene JSON-LD JobPosting.
 * @param {string} html - Código HTML de la vacante.
 * @return {string} Extracto textual limpio hasta 1800 caracteres.
 */
function extractCleanPageText(html, maxLen) {
  if (!html) return '';
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<(?:nav|footer)[\s\S]*?<\/(?:nav|footer)>/gi, ' ')
    .replace(/<[^>]*>?/gm, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.substring(0, maxLen || 2200);
}

/**
 * Enriquece y valida una vacante candidata con el HTML descargado de su URL destino.
 * @param {Object} job - Objeto de vacante candidata.
 * @param {string} html - HTML de la página destino (o vacío si falló descarga).
 * @return {Object|null} Vacante enriquecida o null si resulta presencial/inválida.
 */
function applyEnrichmentToJob(job, html) {
  const ld = extractJobPostingJsonLd(html);
  const fullHtmlText = html ? extractCleanPageText(html, 15000) : '';
  const pageText = ld ? ld.description : fullHtmlText.substring(0, 2200);
  const fullDesc = pageText && pageText.length > (job.description || '').length ? pageText : (job.description || '');
  const title = (ld && ld.title) ? ld.title : job.title;
  const company = (ld && ld.company) ? ld.company : (job.company || '');

  const finalLoc = (ld && ld.location) ? ld.location : job.location;
  const rawScan = `${fullDesc} ${fullHtmlText}`;
  if (isExcludedRole(title, rawScan, finalLoc, job.link)) return null;
  const remoteConfirmed = (ld && ld.isTelecommute) || hasRemoteIndications(title, fullDesc, job.location);
  if (ld && ld.hasPhysicalLocation && !remoteConfirmed) return null;
  if (!isTrustedRemoteSource(job.source, job.link) && !remoteConfirmed) return null;

  return {
    ...job,
    title,
    company,
    modalidad: 'Remoto',
    location: job.location || 'Global / Remoto',
    description: fullDesc.substring(0, 1800)
  };
}

/**
 * Determina si una vacante requiere descarga profunda evitando dominios con muros anti-bot/Cloudflare.
 * @param {Object} job - Objeto de vacante candidata.
 * @return {boolean} True si conviene inspeccionar la página destino.
 */
function needsDeepFetch(job) {
  if (!job || !job.link || !/^https?:\/\//i.test(job.link)) return false;
  const u = job.link.toLowerCase();
  const skipDomains = ['linkedin.com', 'indeed.', 'glassdoor.', 'computrabajo.', 'occ.com.mx', 'remoteok.com', 'weworkremotely.com', 'jobicy.com'];
  if (skipDomains.some(d => u.includes(d))) return false;
  return job.source === 'Correo / Gmail' || u.includes('himalayas.app') || !job.worldwideConfirmed || (job.description || '').length < 250;
}

/**
 * Descarga en paralelo las URLs de candidatas (máximo MAX_DEEP_FETCH) sin reintentos lentos.
 * @param {Array<Object>} candidateJobs - Vacantes que pasaron el prefiltro de palabras clave.
 * @return {Array<Object>} Lista depurada y enriquecida lista para análisis profundo.
 */
function enrichCandidateJobs(candidateJobs) {
  if (!candidateJobs || candidateJobs.length === 0) return [];
  const cap = typeof MAX_ENRICH_CANDIDATES !== 'undefined' ? MAX_ENRICH_CANDIDATES : 60;
  const fetchCap = typeof MAX_DEEP_FETCH !== 'undefined' ? MAX_DEEP_FETCH : 12;
  const subset = candidateJobs.slice(0, cap);
  const toFetch = subset.filter(needsDeepFetch).slice(0, fetchCap);
  const headers = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' };
  const reqs = toFetch.map(j => ({ url: j.link, muteHttpExceptions: true, followRedirects: true, headers }));
  const responses = reqs.length > 0 ? executeConcurrentRequests(reqs, false) : [];
  const htmlByUrl = new Map();

  toFetch.forEach((j, idx) => {
    const res = responses[idx];
    if (res && res.getResponseCode() === 200) htmlByUrl.set(j.link, res.getContentText());
  });

  const enriched = subset.map(j => applyEnrichmentToJob(j, htmlByUrl.get(j.link) || '')).filter(Boolean);
  Logger.log(`Enriquecimiento profundo: ${enriched.length} de ${subset.length} candidatas válidas (${toFetch.length} URLs consultadas).`);
  return enriched;
}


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
  const cap = typeof MAX_ENRICH_CANDIDATES !== 'undefined' ? MAX_ENRICH_CANDIDATES : 75;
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
    else if (res) Logger.log(`Aviso lote Gemini HTTP ${res.getResponseCode()}: ${res.getContentText().substring(0, 180)}`);
  });

  Logger.log(`Gemini aprobó ${aprobadas.length} de ${pool.length} vacantes (${reqs.length} lotes en paralelo).`);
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
    "3. CERO REGIONALIZACIONES POR PAÍS: DESCARTA si aparece 'United States only', 'US only', 'UK only', Brasil, Filipinas, Europa/EMEA, Canadá, Australia o un solo país específico. A toda aprobada ponle modalidad: 'Remoto' y ubicacion: 'Global / Remoto'.",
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
      item.modalidad === 'Remoto' && !isExcludedRole(item.titulo, item.requisitos, item.ubicacion, item.enlace)
    );
  } catch (e) {
    Logger.log("Error al deserializar la respuesta JSON de Gemini: " + e.message);
    return [];
  }
}


// ========================================================
// MÓDULO: PERSISTENCIA EN GOOGLE SHEETS (DatabaseService.gs)
// ========================================================

/**
 * Obtiene el conjunto de URLs ya registradas en la hoja para evitar duplicados.
 */
function getRegisteredLinks() {
  const links = new Set();
  try {
    const sheet = getTargetSheet();
    const lastRow = sheet ? sheet.getLastRow() : 0;
    if (lastRow > 1) {
      const data = sheet.getRange(2, 7, lastRow - 1, 1).getValues();
      data.forEach(r => { if (r[0]) links.add(String(r[0]).trim()); });
    }
  } catch (e) {
    Logger.log("Aviso al leer enlaces registrados: " + e.message);
  }
  return links;
}

/**
 * Inserta las vacantes curadas en la base de datos con validación y auto-corrección.
 */
function saveCuratedJobs(curatedJobs, dateMap) {
  if (!curatedJobs || curatedJobs.length === 0) return 0;
  const sheet = getTargetSheet();
  if (!sheet) return 0;
  const today = Utilities.formatDate(new Date(), "GMT-6", "yyyy-MM-dd");
  const rows = [];

  curatedJobs.forEach(job => {
    const sanitized = sanitizeJobRow(job, dateMap, today);
    if (sanitized) rows.push(sanitized);
  });

  if (rows.length === 0) return 0;
  const startRow = sheet.getLastRow() + 1;
  sheet.getRange(startRow, 1, rows.length, 9).setValues(rows);
  Logger.log(`Se insertaron ${rows.length} nuevas vacantes en la hoja.`);
  return rows.length;
}

/**
 * Normaliza la modalidad: exige teletrabajo confirmado o fuente remota dedicada; rechaza el resto (null).
 */
function normalizeModality(rawMod, title, reqs, loc, link) {
  const m = normalizeText(rawMod || "").trim();
  if (m.includes("presencial") || m.includes("hibrid") || m.includes("hybrid") || m.includes("sitio")) return null;
  if (isPresentialJob(title, `${reqs || ''} ${loc || ''}`)) return null;
  if (isConfirmedRemote(title, reqs, loc, link) || isExplicitlyRemote(m)) return "Remoto";
  return null;
}

/**
 * Sanea y auto-corrige los campos de una vacante antes de guardarla.
 */
function sanitizeJobRow(job, dateMap, today) {
  let link = String(job.enlace || '').trim();
  let reqs = String(job.requisitos || '').trim();
  let loc = String(job.ubicacion || 'Global / Remoto').trim();
  const title = String(job.titulo || '').trim();
  const company = String(job.empresa || '').trim();

  if (!/^https?:\/\//i.test(link) && /^https?:\/\//i.test(reqs)) {
    const tempUrl = reqs;
    reqs = loc.length > 25 ? loc : `Oportunidad laboral en ${company || 'empresa destacada'}.`;
    link = tempUrl;
  }
  if (!/^https?:\/\//i.test(link) && !/^mailto:/i.test(link)) return null;
  if (isExcludedRole(title, reqs, loc, link)) return null;
  const mod = normalizeModality(job.modalidad, title, reqs, loc, link);
  if (!mod) return null;

  if (loc.length > 30 || loc.toLowerCase().includes("vacante")) loc = "Global / Remoto";
  reqs = cleanSyntheticReqs(reqs, true);
  if (/^https?:\/\//i.test(reqs) || !reqs) reqs = `Oportunidad en ${company}. Revisa los detalles en el enlace.`;

  const date = parseYmdDate(dateMap.get(link) || job.fecha) || today;
  const lang = job.idioma || detectLanguage(title, link, "");
  const rawCat = job.categoria || detectCategory(title, reqs);
  return [date, title, company, mod, loc, reqs, link, lang, rawCat];
}

/**
 * Normaliza y depura filas históricas: conserva únicamente vacantes 100% remotas globales.
 */
function sanitizeExistingRow(row) {
  let [date, title, company, mod, loc, reqs, link, lang, cat] = row;
  title = String(title || '').trim();
  company = String(company || '').trim();
  link = String(link || '').trim();
  reqs = String(reqs || '').trim();
  loc = String(loc || 'Global / Remoto').trim();

  if (!title && !link) return null;
  const modNorm = normalizeText(mod || "");
  if (modNorm.includes("presencial") || modNorm.includes("hibrid") || isExcludedRole(title, reqs, loc, link)) return null;

  if (!/^https?:\/\//i.test(link) && /^https?:\/\//i.test(reqs)) {
    link = reqs;
    reqs = `Oportunidad para ${title} en ${company || 'empresa destacada'}. Consulta los detalles en el enlace oficial.`;
    loc = "Global / Remoto";
  }

  if (!isConfirmedRemote(title, reqs, loc, link)) return null;
  if (loc.length > 30 || loc.toLowerCase().includes("vacante") || loc.toLowerCase().includes("himalayas")) loc = "Global / Remoto";
  reqs = cleanSyntheticReqs(reqs, true);
  if (/^https?:\/\//i.test(reqs) || !reqs) reqs = `Oportunidad en ${company || 'empresa destacada'}. Revisa los requisitos en el enlace.`;

  const safeDate = parseYmdDate(date) || Utilities.formatDate(new Date(), "GMT-6", "yyyy-MM-dd");
  const rawCat = cat || detectCategory(title, reqs);
  const safeCat = rawCat === 'General / Remoto' ? 'General' : rawCat;
  return [safeDate, title, company, "Remoto", loc, reqs, link, detectLanguage(title, link, ""), safeCat];
}

/**
 * Revisa, normaliza y conserva todas las filas históricas en la hoja de cálculo.
 */
function cleanCorruptedRows() {
  const sheet = getTargetSheet();
  const lastRow = sheet ? sheet.getLastRow() : 0;
  if (lastRow <= 1) return;

  const data = sheet.getRange(2, 1, lastRow - 1, Math.max(sheet.getLastColumn(), 9)).getValues();
  const cleanRows = [];

  data.forEach(row => {
    const sanitized = sanitizeExistingRow(row);
    if (sanitized) cleanRows.push(sanitized);
  });

  sheet.getRange(2, 1, lastRow - 1, 9).clearContent();
  if (cleanRows.length > 0) sheet.getRange(2, 1, cleanRows.length, 9).setValues(cleanRows);
  Logger.log(`Consolidación terminada: ${cleanRows.length} vacantes preservadas y sincronizadas.`);
}

/**
 * Reclasifica el idioma de todas las vacantes existentes en la base de datos en lote.
 */
function reclasificarIdiomasBaseDeDatos() {
  const sheet = getTargetSheet();
  const lastRow = sheet ? sheet.getLastRow() : 0;
  if (lastRow <= 1) return { total: 0, espanol: 0, ingles: 0 };

  const data = sheet.getRange(2, 1, lastRow - 1, Math.max(sheet.getLastColumn(), 9)).getValues();
  let countEs = 0;
  let countEn = 0;

  const updatedLangs = data.map(row => {
    const title = String(row[1] || '');
    const link = String(row[6] || '');
    const lang = detectLanguage(title, link, "");
    if (lang === "Español") countEs++; else countEn++;
    return [lang];
  });

  sheet.getRange(2, 8, updatedLangs.length, 1).setValues(updatedLangs);
  Logger.log(`Reclasificación completa: ${updatedLangs.length} filas procesadas (${countEs} Español, ${countEn} Inglés).`);
  return { total: updatedLangs.length, espanol: countEs, ingles: countEn };
}

/**
 * Incrementa y retorna de forma persistente el contador de visitas.
 */
function recordPageView() {
  try {
    const props = PropertiesService.getScriptProperties();
    const current = Number(props.getProperty('TOTAL_VISITAS') || 0) + 1;
    props.setProperty('TOTAL_VISITAS', String(current));
    return current;
  } catch (e) {
    Logger.log("Aviso al registrar visita: " + e.message);
    return 1;
  }
}


// ========================================================
// MÓDULO: CONTROLADOR WEB Y PORTAL (WebController.gs)
// ========================================================

/**
 * Punto de entrada HTTP para la aplicación web incrustada en Google Sites.
 */
function doGet() {
  const totalVisitas = recordPageView();
  const portalData = getPortalData(totalVisitas);
  const htmlTemplate = renderPortalHtml(portalData);

  return HtmlService.createHtmlOutput(htmlTemplate)
    .setTitle('Portal de Vacantes Remotas')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * Resuelve y valida el idioma para renderizado en el portal (prioriza Español, admite Inglés u Otro).
 */
function resolvePortalLanguage(title, link, rawLang) {
  let lang = String(rawLang || '').trim();
  if (!lang || (lang === "Español" && isEnglishDomain(link) && !hasSpanishTitleMarkers(title))) {
    lang = detectLanguage(title, link, "");
  }
  if (lang === "Español" || lang === "Inglés") return lang;
  return "Otro";
}

/**
 * Mapea y valida una fila individual leída de la hoja de cálculo.
 */
function buildPortalRow(row) {
  const title = String(row[1] || '').trim();
  const mod = String(row[3] || '').trim().toLowerCase();
  const rawLoc = String(row[4] || '').trim();
  const link = String(row[6] || '').trim();
  if (!title || isExcludedRole(title, row[5], rawLoc, link)) return null;
  if (mod.includes("presencial") || mod.includes("hibrid")) return null;

  const dateStr = parseYmdDate(row[0]);
  if (!isRecentDate(dateStr, DIAS_MAXIMOS_PORTAL)) return null;

  if (!isConfirmedRemote(title, row[5], rawLoc, link)) return null;

  const lang = resolvePortalLanguage(title, link, row[7]);
  const rawCat = String(row[8] || detectCategory(title, row[5])).trim();
  const cleanLoc = stripSyntheticRemoteText(rawLoc) || 'Global / Remoto';

  return {
    fecha: dateStr,
    titulo: title,
    empresa: String(row[2] || 'Empresa').trim(),
    modalidad: "Remoto",
    ubicacion: cleanLoc,
    requisitos: cleanSyntheticReqs(row[5], true),
    enlace: link,
    idioma: lang,
    categoria: rawCat === 'General / Remoto' ? 'General' : rawCat
  };
}

/**
 * Extrae y ordena las vacantes globales activas priorizando Español y fechas más recientes.
 */
function getPortalData(totalVisitas) {
  const sheet = getTargetSheet();
  if (!sheet) return { vacantes: [], empresas: [], categorias: [], totalVisitas: 1 };

  const data = sheet.getDataRange().getValues().slice(1).reverse();
  const vacantes = [];
  const empresasSet = new Set();
  const categoriasSet = new Set();

  data.forEach(row => {
    const job = buildPortalRow(row);
    if (!job) return;
    if (job.empresa && job.empresa !== "Empresa") empresasSet.add(job.empresa);
    if (job.categoria) categoriasSet.add(job.categoria);
    vacantes.push(job);
  });

  const prio = lang => (lang === 'Español' ? 0 : (lang === 'Inglés' ? 1 : 2));
  vacantes.sort((a, b) => prio(a.idioma) - prio(b.idioma) || b.fecha.localeCompare(a.fecha));
  return {
    vacantes, empresas: Array.from(empresasSet).sort(),
    categorias: Array.from(categoriasSet).sort(), totalVisitas: totalVisitas || 1
  };
}


// ========================================================
// MÓDULO: VISTA Y RENDERIZADO DEL PORTAL (PortalHtml.gs)
// ========================================================

/**
 * Renderiza la interfaz gráfica del portal web con pestañas de idioma y filtros estilo Indeed.
 */
function renderPortalHtml(portalData) {
  const jsonVacantes = JSON.stringify(portalData.vacantes || []);
  const opcionesEmpresas = (portalData.empresas || []).map(e => `<option value="${escapeHtml(e)}">${escapeHtml(e)}</option>`).join('');
  const opcionesCategorias = (portalData.categorias || []).map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  const totalVisitas = Number(portalData.totalVisitas || 1).toLocaleString();

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Portal de Vacantes Remotas</title>
  <style>
    :root {
      --primary: #2563eb;
      --primary-dark: #1d4ed8;
      --bg-page: #f8fafc;
      --card-bg: #ffffff;
      --text-main: #0f172a;
      --text-sub: #475569;
      --border-color: #e2e8f0;
      --badge-es-bg: #dcfce7;
      --badge-es-text: #166534;
      --badge-en-bg: #ede9fe;
      --badge-en-text: #5b21b6;
    }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: var(--bg-page); color: var(--text-main); margin: 0; padding: 16px; }
    .container { max-width: 900px; margin: 0 auto; }
    
    /* Pestañas superiores de idioma */
    .tabs-container { display: flex; gap: 8px; margin-bottom: 16px; border-bottom: 2px solid var(--border-color); padding-bottom: 8px; overflow-x: auto; }
    .tab-btn { background: none; border: none; padding: 10px 18px; font-size: 14px; font-weight: 600; color: var(--text-sub); border-radius: 8px; cursor: pointer; transition: all 0.2s; white-space: nowrap; }
    .tab-btn:hover { background: #e2e8f0; color: var(--text-main); }
    .tab-btn.active { background: #eff6ff; color: var(--primary); border-bottom: 3px solid var(--primary); border-radius: 8px 8px 0 0; }

    /* Barra de filtros estilo Indeed */
    .filter-panel { background: var(--card-bg); border: 1px solid var(--border-color); border-radius: 12px; padding: 16px; margin-bottom: 20px; box-shadow: 0 1px 3px rgba(0,0,0,0.04); }
    .search-input { width: 100%; padding: 12px 16px; font-size: 15px; border: 1px solid #cbd5e1; border-radius: 8px; outline: none; margin-bottom: 12px; }
    .search-input:focus { border-color: var(--primary); box-shadow: 0 0 0 3px rgba(37,99,235,0.1); }
    .filter-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; align-items: center; }
    .filter-select { width: 100%; padding: 9px 12px; font-size: 13px; border: 1px solid #cbd5e1; border-radius: 6px; background: #ffffff; color: var(--text-main); outline: none; }
    .btn-reset { background: #f1f5f9; border: 1px solid #cbd5e1; color: var(--text-sub); padding: 9px 14px; border-radius: 6px; font-size: 13px; font-weight: 600; cursor: pointer; text-align: center; }
    .btn-reset:hover { background: #e2e8f0; }

    /* Meta barra con visitas y conteo */
    .meta-bar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; font-size: 13px; color: var(--text-sub); flex-wrap: wrap; gap: 8px; }
    .badge-visitas { background: #e0f2fe; color: #0369a1; padding: 4px 12px; border-radius: 20px; font-weight: 600; border: 1px solid #bae6fd; }

    /* Tarjetas de empleo */
    .job-card { background: var(--card-bg); border: 1px solid var(--border-color); border-radius: 12px; padding: 20px; margin-bottom: 16px; box-shadow: 0 1px 3px rgba(0,0,0,0.03); transition: transform 0.15s, box-shadow 0.15s; }
    .job-card:hover { transform: translateY(-2px); box-shadow: 0 6px 16px rgba(0,0,0,0.06); }
    .job-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
    .job-title { margin: 0 0 6px 0; font-size: 18px; color: var(--text-main); }
    .job-company { margin: 0; font-size: 14px; color: var(--text-sub); font-weight: 500; }
    
    /* Badges */
    .badge { padding: 3px 8px; border-radius: 6px; font-size: 11px; font-weight: 600; margin-left: 4px; display: inline-block; }
    .badge-mod { background: #dbeafe; color: #1d4ed8; }
    .badge-loc { background: #f1f5f9; color: #334155; }
    .badge-cat { background: #fef3c7; color: #92400e; }
    .badge-lang-es { background: var(--badge-es-bg); color: var(--badge-es-text); }
    .badge-lang-en { background: var(--badge-en-bg); color: var(--badge-en-text); }
    .job-date { font-size: 12px; color: #94a3b8; white-space: nowrap; }

    .job-desc { font-size: 14px; color: #334155; line-height: 1.5; margin: 14px 0; }
    .job-footer { display: flex; justify-content: flex-end; }
    .btn-apply { background-color: var(--primary); color: #ffffff; text-decoration: none; padding: 9px 18px; border-radius: 8px; font-size: 14px; font-weight: 600; transition: background 0.2s; }
    .btn-apply:hover { background-color: var(--primary-dark); }

    /* Paginador */
    .pagination { display: flex; justify-content: center; align-items: center; gap: 12px; margin: 28px 0 40px 0; }
    .btn-page { background: #ffffff; border: 1px solid #cbd5e1; padding: 8px 16px; border-radius: 8px; font-size: 14px; font-weight: 600; cursor: pointer; }
    .btn-page:hover:not(:disabled) { background: #f1f5f9; }
    .btn-page:disabled { opacity: 0.35; cursor: not-allowed; }
  </style>
</head>
<body>
  <div class="container">
    <!-- PESTAÑAS DE IDIOMA (Español primero; Todas global por defecto) -->
    <div class="tabs-container">
      <button class="tab-btn active" id="tab-todas" onclick="cambiarPestana('Todas')">🌍 Todas - Global (<span id="count-todas">0</span>)</button>
      <button class="tab-btn" id="tab-es" onclick="cambiarPestana('Español')">🇪🇸 En Español (<span id="count-es">0</span>)</button>
      <button class="tab-btn" id="tab-otros" onclick="cambiarPestana('Otros')">🌐 Inglés / Otros idiomas (<span id="count-otros">0</span>)</button>
    </div>

    <!-- PANEL DE FILTROS ESTILO INDEED -->
    <div class="filter-panel">
      <input type="text" id="buscador" class="search-input" placeholder="Buscar por puesto o palabra clave..." oninput="aplicarFiltros()">
      <div class="filter-grid">
        <select id="filtro-empresa" class="filter-select" onchange="aplicarFiltros()">
          <option value="">🏢 Todas las Empresas</option>
          ${opcionesEmpresas}
        </select>
        <select id="filtro-categoria" class="filter-select" onchange="aplicarFiltros()">
          <option value="">📂 Todos los Nichos</option>
          ${opcionesCategorias}
        </select>
        <button class="btn-reset" onclick="limpiarFiltros()">🔄 Limpiar filtros</button>
      </div>
    </div>

    <!-- BARRA DE INFORMACIÓN -->
    <div class="meta-bar">
      <span id="contador-vacantes">Cargando ofertas...</span>
      <span class="badge-visitas">👁️ ${totalVisitas} visitas</span>
    </div>

    <!-- LISTADO DE VACANTES -->
    <div id="lista-vacantes"></div>

    <!-- PAGINACIÓN -->
    <div class="pagination" id="paginador" style="display: none;">
      <button class="btn-page" id="btn-ant" onclick="cambiarPagina(-1)">← Anterior</button>
      <span id="info-pagina" style="font-size:14px; font-weight:600; color:var(--text-sub);">Página 1</span>
      <button class="btn-page" id="btn-sig" onclick="cambiarPagina(1)">Siguiente →</button>
    </div>
  </div>

  <script>
    const TODAS_VACANTES = ${jsonVacantes};
    const POR_PAGINA = 12;
    let pestanaActual = 'Todas';
    let vacantesFiltradas = [];
    let paginaActual = 1;

    function inicializarContadores() {
      const totalEs = TODAS_VACANTES.filter(v => v.idioma === 'Español').length;
      const totalOtros = TODAS_VACANTES.filter(v => v.idioma !== 'Español').length;
      document.getElementById('count-es').textContent = totalEs;
      document.getElementById('count-otros').textContent = totalOtros;
      document.getElementById('count-todas').textContent = TODAS_VACANTES.length;
    }

    function cambiarPestana(idioma) {
      pestanaActual = idioma;
      document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
      if (idioma === 'Español') document.getElementById('tab-es').classList.add('active');
      else if (idioma === 'Otros') document.getElementById('tab-otros').classList.add('active');
      else document.getElementById('tab-todas').classList.add('active');
      aplicarFiltros();
    }

    function aplicarFiltros() {
      const termino = document.getElementById('buscador').value.trim().toLowerCase();
      const empresa = document.getElementById('filtro-empresa').value;
      const categoria = document.getElementById('filtro-categoria').value;

      vacantesFiltradas = TODAS_VACANTES.filter(v => {
        if (pestanaActual === 'Español' && v.idioma !== 'Español') return false;
        if (pestanaActual === 'Otros' && v.idioma === 'Español') return false;
        if (empresa && v.empresa !== empresa) return false;
        if (categoria && v.categoria !== categoria) return false;
        if (termino) {
          const bolsaTexto = (v.titulo + ' ' + v.empresa + ' ' + v.requisitos + ' ' + v.categoria).toLowerCase();
          if (!bolsaTexto.includes(termino)) return false;
        }
        return true;
      });

      paginaActual = 1;
      renderizar();
    }

    function renderizar() {
      const total = vacantesFiltradas.length;
      const totalPaginas = Math.ceil(total / POR_PAGINA) || 1;
      const inicio = (paginaActual - 1) * POR_PAGINA;
      const lote = vacantesFiltradas.slice(inicio, inicio + POR_PAGINA);

      const contenedor = document.getElementById('lista-vacantes');
      const contador = document.getElementById('contador-vacantes');
      const paginador = document.getElementById('paginador');

      contador.textContent = total === 1 ? '1 vacante disponible' : total + ' vacantes disponibles';

      if (lote.length === 0) {
        contenedor.innerHTML = '<p style="text-align:center; color:#64748b; padding:50px 0;">No se encontraron vacantes con los filtros seleccionados.</p>';
        paginador.style.display = 'none';
        return;
      }

      let html = '';
      lote.forEach(v => {
        const badgeMod = v.modalidad ? '<span class="badge badge-mod">' + escapar(v.modalidad) + '</span> ' : '';
        const badgeLang = v.idioma === 'Español'
          ? '<span class="badge badge-lang-es">🇪🇸 Español</span>'
          : (v.idioma === 'Inglés' ? '<span class="badge badge-lang-en">🌐 Inglés (Global)</span>' : '<span class="badge badge-lang-en">🗣️ Otro idioma (Global)</span>');

        html += '<div class="job-card">' +
          '<div class="job-header">' +
            '<div>' +
              '<h3 class="job-title">' + escapar(v.titulo) + '</h3>' +
              '<p class="job-company">' + escapar(v.empresa) + ' • ' + badgeMod + '<span class="badge badge-loc">' + escapar(v.ubicacion) + '</span> ' + badgeLang + (v.categoria ? ' <span class="badge badge-cat">' + escapar(v.categoria) + '</span>' : '') + '</p>' +
            '</div>' +
            '<span class="job-date">' + escapar(v.fecha) + '</span>' +
          '</div>' +
          '<p class="job-desc">' + escapar(v.requisitos) + '</p>' +
          '<div class="job-footer">' +
            '<a href="' + v.enlace + '" target="_blank" rel="noopener noreferrer" class="btn-apply">Postularme ↗</a>' +
          '</div>' +
        '</div>';
      });

      contenedor.innerHTML = html;
      paginador.style.display = totalPaginas > 1 ? 'flex' : 'none';
      document.getElementById('info-pagina').textContent = 'Página ' + paginaActual + ' de ' + totalPaginas;
      document.getElementById('btn-ant').disabled = (paginaActual === 1);
      document.getElementById('btn-sig').disabled = (paginaActual === totalPaginas);
    }

    function cambiarPagina(delta) {
      paginaActual += delta;
      renderizar();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function limpiarFiltros() {
      document.getElementById('buscador').value = '';
      document.getElementById('filtro-empresa').value = '';
      document.getElementById('filtro-categoria').value = '';
      aplicarFiltros();
    }

    function escapar(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    }

    inicializarContadores();
    aplicarFiltros();
  </script>
</body>
</html>`;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}


// ========================================================
// MÓDULO: ORQUESTADOR PRINCIPAL (Main.gs)
// ========================================================

/**
 * Filtra candidatas válidas y prioriza Español y fuentes Worldwide confirmadas.
 */
function prioritizeCandidates(rawJobs) {
  const rank = j => {
    let score = 0;
    if (j.idioma === 'Español') score += 4;
    if (j.worldwideConfirmed) score += 3;
    if (j.source === 'Correo / Gmail' || isRemoteBoardUrl(j.link)) score += 1;
    if (String(j.link || '').toLowerCase().includes('himalayas.app') && !j.worldwideConfirmed) score -= 2;
    return score;
  };
  return rawJobs
    .filter(j => matchesKeywords(j.title, j.description, j.location) && !isExcludedRole(j.title, j.description, j.location, j.link))
    .sort((a, b) => rank(b) - rank(a));
}

/**
 * Función principal que orquesta la ingesta diaria de ofertas desde Feeds y Gmail.
 */
function importarVacantesDiarias() {
  const t0 = Date.now();
  const sec = t => ((Date.now() - t) / 1000).toFixed(1);
  Logger.log("Iniciando ciclo de importación diaria de vacantes...");
  const dateMap = new Map();
  const existingLinks = getRegisteredLinks();

  const tFeeds = Date.now();
  const rawFeedJobs = fetchRawJobsFromFeeds(existingLinks, dateMap);
  Logger.log(`[1/4] Feeds (${sec(tFeeds)}s): ${rawFeedJobs.length} vacantes.`);

  const tGmail = Date.now();
  const rawGmailJobs = fetchGmailJobs(existingLinks, dateMap);
  Logger.log(`[2/4] Gmail (${sec(tGmail)}s): ${rawGmailJobs.length} vacantes.`);

  const candidateJobs = prioritizeCandidates([...rawFeedJobs, ...rawGmailJobs]);
  Logger.log(`Candidatas filtradas: ${candidateJobs.length}`);
  if (candidateJobs.length === 0) return;

  const tEnrich = Date.now();
  const enrichedJobs = enrichCandidateJobs(candidateJobs);
  Logger.log(`[3/4] Enriquecimiento (${sec(tEnrich)}s): ${enrichedJobs.length} listas.`);

  const tAi = Date.now();
  const curatedJobs = curateJobsWithGemini(enrichedJobs);
  const savedCount = saveCuratedJobs(curatedJobs, dateMap);
  Logger.log(`[4/4] Gemini + Sheets (${sec(tAi)}s) | Total: ${sec(t0)}s | Guardadas: ${savedCount}.`);
}

/**
 * Función de diagnóstico rápido para verificar el estado de los feeds configurados.
 */
function probarFeeds() {
  Logger.log("=== INICIANDO PRUEBA MODULAR DE FEEDS ===");
  RSS_FEEDS.forEach(url => {
    try {
      const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
      Logger.log(`Feed [${res.getResponseCode()}]: ${url}`);
    } catch (e) {
      Logger.log(`Fallo al consultar [${url}]: ${e.message}`);
    }
  });
}

/**
 * Utilidad manual para ejecutar la limpieza de filas corruptas desde el menú de Apps Script.
 */
function ejecutarLimpiezaDeDatos() {
  cleanCorruptedRows();
}

/**
 * Utilidad ejecutable para reclasificar en lote los idiomas de toda la base de datos.
 */
function ejecutarReclasificacionDeIdiomas() {
  return reclasificarIdiomasBaseDeDatos();
}


