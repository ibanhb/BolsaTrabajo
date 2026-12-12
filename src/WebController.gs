// ========================================================
// MÓDULO: CONTROLADOR WEB Y PORTAL (WebController.gs)
// ========================================================

/**
 * Punto de entrada HTTP para la aplicación web incrustada en Google Sites.
 */
function doGet() {
  const totalVisitas = recordPageView();
  const portalData = getPortalData(totalVisitas);
  const htmlTemplate = renderPortalHtml(portalData);

  return HtmlService.createHtmlOutput(htmlTemplate)
    .setTitle('Portal de Vacantes Remotas')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * Respeta la declaración explícita de idioma del Sheet o infiere automáticamente si falta.
 */
function resolvePortalLanguage(title, link, rawLang) {
  const raw = String(rawLang || '').trim();
  const norm = normalizeText(raw);
  if (norm.includes('espanol') || norm === 'es' || norm === 'spanish') return 'Español';
  if (norm.includes('ingles') || norm === 'en' || norm === 'english') return 'Inglés';
  if (norm === 'otro' || norm === 'otros' || norm === 'other') return 'Otro';
  return detectLanguage(title, link, "");
}

/**
 * Repara campos desfasados cuando una URL aparece en Descripción/Requisitos o falta enlace válido.
 */
function normalizePortalFields(row, c) {
  let rawLoc = String(row[c.ubicacion] || '').trim();
  let reqs = String(row[c.requisitos] || '').trim();
  let link = String(row[c.enlace] || '').trim();
  if (/^https?:\/\//i.test(reqs)) {
    if (!/^https?:\/\//i.test(link)) link = reqs;
    reqs = rawLoc && !/^https?:\/\//i.test(rawLoc) ? rawLoc : '';
    rawLoc = 'Global';
  }
  if (!reqs || /^https?:\/\//i.test(reqs) || !/^https?:\/\//i.test(link)) return null;
  return { rawLoc, reqs, link };
}

/**
 * Mapea y valida una fila individual leída de la hoja de cálculo según sus encabezados reales.
 */
function buildPortalRow(row, colMap) {
  const c = colMap || SHEET_DEFAULT_COLS;
  const title = String(row[c.titulo] || '').trim();
  const mod = String(row[c.modalidad] || '').trim().toLowerCase();
  const norm = normalizePortalFields(row, c);
  if (!title || !norm || isExcludedRole(title, norm.reqs, norm.rawLoc, norm.link)) return null;
  if (mod.includes("presencial") || mod.includes("hibrid") || isReportExpired(row[c.fechaReporte])) return null;

  const dateStr = parseYmdDate(row[c.fecha]);
  const remoteOk = isConfirmedRemote(title, norm.reqs, norm.rawLoc, norm.link) || (isExplicitlyRemote(mod) && !isSyntheticPlaceholder(norm.reqs));
  if (!isRecentDate(dateStr, DIAS_MAXIMOS_PORTAL) || !remoteOk) return null;

  const lang = resolvePortalLanguage(title, norm.link, row[c.idioma]);
  const rawCat = String(row[c.categoria] || detectCategory(title, norm.reqs)).trim();
  let cleanLoc = stripSyntheticRemoteText(norm.rawLoc).replace(/\s*\/\s*remoto/gi, '').replace(/^(?:remoto|remote)$/i, '').trim() || 'Global';
  if (cleanLoc.length > 35) cleanLoc = 'Global';
  return {
    fecha: dateStr, titulo: title, empresa: String(row[c.empresa] || 'Empresa').trim(),
    modalidad: "Remoto", ubicacion: cleanLoc,
    requisitos: cleanSyntheticReqs(norm.reqs, true).replace(/\s+/g, ' ').trim(), enlace: norm.link, idioma: lang,
    categoria: rawCat === 'General / Remoto' ? 'General' : rawCat,
    vistas: Math.max(0, parseInt(row[c.vistas] || 0, 10) || 0),
    reportada: Boolean(row[c.fechaReporte] && String(row[c.fechaReporte]).trim())
  };
}

/**
 * Incrementa en Google Sheets el contador de vistas/aperturas de una vacante.
 */
function registrarVistaVacante(enlace) {
  if (!enlace) return { ok: false };
  return updateJobMetric(String(enlace).trim(), 'view');
}

/**
 * Registra el reporte único (pulgar abajo) de una vacante para ocultarla tras 1 día.
 */
function reportarVacanteCaducada(enlace) {
  if (!enlace) return { ok: false };
  return updateJobMetric(String(enlace).trim(), 'report');
}

/**
 * Mapea, ordena y agrupa empresas/nichos de las filas del Sheet según el mapa de columnas dado.
 */
function mapPortalRows(rows, colMap) {
  const vacantes = [];
  const empresasSet = new Set();
  const categoriasSet = new Set();

  rows.forEach(row => {
    const job = buildPortalRow(row, colMap);
    if (!job) return;
    if (job.empresa && job.empresa !== "Empresa") empresasSet.add(job.empresa);
    if (job.categoria) categoriasSet.add(job.categoria);
    vacantes.push(job);
  });

  const prio = lang => (lang === 'Español' ? 0 : (lang === 'Inglés' ? 1 : 2));
  vacantes.sort((a, b) => prio(a.idioma) - prio(b.idioma) || b.fecha.localeCompare(a.fecha));
  return { vacantes, empresas: Array.from(empresasSet).sort(), categorias: Array.from(categoriasSet).sort() };
}

/**
 * Extrae y ordena las vacantes activas usando encabezados reales con respaldo seguro a índices estándar.
 */
function getPortalData(totalVisitas) {
  const sheet = getTargetSheet();
  if (!sheet) return { vacantes: [], empresas: [], categorias: [], totalVisitas: 1 };
  const values = sheet.getDataRange().getValues();
  if (!values || values.length <= 1) return { vacantes: [], empresas: [], categorias: [], totalVisitas: 1 };

  const sampleRows = [...values.slice(1, 4), ...values.slice(-5)];
  const colMap = resolveSheetColumnMap(values[0], sampleRows);
  const rows = values.slice(1).reverse();
  let res = mapPortalRows(rows, colMap);
  if (res.vacantes.length === 0) {
    res = mapPortalRows(rows, { ...SHEET_DEFAULT_COLS, idioma: colMap.idioma, categoria: colMap.categoria });
  }
  return { ...res, totalVisitas: totalVisitas || 1 };
}
