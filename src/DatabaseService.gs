// ========================================================
// MÓDULO: PERSISTENCIA EN GOOGLE SHEETS (DatabaseService.gs)
// ========================================================

const SHEET_DEFAULT_COLS = {
  fecha: 0, titulo: 1, empresa: 2, modalidad: 3, ubicacion: 4,
  requisitos: 5, enlace: 6, idioma: 7, categoria: 8, vistas: 9, fechaReporte: 10
};

/**
 * Detecta las posiciones reales de cada columna leyendo los encabezados de la fila 1 del Sheet.
 */
function resolveSheetColumnMap(headerRow) {
  const map = { ...SHEET_DEFAULT_COLS };
  if (!Array.isArray(headerRow)) return map;
  headerRow.forEach((h, i) => {
    const k = normalizeText(String(h || '')).trim();
    if (!k) return;
    if (k.includes('reporte')) map.fechaReporte = i;
    else if (k.includes('fecha')) map.fecha = i;
    else if (k.includes('puesto') || k.includes('titulo')) map.titulo = i;
    else if (k.includes('empresa') || k.includes('compania')) map.empresa = i;
    else if (k.includes('modalidad')) map.modalidad = i;
    else if (k.includes('ubicacion')) map.ubicacion = i;
    else if (k.includes('requisito') || k.includes('descripcion')) map.requisitos = i;
    else if (k.includes('enlace') || k.includes('link') || k.includes('url')) map.enlace = i;
    else if (k.includes('idioma') || k.includes('lenguaje')) map.idioma = i;
    else if (k.includes('categoria') || k.includes('nicho')) map.categoria = i;
    else if (k.includes('vista')) map.vistas = i;
  });
  return map;
}

/**
 * Obtiene el mapa de columnas y total de columnas activas de una hoja de cálculo.
 */
function getSheetColInfo(sheet) {
  if (!sheet || typeof sheet.getLastColumn !== 'function') return { colMap: SHEET_DEFAULT_COLS, width: 11 };
  const width = Math.max(sheet.getLastColumn(), 11);
  const headers = sheet.getRange(1, 1, 1, width).getValues()[0];
  return { colMap: resolveSheetColumnMap(headers), width };
}

/**
 * Construye una fila alineada exactamente al orden real de columnas en el Sheet.
 */
function placeFieldsInRow(fields, colMap, baseRow, width) {
  const c = colMap || SHEET_DEFAULT_COLS;
  const out = Array.isArray(baseRow) ? [...baseRow] : new Array(width || 11).fill('');
  while (out.length < (width || 11)) out.push('');
  Object.keys(fields).forEach(k => { if (c[k] >= 0) out[c[k]] = fields[k]; });
  return out;
}

/**
 * Obtiene el conjunto de URLs ya registradas en la hoja para evitar duplicados.
 */
function getRegisteredLinks() {
  const links = new Set();
  try {
    const sheet = getTargetSheet();
    const lastRow = sheet ? sheet.getLastRow() : 0;
    if (lastRow > 1) {
      const { colMap } = getSheetColInfo(sheet);
      const data = sheet.getRange(2, colMap.enlace + 1, lastRow - 1, 1).getValues();
      data.forEach(r => { if (r[0]) links.add(String(r[0]).trim()); });
    }
  } catch (e) {
    Logger.log("Aviso al leer enlaces registrados: " + e.message);
  }
  return links;
}

/**
 * Inserta las vacantes curadas en la base de datos respetando el orden de columnas del Sheet.
 */
function saveCuratedJobs(curatedJobs, dateMap) {
  if (!curatedJobs || curatedJobs.length === 0) return 0;
  const sheet = getTargetSheet();
  if (!sheet) return 0;
  ensureTrackingHeaders(sheet);
  const { colMap, width } = getSheetColInfo(sheet);
  const today = Utilities.formatDate(new Date(), "GMT-6", "yyyy-MM-dd");
  const rows = [];

  curatedJobs.forEach(job => {
    const sanitized = sanitizeJobRow(job, dateMap, today, colMap, width);
    if (sanitized) rows.push(sanitized);
  });

  if (rows.length === 0) return 0;
  sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, width).setValues(rows);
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
 * Sanea y auto-corrige los campos de una vacante antes de guardarla en el Sheet.
 */
