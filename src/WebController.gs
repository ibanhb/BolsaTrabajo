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
 * Resuelve y valida el idioma para renderizado en el portal (prioriza Español, admite Inglés u Otro).
 */
function resolvePortalLanguage(title, link, rawLang) {
  let lang = String(rawLang || '').trim();
  const norm = normalizeText(lang);
  if (norm === 'espanol' || norm === 'es') lang = 'Español';
  else if (norm === 'ingles' || norm === 'en') lang = 'Inglés';
  if (!lang || (lang === "Español" && isEnglishDomain(link) && !hasSpanishTitleMarkers(title))) {
    lang = detectLanguage(title, link, "");
  }
  if (lang === "Español" || lang === "Inglés") return lang;
  return "Otro";
}

/**
 * Mapea y valida una fila individual leída de la hoja de cálculo.
 */
function buildPortalRow(row) {
  const title = String(row[1] || '').trim();
  const mod = String(row[3] || '').trim().toLowerCase();
  const rawLoc = String(row[4] || '').trim();
  const link = String(row[6] || '').trim();
  if (!title || isExcludedRole(title, row[5], rawLoc, link)) return null;
  if (mod.includes("presencial") || mod.includes("hibrid") || isReportExpired(row[10])) return null;

  const dateStr = parseYmdDate(row[0]);
  if (!isRecentDate(dateStr, DIAS_MAXIMOS_PORTAL) || !isConfirmedRemote(title, row[5], rawLoc, link)) return null;

  const lang = resolvePortalLanguage(title, link, row[7]);
  const rawCat = String(row[8] || detectCategory(title, row[5])).trim();
  return {
    fecha: dateStr, titulo: title, empresa: String(row[2] || 'Empresa').trim(),
    modalidad: "Remoto", ubicacion: stripSyntheticRemoteText(rawLoc).replace(/\s*\/\s*remoto/gi, '').trim() || 'Global',
    requisitos: cleanSyntheticReqs(row[5], true), enlace: link, idioma: lang,
    categoria: rawCat === 'General / Remoto' ? 'General' : rawCat,
    vistas: Math.max(0, parseInt(row[9] || 0, 10) || 0),
    reportada: Boolean(row[10] && String(row[10]).trim())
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
 * Extrae y ordena las vacantes globales activas priorizando Español y fechas más recientes.
 */
function getPortalData(totalVisitas) {
  const sheet = getTargetSheet();
  if (!sheet) return { vacantes: [], empresas: [], categorias: [], totalVisitas: 1 };

  const data = sheet.getDataRange().getValues().slice(1).reverse();
  const vacantes = [];
  const empresasSet = new Set();
  const categoriasSet = new Set();

  data.forEach(row => {
    const job = buildPortalRow(row);
    if (!job) return;
    if (job.empresa && job.empresa !== "Empresa") empresasSet.add(job.empresa);
    if (job.categoria) categoriasSet.add(job.categoria);
    vacantes.push(job);
  });

  const prio = lang => (lang === 'Español' ? 0 : (lang === 'Inglés' ? 1 : 2));
  vacantes.sort((a, b) => prio(a.idioma) - prio(b.idioma) || b.fecha.localeCompare(a.fecha));
  return {
    vacantes, empresas: Array.from(empresasSet).sort(),
    categorias: Array.from(categoriasSet).sort(), totalVisitas: totalVisitas || 1
  };
}
