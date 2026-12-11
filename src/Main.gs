// ========================================================
// MÓDULO: ORQUESTADOR PRINCIPAL (Main.gs)
// ========================================================

/**
 * Orquesta el ciclo diario completo bajo arquitectura ELT: Ingesta cruda (Paso 1) + Transformación (Paso 2).
 */
function importarVacantesDiarias() {
  const t0 = Date.now();
  Logger.log("Iniciando ciclo ELT diario de vacantes...");
  const rawCount = ingestarVacantesCrudas();
  const publishedCount = transformarVacantesCrudas();
  Logger.log(`Ciclo ELT finalizado (${((Date.now() - t0) / 1000).toFixed(1)}s): Raw=${rawCount}, Publicadas=${publishedCount}.`);
  return { rawCount, publishedCount };
}

/**
 * Paso 1 ELT (Extract + Load): guarda todas las vacantes crudas recientes en Raw_Vacantes sin filtrar.
 */
function ingestarVacantesCrudas() {
  const t0 = Date.now();
  const deadline = t0 + (typeof MAX_EXECUTION_MS !== 'undefined' ? MAX_EXECUTION_MS : 270000);
  const dateMap = new Map();
  const knownLinks = new Set([...getRegisteredLinks(), ...getRawLinks()]);

  const rawFeeds = fetchRawJobsFromFeeds(knownLinks, dateMap);
  const rawApis = typeof fetchExternalApiJobs === 'function' ? fetchExternalApiJobs(knownLinks, dateMap, deadline) : [];
  const totalSaved = saveRawJobsToStaging([...rawFeeds, ...rawApis]);
  const sec = ((Date.now() - t0) / 1000).toFixed(1);
  Logger.log(`ELT Ingesta (${sec}s): Feeds=${rawFeeds.length}, APIs=${rawApis.length}, Guardadas en Raw=${totalSaved}.`);
  return totalSaved;
}

/**
 * Paso 2 ELT (Transform + Publish): filtra, enriquece, etiqueta y publica vacantes desde Raw_Vacantes.
 */
function transformarVacantesCrudas() {
  const t0 = Date.now();
  const deadline = t0 + (typeof MAX_EXECUTION_MS !== 'undefined' ? MAX_EXECUTION_MS : 270000);
  if (typeof resetGeminiModelState === 'function') resetGeminiModelState();
  const { sheet, statusRows, candidates, updates, dateMap } = getPendingRawJobs(getRegisteredLinks());
  const prioritized = prioritizeCandidates(candidates);
  const cap = typeof MAX_ENRICH_CANDIDATES !== 'undefined' ? MAX_ENRICH_CANDIDATES : 75;
  const batch = prioritized.slice(0, cap);

  if (batch.length === 0) {
    applyRawJobStatuses(sheet, statusRows, updates);
    Logger.log('ELT Transform: sin candidatas pendientes elegibles.');
    return 0;
  }
  const enriched = enrichCandidateJobs(batch, deadline);
  const enrichedLinks = new Set(enriched.map(j => j.link));
  batch.forEach(j => {
    if (!enrichedLinks.has(j.link)) updates.set(j._rawIdx, ['DESCARTADA', 'Rechazada tras enriquecimiento']);
  });
  const curated = resolveEltCuratedBatch(enriched, updates);
  const savedCount = saveCuratedJobs(curated, dateMap);
  applyRawJobStatuses(sheet, statusRows, updates);
  Logger.log(`ELT Transform (${((Date.now() - t0) / 1000).toFixed(1)}s): Candidatas=${batch.length}, Enriquecidas=${enriched.length}, Publicadas=${savedCount}.`);
  return savedCount;
}
