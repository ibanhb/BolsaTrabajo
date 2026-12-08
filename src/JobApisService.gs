// ========================================================
// MÓDULO: APIS EXTERNAS DE EMPLEO (JobApisService.gs)
// JSearch (RapidAPI) y Jooble API con control estricto de cuota
// ========================================================

/**
 * Deserializa un estado persistido "periodo|conteo|timestamp" reiniciando al cambiar el periodo.
 */
function parseQuotaState(raw, currentPeriod) {
  const parts = String(raw || "").split("|");
  if (parts.length < 3 || parts[0] !== currentPeriod) return { period: currentPeriod, count: 0, lastTs: 0 };
  return { period: currentPeriod, count: parseInt(parts[1], 10) || 0, lastTs: parseInt(parts[2], 10) || 0 };
}

/**
 * Valida tope de peticiones y cooldown horario usando PropertiesService antes de llamar a una API.
 */
function canConsumeApiQuota(propKey, periodKey, limit, minHours, neededCalls) {
  const raw = getScriptSecretProperty(propKey);
  const state = parseQuotaState(raw, periodKey);
  if (state.count + neededCalls > limit) {
    Logger.log(`Cuota ${propKey} al límite (${state.count}/${limit} en ${periodKey}); se omite este ciclo.`);
    return null;
  }
  if (state.lastTs && minHours > 0 && (Date.now() - state.lastTs) < minHours * 3600000) {
    Logger.log(`Cooldown activo en ${propKey} (espera mínima ${minHours}h entre consultas).`);
    return null;
  }
  return state;
}

/**
 * Persiste el consumo real de peticiones de una API en PropertiesService.
 */
function commitApiQuotaUsage(propKey, periodKey, prevCount, usedCalls) {
  if (usedCalls <= 0) return;
  try {
    PropertiesService.getScriptProperties().setProperty(propKey, `${periodKey}|${prevCount + usedCalls}|${Date.now()}`);
  } catch (e) {
    Logger.log(`Aviso al guardar cuota ${propKey}: ${e.message}`);
  }
}

/**
 * Ejecuta un lote de peticiones API bajo control de cuota y cooldown persistente.
 */
function executeQuotaControlledApi(propKey, periodKey, limit, minHours, reqs, parseResFn) {
  const quota = canConsumeApiQuota(propKey, periodKey, limit, minHours, reqs.length);
  if (!quota) return [];
  const responses = executeConcurrentRequests(reqs, false);
  const jobs = [];
  let counted = 0;

  responses.forEach(res => {
    if (!res) return;
    counted++;
    if (res.getResponseCode() !== 200) return;
    try { jobs.push(...parseResFn(JSON.parse(res.getContentText()))); } catch (e) { Logger.log(`Aviso ${propKey}: ${e.message}`); }
  });
  commitApiQuotaUsage(propKey, periodKey, quota.count, counted);
  return jobs;
}

/**
 * Convierte un registro JSON de JSearch (RapidAPI) al formato estándar si es remoto y reciente.
 */
function mapSingleJSearchJob(item, existingLinks, dateMap) {
  const opts = Array.isArray(item.apply_options) ? item.apply_options : [];
  const link = String(item.job_apply_link || (opts[0] && opts[0].apply_link) || "").trim();
  const title = String(item.job_title || "").trim();
  const rawDesc = String(item.job_description || "").replace(/<[^>]*>?/gm, " ").replace(/\s+/g, " ").trim();
  const salary = item.job_salary_string ? `Sueldo: ${item.job_salary_string}. ` : "";
  const rawLoc = [item.job_location, item.job_country].filter(Boolean).join(", ");
  if (!link || !title || existingLinks.has(link)) return null;

  const fecha = normalizeDate(item.job_posted_at_timestamp || item.job_posted_at_datetime_utc);
  if (!isRecentDate(fecha, DIAS_MAXIMOS_FEEDS) || isExcludedRole(title, rawDesc, rawLoc, link)) return null;
  const apiRemote = item.job_is_remote === true && !isPresentialJob(title, `${rawDesc} ${rawLoc}`);
  if (!apiRemote && !isConfirmedRemote(title, rawDesc, rawLoc, link)) return null;

  const remotePrefix = apiRemote && !hasRemoteIndications(title, rawDesc, rawLoc) ? "Modalidad remota confirmada. " : "";
  const desc = `${salary}${remotePrefix}${rawDesc}`.trim();
  const ww = isWorldwideText(`${rawLoc} ${title} ${desc}`);
  dateMap.set(link, fecha);
  return {
    title, company: String(item.employer_name || "").trim(), link, fechaPublicacion: fecha,
    modalidad: "Remoto", location: rawLoc || (ww ? "Global" : ""), worldwideConfirmed: ww,
    description: desc.substring(0, 1800), idioma: detectLanguage(title, link, desc), source: "JSearch"
  };
}

/**
 * Consulta JSearch vía RapidAPI respetando límite mensual y cooldown de horas entre corridas.
 */
