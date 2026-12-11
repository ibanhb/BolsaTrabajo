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
    "home office", "homeoffice", "fully_remote", "fully remote",
    "remote_local", "remote local", "teletrabajo", "a distancia",
    "en linea", "desde casa", "trabajo desde casa", "work from home",
    "wfh", "telecommute", "work from anywhere", "100% virtual",
    "trabajo virtual", "modalidad virtual"
  ];
  return hasWordMatch(norm, markers);
}

/**
 * Detecta plantillas sintéticas heredadas que no aportan descripción ni evidencia real.
 * @param {string} text - Descripción o requisitos de la vacante.
 * @return {boolean} True si es una frase autogenerada sin detalles reales.
 */
function isSyntheticPlaceholder(text) {
  const norm = normalizeText(text || '');
  return norm.includes('consulta los detalles en el enlace oficial') || /^oportunidad (?:remota )?(?:para|en)\b/.test(norm);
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
    .replace(/global\s*\/\s*remoto/gi, '')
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
    "jobicy.com", "remoteok.com", "nodesk.co",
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
 * Evalúa si la ubicación restringe la oferta a países/regiones cerradas ajenas (admite Global y LATAM/Hispanoamérica).
 * @param {string} location - Ubicación declarada en la oferta.
 * @return {boolean} True si exige residir en un país o región cerrada fuera de alcance.
 */
function isRestrictedLocation(location) {
  const loc = normalizeText(stripSyntheticRemoteText(location || ''));
  if (!loc) return false;
  const isWorldwide = isWorldwideText(loc);
  const restrictedAreas = [
    "uk", "gb", "united kingdom", "reino unido", "great britain", "england", "scotland", "wales", "london", "londres",
    "usa", "united states", "estados unidos", "eeuu", "us only", "north america",
    "brazil", "brasil", "sao paulo", "rio de janeiro", "philippines", "filipinas", "philippine", "manila", "cebu", "davao", "makati",
    "europe", "europa", "emea", "apac", "canada", "australia", "new zealand", "germany", "alemania", "berlin",
    "france", "francia", "paris", "portugal", "lisboa", "netherlands", "amsterdam", "ireland", "dublin",
    "italy", "italia", "poland", "polonia", "switzerland", "india", "singapore"
  ];
  if (hasWordMatch(loc, restrictedAreas) && (!isWorldwide || /\bonly\b|\bsolo\b|\bexclusiv/.test(loc))) return true;
  const shortCodes = /\b(?:us|gb|ph|br|sp|rj|de|fr|nl|ca|au)\b/i;
  return !isWorldwide && loc.length <= 25 && shortCodes.test(loc);
}

/**
 * Detecta restricciones de país/región en título, descripción o ubicación (bloquea US-only, UK, Brasil, Filipinas, etc.).
 * @param {string} title - Título de la vacante.
 * @param {string} description - Descripción o requisitos.
 * @param {string} location - Ubicación declarada.
 * @return {boolean} True si la oferta limita la contratación a un país o región cerrada ajena.
 */
function isRestrictedRegion(title, description, location) {
  if (isRestrictedLocation(location)) return true;
  const t = normalizeText(title || '');
  const titleCountries = ["brasil", "brazil", "sao paulo", "rio de janeiro", "philippines", "filipinas", "manila", "cebu", "davao", "makati", "united kingdom", "reino unido", "england", "london", "united states", "estados unidos", "germany", "alemania", "australia", "portugal", "canada"];
  if (hasWordMatch(t, titleCountries)) return true;
  if (/\bhome\s*office\s*(?:sp|rj|mg|brasil|brazil|br|ph)\b/i.test(t) || /(?:\(|\[|\/|-|\|)\s*(?:uk|gb|us|usa|ph|br|sp|rj|au|ca|de|eu|emea|apac)\s*(?:\)|\]|$|\s+(?:only|remoto|remote))/i.test(t)) return true;

  const full = normalizeText(`${title || ''} ${description || ''} ${location || ''}`);
  const hardRestrictions = [
    "united states only", "us only", "usa only", "only in the us", "us residents only", "us citizens only", "authorized to work in the united states",
    "uk only", "only in the uk", "based in the uk", "residing in the uk", "right to work in the uk", "uk residents only", "united kingdom only",
    "brazil only", "only in brazil", "based in brazil", "residir no brasil", "somente brasil", "exclusivo para brasil", "apenas brasil", "solo brasil", "regime clt", "contratacao clt", "home office sp", "home office rj",
    "philippines only", "only in the philippines", "based in the philippines", "residents of the philippines", "ph only", "ph-based", "filipino only", "filipinos only",
    "must reside in the us", "must reside in the uk", "must reside in canada", "must reside in europe", "must reside in brazil", "must reside in the philippines",
    "must be based in the us", "must be based in the uk", "must be based in europe", "europe only", "eu only", "emea only", "apac only", "canada only", "australia only"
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
  if (/weworkremotely\.com/i.test(link || "")) return true;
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
    "jobicy.com", "remoteok.com", "nodesk.co",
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
    "practicas", "becario", "especialista", "experto", "gerente", "lider", "soporte", "remoto", "remota", " de ", " con ", " del ",
    " para ", " por ", "bilingue", "en espanol", "en linea", "en remoto", "desde casa", "teletrabajo"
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

  const t = " " + normalizeText(rawDesc || title) + " ";
  const markersEs = [" de ", " la ", " el ", " en ", " y ", " los ", " las ", " del ", " por ", " para ", " con ", " una ", " un ", " experiencia ", " requisitos ", " trabajo ", " equipo "];
  const markersEn = [" the ", " and ", " to ", " of ", " in ", " for ", " with ", " is ", " you ", " will ", " our ", " are ", " team ", " requirements ", " experience "];

  let scoreEs = 0;
  let scoreEn = 0;
  markersEs.forEach(w => { if (t.includes(w)) scoreEs++; });
  markersEn.forEach(w => { if (t.includes(w)) scoreEn++; });

  if (scoreEs > scoreEn) return "Español";
  if (scoreEn > scoreEs) return "Inglés";
  if (hasEnMarkers && !hasEsMarkers) return "Inglés";
  return isEnDomain ? "Inglés" : "Español";
}

const CATEGORY_RULES = [
  { name: "Asistencia Virtual", terms: ["data entry", "asistent", "agenda", "back office"] },
  { name: "Entrenamiento de IA y Calidad de Datos", terms: ["ai trainer", "data annotator", "rlhf", "qa tester", "data quality"] },
  { name: "Ciberseguridad y Soporte TI", terms: ["cibersegur", "cybersecurity", "security", "soc analyst", "pentester", "audit", "soporte ti", "it support", "analista ti", "it service manager", "redes", "help desk"] },
  { name: "DevOps y Cloud", terms: ["devops", "sre", "reliability", "cloud", "kubernetes", "azure", "aws", "weblogic", "architect", "sysadmin", "arquitecto de integraciones"] },
  { name: "Gestión de Proyectos y Operaciones", terms: ["project manager", "scrum master", "product owner", "product manager", "operations manager", "revops", "gestion de proyectos"] },
  { name: "Recursos Humanos y Reclutamiento", terms: ["talent acquisition", "reclutad", "recruiter", "recruiting", "people operations", "hrbp", "recursos humanos", "human resources"] },
  { name: "Salud y Telemedicina", terms: ["medical billing", "health coach", "telemedicin", "healthcare", "patient coordinator", "psicolog"] },
  { name: "Legal y Cumplimiento", terms: ["paralegal", "contract manager", "compliance", "data privacy", "propiedad intelectual", "legal counsel"] },
  { name: "Logística y Cadena de Suministro", terms: ["supply chain", "dispatcher", "procurement", "freight broker", "logist", "transportation", "compras"] },
  { name: "Bienes Raíces y Seguros", terms: ["real estate", "transaction coordinator", "claims adjuster", "bienes raices", "seguros", "insurance"] },
  { name: "Ventas y SDR", terms: ["sdr", "bdr", "ventas", "sales", "closer", "comercial", "account executive"] },
  { name: "IA y Datos", test: t => t.includes("machine learning") || (t.includes("data") && !t.includes("data entry")) || /(?:^|[^a-z0-9])(?:ia|ai)(?:[^a-z0-9]|$)/.test(t) || t.includes("artificial") || t.includes("analytics") || t.includes("business analytics") },
  { name: "Desarrollo de Software", terms: ["develop", "software", "frontend", "backend", "programad", "full stack", "fullstack", "desarrollo web", "tech lead", "technical lead", "lider tecnico", "product engineer", "salesforce", "qa automatizador", "ingenier de sistemas", "ingeniero de sistemas", "react", "python", "java", "node"] },
  { name: "Diseño / Multimedia", terms: ["ui/ux", "ux/ui", "diseno", "disenador", "design", "video", "multimedia"] },
  { name: "Marketing Digital", terms: ["marketing", "social media", "community", "seo", "ads", "copywriter"] },
  { name: "Atención al Cliente", terms: ["soporte", "support", "customer", "atencion", "agente servicio", "billing success", "onboarding", "monitoreo"] },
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
 * Recorta feeds RSS/Atom gigantes (>180 KB) conservando solo los nodos más recientes para evitar límites JAXP.
 * @param {string} xml - XML previamente saneado.
 * @return {string} XML acotado y bien cerrado.
 */
function truncateLargeXmlFeed(xml) {
  if (!xml || xml.length <= 180000) return xml;
  const slice = xml.substring(0, 180000);
  const itemEnd = slice.lastIndexOf("</item>");
  if (itemEnd > 0) return `${slice.substring(0, itemEnd + 7)}</channel></rss>`;
  const entryEnd = slice.lastIndexOf("</entry>");
  if (entryEnd > 0) return `${slice.substring(0, entryEnd + 8)}</feed>`;
  return xml;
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

  const cleaned = xml
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<script[^>]*>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, "")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)[a-zA-Z0-9]+;/g, " ")
    .replace(/<!DOCTYPE[^>]*>/gi, "");
  return truncateLargeXmlFeed(cleaned);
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

/**
 * Evalúa si una vacante reportada con pulgar abajo ya cumplió 1 día (24h) para ocultarse del portal.
 * @param {string|Date} rawReportDate - Timestamp o fecha guardada en columna K.
 * @return {boolean} True si ya transcurrió al menos 1 día desde el reporte.
 */
function isReportExpired(rawReportDate) {
  if (!rawReportDate) return false;
  const hours = typeof HORAS_EXPIRACION_REPORTE !== 'undefined' ? HORAS_EXPIRACION_REPORTE : 24;
  let ts = rawReportDate instanceof Date ? rawReportDate.getTime() : Date.parse(String(rawReportDate).trim());
  if (isNaN(ts)) {
    const ymd = parseYmdDate(rawReportDate);
    ts = ymd ? Date.parse(`${ymd}T06:00:00Z`) : NaN;
  }
  return !isNaN(ts) && (Date.now() - ts) >= hours * 3600000;
}
