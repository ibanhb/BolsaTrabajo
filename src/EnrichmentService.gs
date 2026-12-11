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
 * Detecta si el texto extraído de una página corresponde a un muro anti-bot o de inicio de sesión.
 * @param {string} text - Extracto de texto limpio de la página destino.
 * @return {boolean} True si la respuesta es un bloqueo o formulario de acceso.
 */
function isBlockedOrLoginPage(text) {
  const norm = normalizeText(text || '');
  if (!norm) return false;
  const walls = [
    'verify you are human', 'just a moment', 'enable javascript and cookies',
    'checking your browser', 'sign in to linkedin', 'inicia sesion para ver',
    'join or sign in', 'access denied', 'captcha'
  ];
  return walls.some(w => norm.includes(w));
}

/**
 * Identifica portales principales cuyo acceso web requiere login o protección anti-bot activa.
 * @param {string} url - URL de la vacante.
 * @return {boolean} True si pertenece a Indeed, Glassdoor, Computrabajo, OCC o LinkedIn.
 */
function isGatedJobPortal(url) {
  return /indeed\.|glassdoor\.|computrabajo\.|occ\.com\.mx|linkedin\.com/i.test(String(url || ''));
}

/**
 * Valida contenido mínimo útil evitando pasar extractos genéricos o vacíos de portales sin JSON-LD.
 */
function hasValidJobContent(job, ld, fullDesc) {
  if (isTrustedRemoteSource(job.source, job.link)) return true;
  if (ld && ld.description && ld.description.length >= 25) return true;
  const clean = normalizeText(stripSyntheticRemoteText(fullDesc)).trim();
  if (clean.length < (isGatedJobPortal(job.link) ? 50 : 30)) return false;
  return !/^(?:oferta via correo|oportunidad para)/i.test(clean);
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
  const candidatePageText = ld ? ld.description : fullHtmlText.substring(0, 2200);
  const pageText = isBlockedOrLoginPage(candidatePageText) ? '' : candidatePageText;
  const fullDesc = pageText && pageText.length > (job.description || '').length ? pageText : (job.description || '');
  const title = (ld && ld.title) ? ld.title : job.title;
  const company = (ld && ld.company) ? ld.company : (job.company || '');

  const finalLoc = (ld && ld.location) ? ld.location : job.location;
  const rawScan = `${fullDesc} ${isBlockedOrLoginPage(fullHtmlText) ? '' : fullHtmlText}`;
  if (isExcludedRole(title, rawScan, finalLoc, job.link)) return null;
  const remoteConfirmed = (ld && ld.isTelecommute) || hasRemoteIndications(title, fullDesc, job.location);
  if (ld && ld.hasPhysicalLocation && !remoteConfirmed) return null;
  if (!isTrustedRemoteSource(job.source, job.link) && !remoteConfirmed) return null;
  if (!hasValidJobContent(job, ld, fullDesc)) return null;

  return {
    ...job,
    title,
    company,
    modalidad: remoteConfirmed ? 'Remoto' : '',
    location: job.location || 'Global',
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
  if (isGatedJobPortal(u) || u.includes('remoteok.com') || u.includes('jobicy.com')) return false;
  return u.includes('himalayas.app') || !job.worldwideConfirmed || (job.description || '').length < 250;
}

/**
 * Descarga en paralelo las URLs de candidatas (máximo MAX_DEEP_FETCH) sin reintentos lentos.
 * @param {Array<Object>} candidateJobs - Vacantes que pasaron el prefiltro de palabras clave.
 * @return {Array<Object>} Lista depurada y enriquecida lista para análisis profundo.
 */
function enrichCandidateJobs(candidateJobs, deadline) {
  if (!candidateJobs || candidateJobs.length === 0) return [];
  const cap = typeof MAX_ENRICH_CANDIDATES !== 'undefined' ? MAX_ENRICH_CANDIDATES : 60;
  const baseFetchCap = typeof MAX_DEEP_FETCH !== 'undefined' ? MAX_DEEP_FETCH : 12;
  const fetchCap = deadline && Date.now() > deadline - 75000 ? 0 : baseFetchCap;
  const subset = candidateJobs.slice(0, cap);
  const toFetch = fetchCap > 0 ? subset.filter(needsDeepFetch).slice(0, fetchCap) : [];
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

/**
 * Filtra candidatas válidas y prioriza Español y fuentes Worldwide confirmadas.
 */
function prioritizeCandidates(rawJobs) {
  const rank = j => {
    let score = 0;
    const descLen = String(j.description || '').length;
    if (j.idioma === 'Español') score += descLen >= 60 ? 6 : 2;
    if (j.worldwideConfirmed) score += 3;
    if (isRemoteBoardUrl(j.link)) score += 1;
    if (!isRemoteBoardUrl(j.link) && descLen < 120) score -= 1;
    if (String(j.link || '').toLowerCase().includes('himalayas.app') && !j.worldwideConfirmed) score -= 2;
    return score;
  };
  return rawJobs
    .filter(j => matchesKeywords(j.title, j.description, j.location) && !isExcludedRole(j.title, j.description, j.location, j.link))
    .sort((a, b) => rank(b) - rank(a));
}
