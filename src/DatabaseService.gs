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
  const today = Utilities.formatDate(new Date(), "GMT-6", "yyyy-MM-dd");
  const rows = [];

  curatedJobs.forEach(job => {
    const sanitized = sanitizeJobRow(job, dateMap, today);
    if (sanitized) rows.push(sanitized);
  });

  if (rows.length === 0) return 0;
  const startRow = sheet.getLastRow() + 1;
  sheet.getRange(startRow, 1, rows.length, 9).setValues(rows);
  Logger.log(`Se insertaron ${rows.length} nuevas vacantes en la hoja.`);
  return rows.length;
}

/**
 * Normaliza la modalidad: rechaza presenciales (null), marca "Remoto" solo con indicios reales, o deja vacío ("").
 */
function normalizeModality(rawMod, title, reqs, loc) {
  const m = normalizeText(rawMod || "").trim();
  if (m.includes("presencial") || m.includes("hibrid") || m.includes("hybrid") || m.includes("sitio")) return null;
  if (hasRemoteIndications(title, reqs, loc) || isExplicitlyRemote(m)) return "Remoto";
  return "";
}

/**
 * Sanea y auto-corrige los campos de una vacante antes de guardarla.
 */
function sanitizeJobRow(job, dateMap, today) {
  let link = String(job.enlace || '').trim();
  let reqs = String(job.requisitos || '').trim();
  let loc = String(job.ubicacion || 'LATAM').trim();
  const title = String(job.titulo || '').trim();
  const company = String(job.empresa || '').trim();

  if (!/^https?:\/\//i.test(link) && /^https?:\/\//i.test(reqs)) {
    const tempUrl = reqs;
    reqs = loc.length > 25 ? loc : `Oportunidad laboral en ${company || 'empresa destacada'}.`;
    link = tempUrl;
  }
  if (!/^https?:\/\//i.test(link) && !/^mailto:/i.test(link)) return null;
  const mod = normalizeModality(job.modalidad, title, reqs, loc);
  if (mod === null || isPresentialJob(title, reqs)) return null;

  if (!mod) loc = loc.replace(/\s*\/\s*remoto/gi, '').trim() || "LATAM";
  if (loc.length > 30 || loc.toLowerCase().includes("vacante")) loc = mod ? "LATAM / Remoto" : "LATAM";
  reqs = cleanSyntheticReqs(reqs, Boolean(mod));
  if (/^https?:\/\//i.test(reqs) || !reqs) reqs = `Oportunidad en ${company}. Revisa los detalles en el enlace.`;

  const date = parseYmdDate(dateMap.get(link) || job.fecha) || today;
  const lang = job.idioma || detectLanguage(title, link, "");
  const rawCat = job.categoria || detectCategory(title, reqs);
  return [date, title, company, mod, loc, reqs, link, lang, mod ? rawCat : (rawCat === 'General / Remoto' ? 'General' : rawCat)];
}

/**
 * Normaliza y repara filas históricas en la base de datos sin eliminar ninguna vacante válida.
 */
function sanitizeExistingRow(row) {
  let [date, title, company, mod, loc, reqs, link, lang, cat] = row;
  title = String(title || '').trim();
  company = String(company || '').trim();
  link = String(link || '').trim();
  reqs = String(reqs || '').trim();
  loc = String(loc || 'LATAM').trim();

  if (!title && !link) return null;
  const modNorm = normalizeText(mod || "");
  if (modNorm.includes("presencial") || modNorm.includes("hibrid") || isExcludedRole(title, reqs)) return null;

  if (!/^https?:\/\//i.test(link) && /^https?:\/\//i.test(reqs)) {
    link = reqs;
    reqs = `Oportunidad para ${title} en ${company || 'empresa destacada'}. Consulta los detalles en el enlace oficial.`;
    loc = "LATAM";
  }

  const safeMod = hasRemoteIndications(title, reqs, loc) ? "Remoto" : "";
  if (!safeMod) loc = loc.replace(/\s*\/\s*remoto/gi, '').trim() || "LATAM";
  if (loc.length > 30 || loc.toLowerCase().includes("vacante") || loc.toLowerCase().includes("himalayas")) loc = safeMod ? "LATAM / Remoto" : "LATAM";
  reqs = cleanSyntheticReqs(reqs, Boolean(safeMod));
  if (/^https?:\/\//i.test(reqs) || !reqs) reqs = `Oportunidad en ${company || 'empresa destacada'}. Revisa los requisitos en el enlace.`;

  const safeDate = parseYmdDate(date) || Utilities.formatDate(new Date(), "GMT-6", "yyyy-MM-dd");
  const rawCat = cat || detectCategory(title, reqs);
  const safeCat = safeMod ? rawCat : (rawCat === 'General / Remoto' ? 'General' : rawCat);
  return [safeDate, title, company, safeMod, loc, reqs, link, detectLanguage(title, link, ""), safeCat];
}

/**
 * Revisa, normaliza y conserva todas las filas históricas en la hoja de cálculo.
 */
function cleanCorruptedRows() {
  const sheet = getTargetSheet();
  const lastRow = sheet ? sheet.getLastRow() : 0;
  if (lastRow <= 1) return;

  const data = sheet.getRange(2, 1, lastRow - 1, Math.max(sheet.getLastColumn(), 9)).getValues();
  const cleanRows = [];

  data.forEach(row => {
    const sanitized = sanitizeExistingRow(row);
    if (sanitized) cleanRows.push(sanitized);
  });

  sheet.getRange(2, 1, lastRow - 1, 9).clearContent();
  if (cleanRows.length > 0) sheet.getRange(2, 1, cleanRows.length, 9).setValues(cleanRows);
  Logger.log(`Consolidación terminada: ${cleanRows.length} vacantes preservadas y sincronizadas.`);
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
