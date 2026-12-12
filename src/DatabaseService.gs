// ========================================================
// MÓDULO: PERSISTENCIA EN GOOGLE SHEETS (DatabaseService.gs)
// ========================================================

const SHEET_DEFAULT_COLS = {
  fecha: 0, titulo: 1, empresa: 2, modalidad: 3, ubicacion: 4,
  requisitos: 5, enlace: 6, idioma: 7, categoria: 8, vistas: 9, fechaReporte: 10
};

/**
 * Clasifica un texto de encabezado en su campo lógico evitando colisiones de subcadenas.
 */
function detectHeaderField(k) {
  if (!k) return '';
  if (k.includes('reporte') || k.includes('reportado')) return 'fechaReporte';
  if (k.includes('vista') && !k.includes('entrevista')) return 'vistas';
  if (k.includes('idioma') || k.includes('lenguaje') || k === 'language') return 'idioma';
  if (k.includes('categoria') || k.includes('nicho')) return 'categoria';
  if (k.includes('enlace') || k.includes('link') || k === 'url') return 'enlace';
  if (k.includes('requisito') || k.includes('descripcion')) return 'requisitos';
  if (k === 'modalidad' || (k.includes('modalidad') && !k.includes('ubicacion'))) return 'modalidad';
  if (k.includes('ubicacion')) return 'ubicacion';
  if (k.includes('empresa') || k.includes('compania')) return 'empresa';
  if (k === 'puesto' || k === 'titulo' || k.startsWith('puesto') || k.startsWith('titulo')) return 'titulo';
  if (k === 'fecha' || k.startsWith('fecha')) return 'fecha';
  return '';
}

/**
 * Asigna columnas 1-a-1 por encabezado cuando la hoja no usa la distribución estándar 0..6.
 */
function mapByHeadersStrict(headerRow) {
  const map = { ...SHEET_DEFAULT_COLS };
  const matched = {};
  const usedCols = new Set();

  headerRow.forEach((h, i) => {
    const field = detectHeaderField(normalizeText(String(h || '')).trim());
    if (field && !(field in matched) && !usedCols.has(i)) {
      matched[field] = i;
      usedCols.add(i);
    }
  });
  Object.keys(map).forEach(f => {
    if (f in matched) map[f] = matched[f];
    else if (usedCols.has(map[f])) map[f] = -1;
  });
  return map;
}

/**
 * Resuelve columnas: fija 0..6 si col G contiene URLs reales y lee Idioma/Nicho/Tracking desde col >=7.
 */
