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
 * Resuelve y valida el idioma para renderizado en el portal.
 */
function resolvePortalLanguage(title, link, rawLang) {
  let lang = String(rawLang || '').trim();
  if (!lang || lang === "Otro" || (lang === "Español" && isEnglishDomain(link) && !hasSpanishTitleMarkers(title))) {
    lang = detectLanguage(title, link, "");
  }
  return lang === "Inglés" ? "Inglés" : (lang === "Otro" ? null : "Español");
}

/**
 * Mapea y valida una fila individual leída de la hoja de cálculo.
 */
function buildPortalRow(row) {
  const title = String(row[1] || '').trim();
  const mod = String(row[3] || '').trim().toLowerCase();
  if (!title || isForeignLanguage(title, row[5])) return null;
  if (mod.includes("presencial") || mod.includes("hibrid") || isPresentialJob(title, row[5])) return null;

  const dateStr = parseYmdDate(row[0]);
  if (!isRecentDate(dateStr, DIAS_MAXIMOS_PORTAL)) return null;

  const link = String(row[6] || '').trim();
  const lang = resolvePortalLanguage(title, link, row[7]);
  if (!lang) return null;

  const rawLoc = String(row[4] || 'LATAM').trim();
  const isRemote = hasRemoteIndications(title, row[5], rawLoc);
  const rawCat = String(row[8] || detectCategory(title, row[5])).trim();

  return {
    fecha: dateStr,
    titulo: title,
    empresa: String(row[2] || 'Empresa').trim(),
    modalidad: isRemote ? "Remoto" : "",
    ubicacion: isRemote ? rawLoc : (rawLoc.replace(/\s*\/\s*remoto/gi, '').trim() || 'LATAM'),
    requisitos: cleanSyntheticReqs(row[5], isRemote),
    enlace: link,
    idioma: lang,
    categoria: isRemote ? rawCat : (rawCat === 'General / Remoto' ? 'General' : rawCat)
  };
}

/**
 * Extrae y enriquece las vacantes activas y listas de filtros únicos para el frontend.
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

  vacantes.sort((a, b) => b.fecha.localeCompare(a.fecha));
  return {
    vacantes,
    empresas: Array.from(empresasSet).sort(),
    categorias: Array.from(categoriasSet).sort(),
    totalVisitas: totalVisitas || 1
  };
}
