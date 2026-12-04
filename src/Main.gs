// ========================================================
// MÓDULO: ORQUESTADOR PRINCIPAL (Main.gs)
// ========================================================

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

  const candidateJobs = [...rawFeedJobs, ...rawGmailJobs].filter(job =>
    matchesKeywords(job.title, job.description, job.location) && !isExcludedRole(job.title, job.description)
  );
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
