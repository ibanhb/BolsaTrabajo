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
 * Extrae una vacante cruda desde RSS/Atom sin filtrar por modalidad ni nicho (modelo ELT).
 */
function extractRawRssItem(item, isAtom, ns, existingLinks, dateMap) {
  const data = extractRssNodeData(item, isAtom, ns);
  const link = (data.link || '').trim();
  const title = String(data.title || '').trim();
  if (!link || !title || existingLinks.has(link)) return null;
  const fecha = normalizeDate(data.date);
  if (!isRecentDate(fecha, DIAS_MAXIMOS_FEEDS)) return null;
  const fullDesc = data.desc.replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim();
  dateMap.set(link, fecha);
  return {
    title, company: '', link, fechaPublicacion: fecha, rawModality: '',
    rawLocation: data.region || '', description: fullDesc.substring(0, 2500), source: 'RSS'
  };
}

/**
 * Procesa la respuesta de un feed RSS o Atom y extrae vacantes crudas no duplicadas.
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
      const job = extractRawRssItem(item, isAtom, ns, existingLinks, dateMap);
      if (job) vacantes.push(job);
    });
  } catch (e) {
    Logger.log(`Error parseando feed RSS (${urlFeed}): ${e.message}`);
  }
  return vacantes;
}

/**
 * Extrae una vacante cruda de una API JSON sin prefiltrar modalidad/región (modelo ELT).
 */
function extractRawJsonJob(job, fuente, existingLinks, dateMap) {
  const attrs = job.attributes || {};
  const link = String(job.url || (job.links && job.links.public_url) || '').trim();
  const title = String(job.title || job.position || attrs.title || '').trim();
  if (!link || !title || existingLinks.has(link)) return null;
  const rawDate = job.publication_date || job.date || job.created_at || job.epoch || attrs.published_at || attrs.created_at;
  const fecha = normalizeDate(rawDate);
  if (!isRecentDate(fecha, DIAS_MAXIMOS_FEEDS)) return null;

  const rawDesc = String(job.description || attrs.description || '').replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim();
  const rawLoc = String(job.candidate_required_location || job.location || (Array.isArray(attrs.countries) ? attrs.countries.join(', ') : '') || '').trim();
  const compObj = attrs.company && attrs.company.data && attrs.company.data.attributes;
  const company = String(job.company_name || job.company || (compObj && compObj.name) || '').trim();
  const rawMod = String(attrs.remote_modality || (job.remote === true || attrs.remote === true ? 'remote' : '') || '').trim();
  dateMap.set(link, fecha);
  return {
    title, company, link, fechaPublicacion: fecha, rawModality: rawMod,
    rawLocation: rawLoc, salary: String(job.salary || '').trim(),
    description: rawDesc.substring(0, 2500), source: fuente.name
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
      const item = extractRawJsonJob(job, fuente, existingLinks, dateMap);
      if (item) vacantes.push(item);
    });
  } catch (e) {
    Logger.log(`Error procesando API JSON (${fuente.name}): ${e.message}`);
  }
  return vacantes;
}
