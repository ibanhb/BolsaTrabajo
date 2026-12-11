// ========================================================
// MÓDULO: CONFIGURACIÓN GENERAL DEL SISTEMA (Config.gs)
// ========================================================

const VERSION_SISTEMA = "3.0.0";
const RAW_SHEET_NAME = "Raw_Vacantes";
const RAW_SHEET_HEADERS = [
  "Fecha Publicación", "Fecha Ingesta", "Fuente", "Título", "Empresa",
  "Modalidad Cruda", "Ubicación Cruda", "Descripción Cruda", "Sueldo Crudo",
  "Enlace", "Estado_ELT", "Motivo"
];
const DIAS_MAXIMOS_FEEDS = 7; // Ingesta de feeds y APIs: analiza solo vacantes de los últimos 7 días
const DIAS_MAXIMOS_PORTAL = 15; // Portal Web: muestra ofertas de hasta 15 días y luego se ocultan
const HORAS_EXPIRACION_REPORTE = 24; // Horas antes de ocultar del portal una vacante marcada con pulgar abajo
const DIAS_MAXIMOS = DIAS_MAXIMOS_PORTAL; // Compatibilidad retroactiva
const MAX_ENRICH_CANDIDATES = 75; // Máximo de vacantes candidatas priorizadas para curaduría
const MAX_DEEP_FETCH = 12; // Tope de URLs a inspeccionar vía Deep Fetch HTML
const MAX_EXECUTION_MS = 270000; // Presupuesto máximo por ejecución (4.5 min < 6 min límite GAS)
const GEMINI_BATCH_SIZE = 25; // Lote por petición paralela (reduce consumo RPM en Gemini)
const GEMINI_MODELS_DEFAULT = ["gemini-3.1-flash-lite"];
const FILTRAR_SOLO_ESPANOL = false; // Permite vacantes en español y en inglés elegibles para LATAM

// Feeds RSS / Atom para vacantes remotas
const RSS_FEEDS = [
  "https://jobicy.com/jobs/feed",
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
  { name: "GetOnBoard", url: "https://www.getonbrd.com/api/v0/categories/programming/jobs" },
  { name: "GetOnBoard", url: "https://www.getonbrd.com/api/v0/categories/sysadmin-devops-qa/jobs" },
  { name: "GetOnBoard", url: "https://www.getonbrd.com/api/v0/categories/data-science-analytics/jobs" },
  { name: "GetOnBoard", url: "https://www.getonbrd.com/api/v0/categories/mobile-dev/jobs" },
  { name: "Arbeitnow", url: "https://www.arbeitnow.com/api/job-board-api" }
];

// APIs externas (JSearch vía RapidAPI y Jooble API) con control estricto de cuota y cooldown
const JSEARCH_MIN_INTERVAL_HOURS = 12; // Máx. 2 ciclos/día (~120 req/mes <= tope gratuito ~150-200)
const JSEARCH_MONTHLY_LIMIT = 140; // Tope mensual de seguridad en Script Properties
const JSEARCH_QUERIES = [
  "trabajo remoto español soporte ventas asistente administrativo",
  "remote developer marketing support LATAM worldwide"
];
const JOOBLE_MIN_INTERVAL_HOURS = 6; // Máx. 4 ciclos/día
const JOOBLE_DAILY_LIMIT = 24; // Tope diario seguro (cuota gratuita Jooble: 100 req/día)
const JOOBLE_QUERIES = [
  { keywords: "remoto teletrabajo desde casa", location: "Remoto", page: 1 },
  { keywords: "remote work from anywhere support assistant", location: "Remote", page: 1 }
];

