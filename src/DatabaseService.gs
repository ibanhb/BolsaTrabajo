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
  ensureTrackingHeaders(sheet);
  const today = Utilities.formatDate(new Date(), "GMT-6", "yyyy-MM-dd");
  const rows = [];

  curatedJobs.forEach(job => {
    const sanitized = sanitizeJobRow(job, dateMap, today);
    if (sanitized) rows.push(sanitized);
  });

  if (rows.length === 0) return 0;
  const startRow = sheet.getLastRow() + 1;
  sheet.getRange(startRow, 1, rows.length, 11).setValues(rows);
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
  return [date, title, company, mod, loc, reqs, link, lang, rawCat, 0, ""];
}

/**
 * Normaliza y depura filas históricas: conserva únicamente vacantes 100% remotas globales.
 */
function sanitizeExistingRow(row) {
  let [date, title, company, mod, loc, reqs, link, lang, cat, vistas, reportDate] = row;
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
  if (isReportExpired(reportDate) && !isRecentDate(safeDate, DIAS_MAXIMOS_FEEDS)) return null;
  const rawCat = cat || detectCategory(title, reqs);
  const safeCat = rawCat === 'General / Remoto' ? 'General' : rawCat;
  const safeReport = reportDate instanceof Date ? reportDate.toISOString() : String(reportDate || '').trim();
  return [safeDate, title, company, "Remoto", loc, reqs, link, detectLanguage(title, link, ""), safeCat, Math.max(0, parseInt(vistas || 0, 10) || 0), safeReport];
}

/**
 * Revisa, normaliza y conserva todas las filas históricas en la hoja de cálculo.
 */
function cleanCorruptedRows() {
  const sheet = getTargetSheet();
  const lastRow = sheet ? sheet.getLastRow() : 0;
  if (lastRow <= 1) return;
  ensureTrackingHeaders(sheet);

  const data = sheet.getRange(2, 1, lastRow - 1, Math.max(sheet.getLastColumn(), 11)).getValues();
  const cleanRows = [];
  data.forEach(row => {
    const sanitized = sanitizeExistingRow(row);
    if (sanitized) cleanRows.push(sanitized);
  });

  sheet.getRange(2, 1, lastRow - 1, Math.max(sheet.getLastColumn(), 11)).clearContent();
  if (cleanRows.length > 0) sheet.getRange(2, 1, cleanRows.length, 11).setValues(cleanRows);
  Logger.log(`Consolidación terminada: ${cleanRows.length} vacantes preservadas y sincronizadas.`);
}

/**
 * Asegura los encabezados Vistas (J1) y Fecha Reporte (K1) si aún no existen.
 */
function ensureTrackingHeaders(sheet) {
  if (!sheet) return;
  const headers = sheet.getRange(1, 10, 1, 2).getValues()[0];
  if (!String(headers[0] || '').trim()) sheet.getRange(1, 10).setValue('Vistas');
  if (!String(headers[1] || '').trim()) sheet.getRange(1, 11).setValue('Fecha Reporte');
}

/**
 * Localiza el número de fila (base 1) de una vacante por su URL en columna G.
 */
function findJobRowByLink(sheet, link) {
  const lastRow = sheet ? sheet.getLastRow() : 0;
  if (lastRow <= 1 || !link) return -1;
  const urls = sheet.getRange(2, 7, lastRow - 1, 1).getValues();
  for (let i = 0; i < urls.length; i++) {
    if (String(urls[i][0] || '').trim() === link) return i + 2;
  }
  return -1;
}

/**
 * Actualiza de forma atómica el contador de vistas o el marcador de reporte único en Sheets.
 */
function updateJobMetric(link, mode) {
  const lock = typeof LockService !== 'undefined' ? LockService.getScriptLock() : null;
  if (lock && !lock.tryLock(4000)) return { ok: false };
  try {
    const sheet = getTargetSheet();
    const rowNum = findJobRowByLink(sheet, link);
    if (rowNum < 2) return { ok: false };
    ensureTrackingHeaders(sheet);
    if (mode === 'view') {
      const nextViews = Math.max(0, parseInt(sheet.getRange(rowNum, 10).getValue() || 0, 10) || 0) + 1;
      sheet.getRange(rowNum, 10).setValue(nextViews);
      return { ok: true, vistas: nextViews };
    }
    const existingReport = String(sheet.getRange(rowNum, 11).getValue() || '').trim();
    if (existingReport) return { ok: true, alreadyReported: true, fechaReporte: existingReport };
    const nowIso = new Date().toISOString();
    sheet.getRange(rowNum, 11).setValue(nowIso);
    return { ok: true, alreadyReported: false, fechaReporte: nowIso };
  } catch (e) {
    Logger.log(`Aviso al actualizar métrica (${mode}): ${e.message}`);
    return { ok: false };
  } finally {
    if (lock) lock.releaseLock();
  }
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
