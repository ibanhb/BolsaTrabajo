// ========================================================
// MÓDULO: SERVICIO DE FEEDS Y APIS EXTERNAS (FeedsService.gs)
// ========================================================

/**
 * Descarga y extrae vacantes crudas desde todos los feeds RSS y APIs JSON en paralelo.
 */
function fetchRawJobsFromFeeds(existingLinks, dateMap) {
  const headers = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" };
  const rssReqs = RSS_FEEDS.map(url => ({ url, muteHttpExceptions: true, headers }));
  const jsonReqs = JSON_FEEDS.map(src => ({ url: src.url, muteHttpExceptions: true, headers }));

  const rssResponses = executeConcurrentRequests(rssReqs, true);
  const jsonResponses = executeConcurrentRequests(jsonReqs, true);
  const jobs = [];

  RSS_FEEDS.forEach((url, i) => {
    const list = parseRssResponse(url, rssResponses[i], existingLinks, dateMap);
    if (list.length > 0) jobs.push(...list);
  });

  JSON_FEEDS.forEach((src, i) => {
    const list = parseJsonResponse(src, jsonResponses[i], existingLinks, dateMap);
    if (list.length > 0) jobs.push(...list);
  });

  return jobs;
}

/**
 * Reintenta un lote pequeño con límite estricto de tiempo para evitar timeouts de Apps Script.
 */
function retryRequestChunk(chunk, startMs) {
  return chunk.map(req => {
    if (Date.now() - startMs > 15000) return null;
    try { return UrlFetchApp.fetch(req.url, req); } catch (err) { return null; }
  });
}

/**
 * Ejecuta peticiones concurrentes en bloques de 5 para aislar fallos sin bloquear por 60s.
 */
function executeConcurrentRequests(requests, allowRetry) {
  if (!requests || requests.length === 0) return [];
  const results = [];
  const startMs = Date.now();

  for (let i = 0; i < requests.length; i += 5) {
    const chunk = requests.slice(i, i + 5);
    try {
      results.push(...UrlFetchApp.fetchAll(chunk));
    } catch (e) {
      Logger.log(`Aviso en bloque de red: ${e.message}`);
      results.push(...(allowRetry === false ? chunk.map(() => null) : retryRequestChunk(chunk, startMs)));
    }
  }
  return results;
}

/**
 * Extrae metadatos regionales o de restricción geográfica en RSS/Atom incluyendo etiquetas con namespace XML.
 */
function extractRssRegionTags(item) {
  const vals = [];
  if (typeof item.getChildren === 'function') {
    item.getChildren().forEach(c => {
      if (/region|location|restriction|country|anywhere/i.test(c.getName() || '')) {
        const txt = String(c.getText() || '').trim();
        if (txt) vals.push(txt);
      }
    });
  }
  return Array.from(new Set(vals)).join(', ');
}

/**
 * Extrae los campos básicos de un nodo de feed RSS o Atom.
 */
function extractRssNodeData(item, isAtom, ns) {
  const region = extractRssRegionTags(item);
  if (isAtom) {
    const titleEl = ns ? item.getChild('title', ns) : item.getChild('title');
    const linkEl = ns ? item.getChild('link', ns) : item.getChild('link');
    const pubEl = ns ? (item.getChild('published', ns) || item.getChild('updated', ns)) : (item.getChild('published') || item.getChild('updated'));
    const descEl = ns ? (item.getChild('summary', ns) || item.getChild('content', ns)) : (item.getChild('summary') || item.getChild('content'));
    const href = linkEl && linkEl.getAttribute('href') ? linkEl.getAttribute('href').getValue() : (linkEl ? linkEl.getText() : '');
    return { title: titleEl ? titleEl.getText() : '', link: href, date: pubEl ? pubEl.getText() : '', desc: descEl ? descEl.getText() : '', region };
  }
  const guid = item.getChild('guid');
  const guidLink = guid && guid.getText().startsWith('http') ? guid.getText() : '';
  return {
    title: item.getChildText('title') || '',
    link: item.getChildText('link') || guidLink,
    date: item.getChildText('pubDate') || item.getChildText('date') || '',
    desc: item.getChildText('description') || '',
    region: region || item.getChildText('region') || item.getChildText('location') || ''
  };
}

/**
 * Procesa un nodo individual de RSS/Atom y genera el objeto de vacante si es válido.
 */
