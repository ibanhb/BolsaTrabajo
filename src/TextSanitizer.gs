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
 * Detecta si el texto está redactado en un idioma no objetivo (neerlandés, alemán, francés).
 * @param {string} title - Título del puesto.
 * @param {string} text - Descripción o requisitos del puesto.
 * @return {boolean} True si contiene marcadores de idiomas extranjeros no admitidos.
 */
function isForeignLanguage(title, text) {
  const full = " " + normalizeText(`${title} ${text || ''}`) + " ";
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
 * Filtra esquemas fraudulentos, empleos no remunerados, presenciales o idiomas no admitidos.
 * @param {string} title - Título de la vacante.
 * @param {string} text - Descripción o requisitos opcionales.
 * @return {boolean} True si el puesto debe ser excluido.
 */
function isExcludedRole(title, text) {
  if (!title) return false;
  if (isForeignLanguage(title, text || "")) return true;
  if (isPresentialJob(title, text || "")) return true;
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

/**
 * Clasifica automáticamente el nicho de trabajo, incluyendo Tech, AI, Dev, Cloud y Ventas.
 * @param {string} title - Título de la vacante.
 * @param {string} description - Requisitos o descripción del puesto.
 * @return {string} Nombre estandarizado de la categoría.
 */
function detectCategory(title, description) {
  const t = normalizeText(`${title} ${description}`);
  if (t.includes("data entry") || t.includes("asistent") || t.includes("agenda") || t.includes("back office")) return "Asistencia Virtual";
  if (t.includes("devops") || t.includes("sre") || t.includes("reliability") || t.includes("cloud") || t.includes("kubernetes") || t.includes("azure") || t.includes("aws") || t.includes("weblogic") || t.includes("architect") || t.includes("sysadmin")) return "DevOps y Cloud";
  if (t.includes("cibersegur") || t.includes("security") || t.includes("soporte ti") || t.includes("it support") || t.includes("redes") || t.includes("help desk")) return "Ciberseguridad y Soporte TI";
  if (t.includes("sdr") || t.includes("bdr") || t.includes("ventas") || t.includes("sales") || t.includes("closer") || t.includes("comercial")) return "Ventas y SDR";
  if (t.includes("machine learning") || (t.includes("data") && !t.includes("data entry")) || /(?:^|[^a-z0-9])(?:ia|ai)(?:[^a-z0-9]|$)/.test(t) || t.includes("artificial") || t.includes("analytics")) return "IA y Datos";
  if (t.includes("develop") || t.includes("software") || t.includes("frontend") || t.includes("backend") || t.includes("programad") || t.includes("full stack") || t.includes("fullstack") || t.includes("react") || t.includes("python") || t.includes("java") || t.includes("node")) return "Desarrollo de Software";
  if (t.includes("ui/ux") || t.includes("diseno") || t.includes("design") || t.includes("video") || t.includes("multimedia")) return "Diseño / Multimedia";
  if (t.includes("marketing") || t.includes("social media") || t.includes("community") || t.includes("seo") || t.includes("ads") || t.includes("copywriter")) return "Marketing Digital";
  if (t.includes("soporte") || t.includes("support") || t.includes("customer") || t.includes("atencion")) return "Atención al Cliente";
  if (t.includes("contab") || t.includes("accountant") || t.includes("factura") || t.includes("cobranza") || t.includes("finanz")) return "Finanzas y Contabilidad";
  if (t.includes("tutor") || t.includes("profesor") || t.includes("teacher") || t.includes("capacitad") || t.includes("educa")) return "Educación";
  if (t.includes("traduc") || t.includes("translat") || t.includes("biling") || t.includes("interpre")) return "Traducción";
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