function fetchJSearchJobs(existingLinks, dateMap) {
  const apiKey = getScriptSecretProperty("JSEARCH_RAPIDAPI_KEY");
  const queries = typeof JSEARCH_QUERIES !== "undefined" ? JSEARCH_QUERIES : [];
  if (!apiKey || queries.length === 0) return [];

  const monthKey = Utilities.formatDate(new Date(), "GMT-6", "yyyy-MM");
  const limit = typeof JSEARCH_MONTHLY_LIMIT !== "undefined" ? JSEARCH_MONTHLY_LIMIT : 140;
  const minH = typeof JSEARCH_MIN_INTERVAL_HOURS !== "undefined" ? JSEARCH_MIN_INTERVAL_HOURS : 12;
  const reqs = queries.map(q => ({
    url: `https://jsearch.p.rapidapi.com/search?query=${encodeURIComponent(q)}&work_from_home=true&date_posted=3days&page=1&num_pages=1`,
    muteHttpExceptions: true,
    headers: { "X-RapidAPI-Key": apiKey, "X-RapidAPI-Host": "jsearch.p.rapidapi.com" }
  }));
  return executeQuotaControlledApi("QUOTA_JSEARCH", monthKey, limit, minH, reqs, json =>
    (json.data || []).map(item => mapSingleJSearchJob(item, existingLinks, dateMap)).filter(Boolean)
  );
}

/**
 * Convierte un resultado de Jooble API validando teletrabajo confirmado y sin restricción geográfica.
 */
function mapSingleJoobleJob(item, existingLinks, dateMap) {
  const link = String(item.link || "").trim();
  const title = String(item.title || "").trim();
  const rawLoc = String(item.location || "").trim();
  const snippet = String(item.snippet || "").replace(/<[^>]*>?/gm, " ").replace(/\s+/g, " ").trim();
  const salary = item.salary ? `Sueldo: ${item.salary}. ` : "";
  const desc = `${salary}${snippet}`.trim();
  if (!link || !title || existingLinks.has(link)) return null;

  const fecha = normalizeDate(item.updated || "");
  if (!isRecentDate(fecha, DIAS_MAXIMOS_FEEDS) || isExcludedRole(title, desc, rawLoc, link)) return null;
  if (!isConfirmedRemote(title, desc, rawLoc, link)) return null;

  const ww = isWorldwideText(`${rawLoc} ${title} ${desc}`);
  dateMap.set(link, fecha);
  return {
    title, company: String(item.company || "").trim(), link, fechaPublicacion: fecha,
    modalidad: "Remoto", location: rawLoc || (ww ? "Global" : ""), worldwideConfirmed: ww,
    description: desc.substring(0, 1800), idioma: detectLanguage(title, link, desc), source: "Jooble"
  };
}

/**
 * Consulta Jooble API vía POST respetando cuota diaria y cooldown configurado.
 */
function fetchJoobleJobs(existingLinks, dateMap) {
  const apiKey = getScriptSecretProperty("JOOBLE_API_KEY");
  const queries = typeof JOOBLE_QUERIES !== "undefined" ? JOOBLE_QUERIES : [];
  if (!apiKey || queries.length === 0) return [];

  const dayKey = Utilities.formatDate(new Date(), "GMT-6", "yyyy-MM-dd");
  const limit = typeof JOOBLE_DAILY_LIMIT !== "undefined" ? JOOBLE_DAILY_LIMIT : 24;
  const minH = typeof JOOBLE_MIN_INTERVAL_HOURS !== "undefined" ? JOOBLE_MIN_INTERVAL_HOURS : 6;
  const host = getScriptSecretProperty("JOOBLE_HOST") || "jooble.org";
  const reqs = queries.map(body => ({
    url: `https://${host}/api/${apiKey}`, method: "post", contentType: "application/json",
    muteHttpExceptions: true, payload: JSON.stringify(body)
  }));
  return executeQuotaControlledApi("QUOTA_JOOBLE", dayKey, limit, minH, reqs, json =>
    (json.jobs || []).map(item => mapSingleJoobleJob(item, existingLinks, dateMap)).filter(Boolean)
  );
}

/**
 * Orquesta JSearch y Jooble deduplicando enlaces antes de pasar a enriquecimiento.
 */
function fetchExternalApiJobs(existingLinks, dateMap, deadline) {
  if (deadline && Date.now() > deadline - 90000) return [];
  const jsearchJobs = fetchJSearchJobs(existingLinks, dateMap);
  const joobleJobs = fetchJoobleJobs(existingLinks, dateMap);
  const seen = new Set();
  const merged = [];

  [...jsearchJobs, ...joobleJobs].forEach(job => {
    if (seen.has(job.link)) return;
    seen.add(job.link);
    merged.push(job);
  });
  Logger.log(`APIs Externas -> JSearch: ${jsearchJobs.length} | Jooble: ${joobleJobs.length} (únicas: ${merged.length}).`);
  return merged;
}