function resolveSheetColumnMap(headerRow, sampleRows) {
  const map = { ...SHEET_DEFAULT_COLS };
  if (!Array.isArray(headerRow)) return map;
  const hasUrlAt6 = Array.isArray(sampleRows) && sampleRows.some(r => /^https?:\/\//i.test(String((r && r[6]) || '').trim()));
  if (!hasUrlAt6) return mapByHeadersStrict(headerRow);

  headerRow.forEach((h, i) => {
    if (i < 7) return;
    const field = detectHeaderField(normalizeText(String(h || '')).trim());
    if (field === 'idioma' || field === 'categoria' || field === 'vistas' || field === 'fechaReporte') map[field] = i;
  });
  return map;
}

/**
 * Obtiene filas de muestra (primeras 3 y últimas 5) para detectar correctamente columnas reales.
 */
function getSheetSampleRows(sheet, lastRow, width) {
  if (!sheet || lastRow <= 1) return [];
  const total = lastRow - 1;
  const top = sheet.getRange(2, 1, Math.min(3, total), width).getValues();
  if (total <= 3) return top;
  const tailCount = Math.min(5, total - 3);
  const tail = sheet.getRange(lastRow - tailCount + 1, 1, tailCount, width).getValues();
  return [...top, ...tail];
}

/**
 * Obtiene el mapa de columnas y total de columnas activas de una hoja de cálculo.
 */
function getSheetColInfo(sheet) {
  if (!sheet || typeof sheet.getLastColumn !== 'function') return { colMap: SHEET_DEFAULT_COLS, width: 11 };
  const width = Math.max(sheet.getLastColumn(), 11);
  const headers = sheet.getRange(1, 1, 1, width).getValues()[0];
  const lastRow = typeof sheet.getLastRow === 'function' ? sheet.getLastRow() : 0;
  const sampleRows = getSheetSampleRows(sheet, lastRow, width);
  return { colMap: resolveSheetColumnMap(headers, sampleRows), width };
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
      if (colMap.enlace >= 0) {
        const data = sheet.getRange(2, colMap.enlace + 1, lastRow - 1, 1).getValues();
        data.forEach(r => { if (r[0]) links.add(String(r[0]).trim()); });
      }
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
 * Revisa, normaliza y conserva filas históricas abortando si se perdería >50% de la hoja.
 */
function cleanCorruptedRows() {
  const sheet = getTargetSheet();
  const lastRow = sheet ? sheet.getLastRow() : 0;
  if (lastRow <= 1) return;
  ensureTrackingHeaders(sheet);
  const { colMap, width } = getSheetColInfo(sheet);
  const data = sheet.getRange(2, 1, lastRow - 1, width).getValues();
  const cleanRows = data.map(row => sanitizeExistingRow(row, colMap)).filter(Boolean);

  if (cleanRows.length < Math.ceil(data.length * 0.5)) {
    Logger.log(`Limpieza abortada por seguridad: conservaría ${cleanRows.length}/${data.length} filas.`);
    return;
  }
  sheet.getRange(2, 1, lastRow - 1, width).clearContent();
  if (cleanRows.length > 0) sheet.getRange(2, 1, cleanRows.length, width).setValues(cleanRows);
  Logger.log(`Consolidación terminada: ${cleanRows.length} vacantes preservadas y sincronizadas.`);
}

/**
 * Asegura los encabezados estándar de tracking y corrige encabezados heredados desfasados en A..G.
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
  const h7 = sheet.getRange(1, 1, 1, 7).getValues()[0];
  if (colMap.enlace === 6 && detectHeaderField(normalizeText(String(h7[5] || '')).trim()) === 'enlace') {
    sheet.getRange(1, 1, 1, 7).setValues([['Fecha', 'Título del Puesto', 'Empresa', 'Modalidad', 'Ubicación', 'Descripción', 'Enlace']]);
  }
  if (colMap.vistas >= 0 && !String(sheet.getRange(1, colMap.vistas + 1).getValue() || '').trim()) {
    sheet.getRange(1, colMap.vistas + 1).setValue('Vistas');
  }
  if (colMap.fechaReporte >= 0 && !String(sheet.getRange(1, colMap.fechaReporte + 1).getValue() || '').trim()) {
    sheet.getRange(1, colMap.fechaReporte + 1).setValue('Fecha Reporte');
  }
}

/**
 * Localiza el número de fila (base 1) de una vacante por su URL.
 */
function findJobRowByLink(sheet, link, colMap) {
  const lastRow = sheet ? sheet.getLastRow() : 0;
  const enlaceIdx = colMap ? colMap.enlace : SHEET_DEFAULT_COLS.enlace;
  if (lastRow <= 1 || !link || enlaceIdx < 0) return -1;
  const urls = sheet.getRange(2, enlaceIdx + 1, lastRow - 1, 1).getValues();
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
      if (colMap.vistas < 0) return { ok: false };
      const nextViews = Math.max(0, parseInt(sheet.getRange(rowNum, colMap.vistas + 1).getValue() || 0, 10) || 0) + 1;
      sheet.getRange(rowNum, colMap.vistas + 1).setValue(nextViews);
      return { ok: true, vistas: nextViews };
    }
    if (colMap.fechaReporte < 0) return { ok: false };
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
  if (colMap.idioma < 0) return { total: 0, espanol: 0, ingles: 0 };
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
 * Obtiene el conjunto de URLs ya registradas en la pestaña Raw_Vacantes para evitar duplicados.
 */
function getRawLinks() {
  const links = new Set();
  try {
    const sheet = typeof getRawSheet === 'function' ? getRawSheet() : null;
    const lastRow = sheet ? sheet.getLastRow() : 0;
    if (lastRow > 1) {
      sheet.getRange(2, 10, lastRow - 1, 1).getValues().forEach(r => {
        if (r[0]) links.add(String(r[0]).trim());
      });
    }
  } catch (e) {
    Logger.log("Aviso al leer enlaces crudos: " + e.message);
  }
  return links;
}

/**
 * Guarda vacantes crudas en Raw_Vacantes sin filtrar por IA ni descartar candidatas tempranas.
 */
function saveRawJobsToStaging(rawJobs) {
  if (!rawJobs || rawJobs.length === 0) return 0;
  const sheet = typeof getRawSheet === 'function' ? getRawSheet() : null;
  if (!sheet) return 0;
  const existing = new Set([...getRegisteredLinks(), ...getRawLinks()]);
  const ingestedAt = Utilities.formatDate(new Date(), "GMT-6", "yyyy-MM-dd HH:mm");
  const rows = [];

  rawJobs.forEach(j => {
    const link = String((j && j.link) || '').trim();
    const title = String((j && j.title) || '').trim();
    if (!link || !title || existing.has(link)) return;
    existing.add(link);
    rows.push([
      String(j.fechaPublicacion || '').trim(), ingestedAt, String(j.source || '').trim(),
      title, String(j.company || '').trim(), String(j.rawModality || j.modalidad || '').trim(),
      String(j.rawLocation || j.location || '').trim(), String(j.description || '').substring(0, 2500),
      String(j.salary || '').trim(), link, 'PENDIENTE', ''
    ]);
  });

  if (rows.length === 0) return 0;
  sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, 12).setValues(rows);
  Logger.log(`ELT Load: ${rows.length} vacantes crudas guardadas en ${RAW_SHEET_NAME}.`);
  return rows.length;
}

/**
 * Evalúa si una fila de Raw_Vacantes es elegible para pasar a enriquecimiento y curación.
 */
function evaluateRawJobEligibility(row, existingLinks) {
  const estado = String(row[10] || '').trim().toUpperCase();
  if (estado && estado !== 'PENDIENTE') return { status: 'SKIP' };
  const link = String(row[9] || '').trim();
  const title = String(row[3] || '').trim();
  if (!link || !title || existingLinks.has(link)) return { status: 'DUPLICADA', reason: 'Ya existe en hoja principal' };
  const fechaPub = String(row[0] || '').trim();
  if (fechaPub && !isRecentDate(fechaPub, DIAS_MAXIMOS_FEEDS)) return { status: 'DESCARTADA', reason: 'Fecha fuera de vigencia' };
  const source = String(row[2] || '').trim();
  const company = String(row[4] || '').trim();
  const rawMod = String(row[5] || '').trim();
  const loc = String(row[6] || '').trim() || 'Global';
  const salary = String(row[8] || '').trim();
  const desc = salary ? `Sueldo: ${salary}. ${String(row[7] || '').trim()}` : String(row[7] || '').trim();
  if (isExcludedRole(title, desc, loc, link)) return { status: 'DESCARTADA', reason: 'Presencial, región cerrada o rol excluido' };
  if (!matchesKeywords(title, desc, loc)) return { status: 'DESCARTADA', reason: 'Fuera de nichos permitidos' };
  if (isForeignLanguage(`${title} ${desc}`)) return { status: 'DESCARTADA', reason: 'Idioma distinto a Español/Inglés' };
  if (desc.length < 25 && !isTrustedRemoteSource(source, link)) return { status: 'DESCARTADA', reason: 'Descripción insuficiente' };
  return {
    status: 'CANDIDATE',
    job: {
      fechaPublicacion: fechaPub, source, title, company, rawModality: rawMod, location: loc,
      description: desc.substring(0, 2200), link, idioma: detectLanguage(title, link, desc),
      worldwideConfirmed: isWorldwideText(`${title} ${desc} ${loc}`) || isTrustedRemoteSource(source, link)
    }
  };
}

/**
 * Lee vacantes PENDIENTE de Raw_Vacantes y clasifica descartes determinísticos vs candidatas.
 */
function getPendingRawJobs(existingLinks) {
  const sheet = typeof getRawSheet === 'function' ? getRawSheet() : null;
  const lastRow = sheet ? sheet.getLastRow() : 0;
  if (!sheet || lastRow <= 1) return { sheet, statusRows: [], candidates: [], updates: new Map(), dateMap: new Map() };
  const data = sheet.getRange(2, 1, lastRow - 1, 12).getValues();
  const statusRows = data.map(r => [r[10] || 'PENDIENTE', r[11] || '']);
  const candidates = [];
  const updates = new Map();
  const dateMap = new Map();

  data.forEach((row, idx) => {
    const evalRes = evaluateRawJobEligibility(row, existingLinks);
    if (evalRes.status === 'CANDIDATE') {
      evalRes.job._rawIdx = idx;
      if (evalRes.job.fechaPublicacion) dateMap.set(evalRes.job.link, evalRes.job.fechaPublicacion);
      candidates.push(evalRes.job);
    } else if (evalRes.status !== 'SKIP') {
      updates.set(idx, [evalRes.status, evalRes.reason]);
    }
  });
  return { sheet, statusRows, candidates, updates, dateMap };
}

/**
 * Persiste en lote los nuevos estados (Estado_ELT y Motivo) en Raw_Vacantes.
 */
function applyRawJobStatuses(sheet, statusRows, updates) {
  if (!sheet || !statusRows || statusRows.length === 0 || !updates || updates.size === 0) return 0;
  updates.forEach((pair, idx) => {
    if (idx >= 0 && idx < statusRows.length) statusRows[idx] = pair;
  });
  sheet.getRange(2, 11, statusRows.length, 2).setValues(statusRows);
  return updates.size;
}

/**
 * Construye una vacante curada con heurística determinística cuando Gemini no responde.
 */
function buildFallbackCuratedJob(job) {
  const cleanDesc = cleanSyntheticReqs(job.description || '', true);
  if (!cleanDesc || cleanDesc.length < 30) return null;
  return {
    fecha: job.fechaPublicacion || '',
    titulo: job.title,
    empresa: job.company || '',
    modalidad: 'Remoto',
    ubicacion: job.location || 'Global',
    requisitos: cleanDesc.substring(0, 600),
    enlace: job.link,
    idioma: job.idioma || detectLanguage(job.title, job.link, cleanDesc),
    categoria: detectCategory(job.title, cleanDesc)
  };
}

/**
 * Incrementa y retorna de forma persistente el contador de vistas.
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