// Palabras clave de los 18 nichos permitidos (sincronizado con GeminiService.gs)
const PALABRAS_CLAVE = [
  "asistente virtual", "virtual assistant", "data entry", "captura de datos", "gestion de agenda",
  "back office", "executive assistant", "auxiliar administrativo", "atencion a clientes",
  "customer support", "customer service", "soporte tecnico", "help desk", "call center",
  "moderacion", "content moderator", "customer success", "video editor", "edicion de video",
  "diseno grafico", "graphic designer", "ui/ux", "creador de contenido", "community manager",
  "social media", "marketing digital", "growth marketing", "marketing manager", "junior marketing", "marketing",
  "copywriting", "copywriter", "seo", "e-commerce", "ux/ui", "disenador de producto", "product designer",
  "shopify", "ejecutivo de ventas", "account executive", "ventas", "sales", "sdr", "bdr", "closer de ventas",
  "tutor", "profesor virtual", "online tutor", "auxiliar contable", "contabilidad",
  "bookkeeper", "facturacion", "cobranza", "traductor", "translator", "interprete", "bilingue",
  "software", "developer", "desarrollador", "desarrollo web", "programador", "engineer", "ingeniero",
  "frontend", "backend", "fullstack", "full stack", "react", "node", "python", "javascript", "salesforce",
  "tech lead", "technical lead", "lider tecnico", "product engineer", "analista ti", "it service manager",
  "ingenier de sistemas", "ingeniero de sistemas", "qa automatizador", "arquitecto de integraciones",
  "devops", "cloud", "aws", "azure", "gcp", "kubernetes", "docker", "sre", "sysadmin",
  "machine learning", "ia ", " ai", "data science", "data analyst", "data engineer", "business analytics",
  "ciberseguridad", "security consulting architect", "qa",
  "agente servicio", "billing success", "onboarding", "implementation associate", "monitoreo",
  "project manager", "scrum master", "product owner", "product manager", "operations manager", "revops",
  "talent acquisition", "reclutador", "recruiter", "recruiting", "people operations", "hrbp", "recursos humanos", "human resources",
  "medical billing", "health coach", "telemedicina", "telemedicine", "healthcare", "patient coordinator", "psicologo",
  "paralegal", "contract manager", "compliance", "data privacy", "propiedad intelectual", "legal counsel",
  "ai trainer", "ai training", "data annotator", "rlhf", "qa tester", "data quality",
  "supply chain", "dispatcher", "procurement", "freight broker", "logistica", "logistics", "transportation", "compras",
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
 * Lee de forma segura una propiedad opcional en Script Properties (keys, hosts o contadores).
 * @param {string} propName - Nombre exacto de la propiedad del script.
 * @return {string} Valor recortado o cadena vacía si no existe.
 */
function getScriptSecretProperty(propName) {
  try {
    return String(PropertiesService.getScriptProperties().getProperty(propName) || "").trim();
  } catch (e) {
    return "";
  }
}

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

/**
 * Obtiene o crea automáticamente la pestaña de ingesta cruda ELT (Raw_Vacantes).
 * @return {GoogleAppsScript.Spreadsheet.Sheet|null} Pestaña cruda o null si falla acceso.
 */
function getRawSheet() {
  try {
    const props = PropertiesService.getScriptProperties();
    const id = String(props.getProperty("SPREADSHEET_ID") || "").trim();
    const ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) return null;
    let sheet = ss.getSheetByName(RAW_SHEET_NAME);
    if (!sheet) {
      sheet = ss.insertSheet(RAW_SHEET_NAME);
      sheet.getRange(1, 1, 1, RAW_SHEET_HEADERS.length).setValues([RAW_SHEET_HEADERS]).setFontWeight("bold");
      sheet.setFrozenRows(1);
    }
    return sheet;
  } catch (e) {
    Logger.log("Aviso al abrir pestaña Raw_Vacantes: " + e.message);
    return null;
  }
}

/**
 * Retorna la lista priorizada de modelos Gemini activos leyendo opcionalmente GEMINI_MODEL.
 * @return {string[]} Arreglo ordenado de modelos para fallback automático.
 */
function getGeminiModelChain() {
  const defaults = typeof GEMINI_MODELS_DEFAULT !== 'undefined' ? GEMINI_MODELS_DEFAULT : ["gemini-3.1-flash-lite"];
  try {
    const custom = String(PropertiesService.getScriptProperties().getProperty("GEMINI_MODEL") || "").trim();
    if (!custom) return [...defaults];
    return [custom, ...defaults.filter(m => m !== custom)];
  } catch (e) {
    return [...defaults];
  }
}