function processSingleRssItem(item, isAtom, ns, existingLinks, dateMap) {
  const data = extractRssNodeData(item, isAtom, ns);
  const link = (data.link || '').trim();
  const fullDesc = data.desc.replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim();
  if (!link || existingLinks.has(link) || isExcludedRole(data.title, fullDesc, data.region, link)) return null;

  const fecha = normalizeDate(data.date);
  if (!isRecentDate(fecha, DIAS_MAXIMOS_FEEDS)) return null;
  if (!isConfirmedRemote(data.title, fullDesc, data.region, link)) return null;

  const ww = isWorldwideText(`${data.region} ${data.title} ${fullDesc}`);
  dateMap.set(link, fecha);
  return {
    title: data.title, link, fechaPublicacion: fecha, modalidad: "Remoto",
    location: ww ? (data.region || 'Global / Remoto') : '',
    worldwideConfirmed: ww,
    description: fullDesc.substring(0, 1800),
    idioma: detectLanguage(data.title, link, fullDesc), source: "RSS"
  };
}

/**
 * Procesa la respuesta de un feed RSS o Atom y extrae vacantes no duplicadas.
 */
function parseRssResponse(urlFeed, response, existingLinks, dateMap) {
  if (!response || response.getResponseCode() !== 200) return [];
  const xmlLimpio = sanitizeXml(response.getContentText());
  if (!xmlLimpio) return [];

  const vacantes = [];
  try {
    const root = XmlService.parse(xmlLimpio).getRootElement();
    const ns = root.getNamespace();
    const isAtom = root.getName().toLowerCase() === 'feed';
    const items = isAtom ? (ns ? root.getChildren('entry', ns) : root.getChildren('entry')) : (root.getChild('channel') ? root.getChild('channel').getChildren('item') : []);

    items.slice(0, 100).forEach(item => {
      const job = processSingleRssItem(item, isAtom, ns, existingLinks, dateMap);
      if (job) vacantes.push(job);
    });
  } catch (e) {
    Logger.log(`Error parseando feed RSS (${urlFeed}): ${e.message}`);
  }
  return vacantes;
}

/**
 * Determina modalidad remota estricta: null si presencial o mixta sin indicio, 'Remoto' si confirmada.
 */
function resolveJsonRemoteModality(job, fuente, title, fullDesc, loc) {
  const attrs = job.attributes || {};
  if (job.remote === false || attrs.remote === false) return null;
  if (attrs.remote_modality === 'no_remote' || attrs.remote_modality === 'hybrid' || attrs.remote_modality === 'remote_local') return null;
  if (isPresentialJob(title, `${fullDesc} ${loc}`)) return null;

  const apiRemote = job.remote === true || attrs.remote === true || attrs.remote_modality === 'fully_remote';
  if (apiRemote || hasRemoteIndications(title, fullDesc, loc) || isTrustedRemoteSource(fuente.name, '')) return 'Remoto';
  return null;
}

/**
 * Mapea un elemento individual de un endpoint JSON a una vacante estandarizada.
 */
function mapSingleJsonJob(job, fuente, existingLinks, dateMap) {
  const link = String(job.url || (job.links && job.links.public_url) || '').trim();
  const title = String(job.title || job.position || (job.attributes && job.attributes.title) || '');
  const rawDesc = String(job.description || (job.attributes && job.attributes.description) || '').replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim();
  const rawLoc = String(job.candidate_required_location || job.location || '').trim();
  if (!link || existingLinks.has(link) || isExcludedRole(title, rawDesc, rawLoc, link)) return null;

  const rawDate = job.publication_date || job.date || job.created_at || job.epoch || (job.attributes && (job.attributes.published_at || job.attributes.created_at));
  const fecha = normalizeDate(rawDate);
  if (!isRecentDate(fecha, DIAS_MAXIMOS_FEEDS)) return null;

  const modalidad = resolveJsonRemoteModality(job, fuente, title, rawDesc, rawLoc);
  if (modalidad === null) return null;

  const ww = isWorldwideText(`${rawLoc} ${title} ${rawDesc}`) || (fuente.name === 'RemoteOK' && !rawLoc);
  dateMap.set(link, fecha);
  return {
    title, link, fechaPublicacion: fecha, modalidad,
    location: rawLoc || (ww ? 'Global / Remoto' : ''),
    worldwideConfirmed: ww,
    description: rawDesc.substring(0, 1800),
    idioma: detectLanguage(title, link, rawDesc), source: fuente.name
  };
}

/**
 * Mapea la respuesta JSON de proveedores estructurados (Remotive, RemoteOK, GetOnBoard, Arbeitnow).
 */
function parseJsonResponse(fuente, response, existingLinks, dateMap) {
  if (!response || response.getResponseCode() !== 200) return [];
  const vacantes = [];

  try {
    const json = JSON.parse(response.getContentText());
    const rawJobs = json.jobs || json.data || (Array.isArray(json) ? json.slice(1) : []);

    rawJobs.slice(0, 100).forEach(job => {
      const item = mapSingleJsonJob(job, fuente, existingLinks, dateMap);
      if (item) vacantes.push(item);
    });
  } catch (e) {
    Logger.log(`Error procesando API JSON (${fuente.name}): ${e.message}`);
  }
  return vacantes;
}
