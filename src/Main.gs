// ========================================================
// MÓDULO: ORQUESTADOR PRINCIPAL (Main.gs)
// ========================================================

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

/**
 * Función principal que orquesta la ingesta diaria de ofertas desde Feeds y APIs externas.
 */
function importarVacantesDiarias() {
  const t0 = Date.now();
  const deadline = t0 + (typeof MAX_EXECUTION_MS !== 'undefined' ? MAX_EXECUTION_MS : 270000);
  const sec = t => ((Date.now() - t) / 1000).toFixed(1);
  if (typeof resetGeminiModelState === 'function') resetGeminiModelState();
  Logger.log("Iniciando ciclo de importación diaria de vacantes...");
  const dateMap = new Map();
  const existingLinks = getRegisteredLinks();

  const tFeeds = Date.now();
  const rawFeedJobs = fetchRawJobsFromFeeds(existingLinks, dateMap);
  Logger.log(`[1/4] Feeds (${sec(tFeeds)}s): ${rawFeedJobs.length} vacantes.`);

  const tExt = Date.now();
  const rawApiJobs = typeof fetchExternalApiJobs === 'function' ? fetchExternalApiJobs(existingLinks, dateMap, deadline) : [];
  Logger.log(`[2/4] APIs Externas (${sec(tExt)}s): ${rawApiJobs.length} vacantes.`);

  const candidateJobs = prioritizeCandidates([...rawFeedJobs, ...rawApiJobs]);
  Logger.log(`Candidatas filtradas: ${candidateJobs.length}`);
  if (candidateJobs.length === 0) return;

  const tEnrich = Date.now();
  const enrichedJobs = enrichCandidateJobs(candidateJobs, deadline);
  Logger.log(`[3/4] Enriquecimiento (${sec(tEnrich)}s): ${enrichedJobs.length} listas.`);

  const tAi = Date.now();
  const savedCount = saveCuratedJobs(curateJobsWithGemini(enrichedJobs), dateMap);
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