function sanitizeJobRow(job, dateMap, today, colMap, width) {
  let link = String(job.enlace || '').trim();
  let reqs = String(job.requisitos || '').trim();
  const loc = String(job.ubicacion || 'Global').trim();
  const title = String(job.titulo || '').trim();
  if (!/^https?:\/\//i.test(link) && /^https?:\/\//i.test(reqs)) { link = reqs; reqs = loc.length > 25 ? loc : ''; }
  if (!/^https?:\/\//i.test(link) && !/^mailto:/i.test(link)) return null;
  if (isExcludedRole(title, reqs, loc, link)) return null;
  const mod = normalizeModality(job.modalidad, title, reqs, loc, link);
  if (!mod) return null;

  reqs = cleanSyntheticReqs(reqs, true);
  if (/^https?:\/\//i.test(reqs) || !reqs) return null;
  const cleanLoc = stripSyntheticRemoteText(loc).replace(/\s*\/\s*remoto/gi, '').trim() || 'Global';
  const safeLoc = (cleanLoc.length > 30 || cleanLoc.toLowerCase().includes("vacante")) ? "Global" : cleanLoc;
  return placeFieldsInRow({
    fecha: parseYmdDate(dateMap.get(link) || job.fecha) || today, titulo: title, empresa: String(job.empresa || '').trim(),
    modalidad: mod, ubicacion: safeLoc, requisitos: reqs, enlace: link,
    idioma: job.idioma || detectLanguage(title, link, ""), categoria: job.categoria || detectCategory(title, reqs),
    vistas: 0, fechaReporte: ""
  }, colMap, null, width || 11);
}

/**
 * Normaliza y sanea filas existentes sin eliminar registros históricos ni caducados en el portal.
 */
function sanitizeExistingRow(row, colMap) {
  const c = colMap || SHEET_DEFAULT_COLS;
  const title = String(row[c.titulo] || '').trim();
  const link = String(row[c.enlace] || '').trim();
  let reqs = String(row[c.requisitos] || '').trim();
  const loc = String(row[c.ubicacion] || '').trim();
  if (!title && !link) return null;
  const modNorm = normalizeText(row[c.modalidad] || "");
  if (modNorm.includes("presencial") || modNorm.includes("hibrid") || isExcludedRole(title, reqs, loc, link)) return null;
  if (!/^https?:\/\//i.test(link) && /^https?:\/\//i.test(reqs)) return null;
  if (!isConfirmedRemote(title, reqs, loc, link)) return null;
  let cleanLoc = stripSyntheticRemoteText(loc).replace(/\s*\/\s*remoto/gi, '').trim() || 'Global';
  if (cleanLoc.length > 30 || cleanLoc.toLowerCase().includes("vacante") || cleanLoc.toLowerCase().includes("himalayas")) cleanLoc = "Global";
  reqs = cleanSyntheticReqs(reqs, true);
  if (/^https?:\/\//i.test(reqs) || !reqs) return null;
  const rawCat = String(row[c.categoria] || detectCategory(title, reqs)).trim();
  const reportDate = row[c.fechaReporte];
  return placeFieldsInRow({
    fecha: parseYmdDate(row[c.fecha]) || Utilities.formatDate(new Date(), "GMT-6", "yyyy-MM-dd"),
    titulo: title, empresa: String(row[c.empresa] || '').trim(), modalidad: "Remoto", ubicacion: cleanLoc,
    requisitos: reqs, enlace: link, idioma: resolvePortalLanguage(title, link, row[c.idioma]),
    categoria: rawCat === 'General / Remoto' ? 'General' : rawCat,
    vistas: Math.max(0, parseInt(row[c.vistas] || 0, 10) || 0),
    fechaReporte: reportDate instanceof Date ? reportDate.toISOString() : String(reportDate || '').trim()
  }, c, row, row.length);
}

/**
 * Revisa, normaliza y conserva todas las filas históricas en la hoja de cálculo.
 */
function cleanCorruptedRows() {
  const sheet = getTargetSheet();
  const lastRow = sheet ? sheet.getLastRow() : 0;
  if (lastRow <= 1) return;
  ensureTrackingHeaders(sheet);
  const { colMap, width } = getSheetColInfo(sheet);
  const data = sheet.getRange(2, 1, lastRow - 1, width).getValues();
  const cleanRows = data.map(row => sanitizeExistingRow(row, colMap)).filter(Boolean);

  sheet.getRange(2, 1, lastRow - 1, width).clearContent();
  if (cleanRows.length > 0) sheet.getRange(2, 1, cleanRows.length, width).setValues(cleanRows);
  Logger.log(`Consolidación terminada: ${cleanRows.length} vacantes preservadas y sincronizadas.`);
}

/**
 * Asegura los encabezados Vistas y Fecha Reporte sin sobrescribir columnas ya usadas.
 */
function ensureTrackingHeaders(sheet) {
  if (!sheet) return;
  const { colMap } = getSheetColInfo(sheet);
  if (typeof sheet.getLastColumn !== 'function') {
    const headers = sheet.getRange(1, 10, 1, 2).getValues()[0];
    if (!String(headers[0] || '').trim()) sheet.getRange(1, 10).setValue('Vistas');
    if (!String(headers[1] || '').trim()) sheet.getRange(1, 11).setValue('Fecha Reporte');
    return;
  }
  const hVistas = sheet.getRange(1, colMap.vistas + 1).getValue();
  const hRep = sheet.getRange(1, colMap.fechaReporte + 1).getValue();
  if (!String(hVistas || '').trim()) sheet.getRange(1, colMap.vistas + 1).setValue('Vistas');
  if (!String(hRep || '').trim()) sheet.getRange(1, colMap.fechaReporte + 1).setValue('Fecha Reporte');
}

/**
 * Localiza el número de fila (base 1) de una vacante por su URL.
 */
function findJobRowByLink(sheet, link, colMap) {
  const lastRow = sheet ? sheet.getLastRow() : 0;
  if (lastRow <= 1 || !link) return -1;
  const enlaceCol = (colMap ? colMap.enlace : SHEET_DEFAULT_COLS.enlace) + 1;
  const urls = sheet.getRange(2, enlaceCol, lastRow - 1, 1).getValues();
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
    const { colMap } = getSheetColInfo(sheet);
    const rowNum = findJobRowByLink(sheet, link, colMap);
    if (rowNum < 2) return { ok: false };
    ensureTrackingHeaders(sheet);
    if (mode === 'view') {
      const nextViews = Math.max(0, parseInt(sheet.getRange(rowNum, colMap.vistas + 1).getValue() || 0, 10) || 0) + 1;
      sheet.getRange(rowNum, colMap.vistas + 1).setValue(nextViews);
      return { ok: true, vistas: nextViews };
    }
    const existingReport = String(sheet.getRange(rowNum, colMap.fechaReporte + 1).getValue() || '').trim();
    if (existingReport) return { ok: true, alreadyReported: true, fechaReporte: existingReport };
    const nowIso = new Date().toISOString();
    sheet.getRange(rowNum, colMap.fechaReporte + 1).setValue(nowIso);
    return { ok: true, alreadyReported: false, fechaReporte: nowIso };
  } catch (e) {
    Logger.log(`Aviso al actualizar métrica (${mode}): ${e.message}`);
    return { ok: false };
  } finally {
    if (lock) lock.releaseLock();
  }
}

/**
 * Reclasifica el idioma de las vacantes existentes usando su columna real en el Sheet.
 */
function reclasificarIdiomasBaseDeDatos() {
  const sheet = getTargetSheet();
  const lastRow = sheet ? sheet.getLastRow() : 0;
  if (lastRow <= 1) return { total: 0, espanol: 0, ingles: 0 };
  const { colMap, width } = getSheetColInfo(sheet);
  const data = sheet.getRange(2, 1, lastRow - 1, width).getValues();
  let countEs = 0;
  let countEn = 0;

  const updatedLangs = data.map(row => {
    const lang = resolvePortalLanguage(String(row[colMap.titulo] || ''), String(row[colMap.enlace] || ''), row[colMap.idioma]);
    if (lang === "Español") countEs++; else countEn++;
    return [lang];
  });

  sheet.getRange(2, colMap.idioma + 1, updatedLangs.length, 1).setValues(updatedLangs);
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
