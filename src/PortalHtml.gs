// ========================================================
// MÓDULO: VISTA Y RENDERIZADO DEL PORTAL (PortalHtml.gs)
// ========================================================

/**
* Renderiza la interfaz gráfica moderna del portal web con pestañas de idioma, filtros y diseño responsivo.
*/
function renderPortalHtml(portalData) {
const jsonVacantes = JSON.stringify(portalData.vacantes || []).replace(/</g, '\\u003c' ).replace(/\u2028/g, '\\u2028'
  ).replace(/\u2029/g, '\\u2029' ); const opcionesEmpresas=(portalData.empresas || []).map(e=> `<option
  value="${escapeHtml(e)}">${escapeHtml(e)}</option>`).join('');
const opcionesCategorias = (portalData.categorias || []).map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}
</option>`).join('');
const totalVisitas = Number(portalData.totalVisitas || 1).toLocaleString();

return `
<!DOCTYPE html>
<html lang="es">

<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Portal de Vacantes Remotas</title>
  <style>
    :root {
      --primary: #2563eb;
      --primary-dark: #1d4ed8;
      --primary-soft: #eff6ff;
      --bg-page: #f1f5f9;
      --card-bg: #ffffff;
      --text-main: #0f172a;
      --text-sub: #475569;
      --text-muted: #64748b;
      --border: #e2e8f0;
      --badge-es-bg: #dcfce7;
      --badge-es-text: #166534;
      --badge-en-bg: #ede9fe;
      --badge-en-text: #5b21b6;
      --radius: 14px;
    }

    * {
      box-sizing: border-box;
    }

    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      background: var(--bg-page);
      color: var(--text-main);
      margin: 0;
      padding: 18px 14px 40px;
    }

    .container {
      max-width: 940px;
      margin: 0 auto;
    }

    /* Hero superior */
    .hero {
      background: linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%);
      color: #ffffff;
      border-radius: var(--radius);
      padding: 20px 24px;
      margin-bottom: 18px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 14px;
      flex-wrap: wrap;
      box-shadow: 0 8px 20px rgba(37, 99, 235, 0.16);
    }

    .hero h1 {
      margin: 0 0 4px 0;
      font-size: 21px;
      font-weight: 700;
      letter-spacing: -0.01em;
    }

    .hero p {
      margin: 0;
      font-size: 13px;
      color: #dbeafe;
    }

    .badge-visitas {
      background: rgba(255, 255, 255, 0.16);
      color: #ffffff;
      padding: 6px 14px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 600;
      border: 1px solid rgba(255, 255, 255, 0.25);
      white-space: nowrap;
    }

    /* Pestañas de idioma */
    .tabs-container {
      display: flex;
      gap: 8px;
      margin-bottom: 14px;
      background: var(--card-bg);
      padding: 6px;
      border-radius: 12px;
      border: 1px solid var(--border);
      overflow-x: auto;
    }

    .tab-btn {
      flex: 1;
      min-width: max-content;
      background: transparent;
      border: none;
      padding: 10px 14px;
      font-size: 13.5px;
      font-weight: 600;
      color: var(--text-sub);
      border-radius: 8px;
      cursor: pointer;
      transition: all 0.18s;
      white-space: nowrap;
      text-align: center;
    }

    .tab-btn:hover {
      background: #f8fafc;
      color: var(--text-main);
    }

    .tab-btn.active {
      background: var(--primary);
      color: #ffffff;
      box-shadow: 0 2px 6px rgba(37, 99, 235, 0.25);
    }

    /* Panel de filtros */
    .filter-panel {
      background: var(--card-bg);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 16px;
      margin-bottom: 16px;
      box-shadow: 0 2px 6px rgba(15, 23, 42, 0.03);
    }

    .search-wrap {
      position: relative;
      margin-bottom: 12px;
    }

    .search-icon {
      position: absolute;
      left: 14px;
      top: 50%;
      transform: translateY(-50%);
      font-size: 15px;
      pointer-events: none;
      opacity: 0.7;
    }

    .search-input {
      width: 100%;
      padding: 11px 16px 11px 40px;
      font-size: 14.5px;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      outline: none;
      background: #f8fafc;
      transition: all 0.15s;
    }

    .search-input:focus {
      background: #ffffff;
      border-color: var(--primary);
      box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12);
    }

    .filter-grid {
      display: grid;
      grid-template-columns: 1fr 1fr 170px auto;
      gap: 10px;
      align-items: center;
    }

    .filter-select {
      width: 100%;
      padding: 9px 12px;
      font-size: 13px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      background: #ffffff;
      color: var(--text-main);
      outline: none;
      cursor: pointer;
    }

    .btn-reset {
      background: #f1f5f9;
      border: 1px solid #cbd5e1;
      color: var(--text-sub);
      padding: 9px 14px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.15s;
    }

    .btn-reset:hover {
      background: #e2e8f0;
      color: var(--text-main);
    }

    /* Barra de estado */
    .meta-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 14px;
      padding: 0 4px;
      font-size: 13px;
      font-weight: 600;
      color: var(--text-sub);
      flex-wrap: wrap;
      gap: 8px;
    }

    /* Tarjetas de empleo */
    .job-card {
      background: var(--card-bg);
      border: 1px solid var(--border);
      border-left: 4px solid transparent;
      border-radius: var(--radius);
      padding: 18px 20px;
      margin-bottom: 14px;
      box-shadow: 0 1px 4px rgba(15, 23, 42, 0.04);
      transition: transform 0.15s, box-shadow 0.15s, border-left-color 0.15s;
    }

    .job-card:hover {
      transform: translateY(-2px);
      box-shadow: 0 10px 22px rgba(15, 23, 42, 0.07);
      border-left-color: var(--primary);
    }

    .job-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      flex-wrap: wrap;
    }

    .job-title {
      margin: 0 0 4px 0;
      font-size: 17px;
      font-weight: 700;
      color: var(--text-main);
      line-height: 1.3;
    }

    .job-company {
      margin: 0 0 10px 0;
      font-size: 13.5px;
      color: var(--text-sub);
      font-weight: 600;
    }

    .badges-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
    }

    /* Badges */
    .badge {
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    .badge-mod {
      background: #dbeafe;
      color: #1d4ed8;
    }

    .badge-loc {
      background: #f1f5f9;
      color: #334155;
    }

    .badge-cat {
      background: #fef3c7;
      color: #92400e;
    }

    .badge-lang-es {
      background: var(--badge-es-bg);
      color: var(--badge-es-text);
    }

    .badge-lang-en {
      background: var(--badge-en-bg);
      color: var(--badge-en-text);
    }

    .job-meta {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .badge-views {
      background: #f8fafc;
      border: 1px solid var(--border);
      color: var(--text-sub);
      padding: 4px 9px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 600;
      white-space: nowrap;
    }

    .job-date {
      font-size: 12px;
      color: var(--text-muted);
      font-weight: 500;
      white-space: nowrap;
    }

    .job-desc {
      font-size: 14px;
      color: #334155;
      line-height: 1.6;
      margin: 12px 0 16px 0;
    }

    .job-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      padding-top: 12px;
      border-top: 1px solid #f1f5f9;
      flex-wrap: wrap;
    }

    .btn-report {
      background: #ffffff;
      border: 1px solid #cbd5e1;
      color: var(--text-sub);
      padding: 7px 12px;
      min-height: 34px;
      border-radius: 8px;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      transition: all 0.18s;
    }

    .btn-report:hover:not(:disabled) {
      border-color: #f87171;
      color: #b91c1c;
      background: #fef2f2;
    }

    .btn-report.is-reported,
    .btn-report:disabled {
      background: #fef2f2;
      border-color: #fecaca;
      color: #991b1b;
      cursor: default;
      opacity: 0.9;
    }

    .btn-apply {
      background: var(--primary);
      color: #ffffff;
      text-decoration: none;
      padding: 9px 18px;
      border-radius: 8px;
      font-size: 13.5px;
      font-weight: 600;
      transition: background 0.18s;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .btn-apply:hover {
      background: var(--primary-dark);
    }

    .empty-state {
      background: var(--card-bg);
      border: 1px dashed #cbd5e1;
      border-radius: var(--radius);
      padding: 42px 20px;
      text-align: center;
      color: var(--text-sub);
    }

    .empty-state p {
      margin: 8px 0 16px 0;
      font-size: 14.5px;
    }

    :where(a, button, select, input):focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }

    .visually-hidden {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }

    .pagination {
      display: flex;
      justify-content: center;
      align-items: center;
      gap: 12px;
      margin: 24px 0 10px 0;
    }

    .btn-page {
      background: #ffffff;
      border: 1px solid #cbd5e1;
      padding: 8px 16px;
      border-radius: 8px;
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
    }

    .btn-page:hover:not(:disabled) {
      background: #f8fafc;
      border-color: var(--primary);
      color: var(--primary);
    }

    .btn-page:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }

    @media (max-width: 680px) {
      .filter-grid {
        grid-template-columns: 1fr;
      }

      .hero {
        padding: 16px 18px;
      }

      .job-card {
        padding: 16px;
      }
    }
  </style>
</head>

<body>
  <main class="container">
    <div id="estado-accion" class="visually-hidden" aria-live="polite"></div>

    <header class="hero">
      <div>
        <h1>💼 Vacantes Remotas</h1>
        <p>Ofertas 100% remotas Globales y LATAM</p>
      </div>
      <span class="badge-visitas">👁️ ${totalVisitas} visitas al portal</span>
    </header>

    <div class="tabs-container">
      <button class="tab-btn active" id="tab-todas" onclick="cambiarPestana('Todas')">🌍 Todas - Global (<span
          id="count-todas">0</span>)</button>
      <button class="tab-btn" id="tab-es" onclick="cambiarPestana('Español')">🇪🇸 En Español (<span
          id="count-es">0</span>)</button>
      <button class="tab-btn" id="tab-otros" onclick="cambiarPestana('Otros')">🌐 Inglés / Otros (<span
          id="count-otros">0</span>)</button>
    </div>

    <div class="filter-panel">
      <div class="search-wrap">
        <span class="search-icon" aria-hidden="true">🔍</span>
        <input type="text" id="buscador" class="search-input"
          placeholder="Buscar por puesto, empresa, tecnología o palabra clave..." oninput="aplicarFiltros()">
      </div>
      <div class="filter-grid">
        <select id="filtro-empresa" class="filter-select" onchange="aplicarFiltros()">
          <option value="">🏢 Todas las Empresas</option>
          ${opcionesEmpresas}
        </select>
        <select id="filtro-categoria" class="filter-select" onchange="aplicarFiltros()">
          <option value="">📂 Todos los Nichos</option>
          ${opcionesCategorias}
        </select>
        <select id="filtro-orden" class="filter-select" onchange="aplicarFiltros()">
          <option value="recientes">🕒 Más recientes</option>
          <option value="vistas">🔥 Más vistas</option>
        </select>
        <button class="btn-reset" onclick="limpiarFiltros()">🔄 Limpiar</button>
      </div>
    </div>

    <div class="meta-bar">
      <span id="contador-vacantes">Cargando ofertas...</span>
    </div>

    <div id="lista-vacantes"></div>

    <div class="pagination" id="paginador" style="display: none;">
      <button class="btn-page" id="btn-ant" onclick="cambiarPagina(-1)">← Anterior</button>
      <span id="info-pagina" style="font-size:13.5px; font-weight:600; color:var(--text-sub);">Página 1</span>
      <button class="btn-page" id="btn-sig" onclick="cambiarPagina(1)">Siguiente →</button>
    </div>
  </main>

  <script>
    const TODAS_VACANTES = ${ jsonVacantes };
    const POR_PAGINA = 12;
    const KEY_VISTAS = 'vacantes_vistas_v1';
    const KEY_REPORTES = 'vacantes_reportadas_v1';
    let pestanaActual = 'Todas';
    let vacantesFiltradas = [];
    let paginaActual = 1;

    function leerSetStorage(storageName, key) {
      try {
        const storage = window[storageName];
        const raw = storage ? storage.getItem(key) : '';
        return new Set(raw ? JSON.parse(raw) : []);
      } catch (e) { return new Set(); }
    }

    function guardarEnStorage(storageName, key, setObj) {
      try {
        const storage = window[storageName];
        if (storage) storage.setItem(key, JSON.stringify(Array.from(setObj)));
      } catch (e) { }
    }

    const vistasSesion = leerSetStorage('sessionStorage', KEY_VISTAS);
    const reportesLocales = leerSetStorage('localStorage', KEY_REPORTES);

    function esIdiomaEspanol(v) {
      const idm = String((v && v.idioma) || '').trim().toLowerCase();
      return idm === 'español' || idm === 'espanol' || idm === 'es';
    }

    function formatearFechaRelativa(ymd) {
      if (!ymd || !/^\\d{4}-\\d{2}-\\d{2}$/.test(ymd)) return escapar(ymd || '');
      const hoy = new Date();
      const hoyUtc = Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
      const p = ymd.split('-');
      const fechaUtc = Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
      const dias = Math.round((hoyUtc - fechaUtc) / 86400000);
      if (dias <= 0) return 'Hoy';
      if (dias === 1) return 'Ayer';
      if (dias <= 7) return 'Hace ' + dias + ' días';
      return ymd;
    }

    function inicializarContadores() {
      const totalEs = TODAS_VACANTES.filter(esIdiomaEspanol).length;
      const totalOtros = TODAS_VACANTES.filter(v => !esIdiomaEspanol(v)).length;
      document.getElementById('count-es').textContent = totalEs;
      document.getElementById('count-otros').textContent = totalOtros;
      document.getElementById('count-todas').textContent = TODAS_VACANTES.length;
    }

    function cambiarPestana(idioma) {
      pestanaActual = idioma;
      document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
      if (idioma === 'Español') document.getElementById('tab-es').classList.add('active');
      else if (idioma === 'Otros') document.getElementById('tab-otros').classList.add('active');
      else document.getElementById('tab-todas').classList.add('active');
      aplicarFiltros();
    }

    function aplicarFiltros() {
      const termino = document.getElementById('buscador').value.trim().toLowerCase();
      const empresa = document.getElementById('filtro-empresa').value;
      const categoria = document.getElementById('filtro-categoria').value;
      const orden = document.getElementById('filtro-orden').value;

      vacantesFiltradas = TODAS_VACANTES.filter(v => {
        if (pestanaActual === 'Español' && !esIdiomaEspanol(v)) return false;
        if (pestanaActual === 'Otros' && esIdiomaEspanol(v)) return false;
        if (empresa && v.empresa !== empresa) return false;
        if (categoria && v.categoria !== categoria) return false;
        if (termino) {
          const bolsaTexto = (v.titulo + ' ' + v.empresa + ' ' + v.requisitos + ' ' + v.categoria + ' ' + v.ubicacion).toLowerCase();
          if (!bolsaTexto.includes(termino)) return false;
        }
        return true;
      });

      if (orden === 'vistas') {
        vacantesFiltradas.sort((a, b) => Number(b.vistas || 0) - Number(a.vistas || 0) || String(b.fecha || '').localeCompare(String(a.fecha || '')));
      }
      paginaActual = 1;
      renderizar();
    }

    function registrarVista(globalIdx) {
      const v = vacantesFiltradas[globalIdx];
      if (!v || !v.enlace || vistasSesion.has(v.enlace)) return;
      vistasSesion.add(v.enlace);
      guardarEnStorage('sessionStorage', KEY_VISTAS, vistasSesion);
      v.vistas = Math.max(0, Number(v.vistas || 0)) + 1;
      const el = document.getElementById('vistas-count-' + globalIdx);
      if (el) el.textContent = v.vistas;
      if (typeof google !== 'undefined' && google.script && google.script.run) {
        google.script.run.registrarVistaVacante(v.enlace);
      }
    }

    function reportarVacante(globalIdx) {
      const v = vacantesFiltradas[globalIdx];
      if (!v || !v.enlace || v.reportada || reportesLocales.has(v.enlace)) return;
      v.reportada = true;
      reportesLocales.add(v.enlace);
      guardarEnStorage('localStorage', KEY_REPORTES, reportesLocales);
      const btn = document.getElementById('btn-report-' + globalIdx);
      if (btn) {
        btn.disabled = true;
        btn.setAttribute('aria-pressed', 'true');
        btn.classList.add('is-reported');
        btn.innerHTML = '<span aria-hidden="true">👎</span> Marcada';
      }
      const statusEl = document.getElementById('estado-accion');
      if (statusEl) statusEl.textContent = 'Vacante marcada como caducada o incorrecta. Dejará de aparecer después de 1 día.';
      if (typeof google !== 'undefined' && google.script && google.script.run) {
        google.script.run.reportarVacanteCaducada(v.enlace);
      }
    }

    function construirBadges(v) {
      const modNorm = String(v.modalidad || '').trim().toLowerCase();
      const locNorm = String(v.ubicacion || '').trim().toLowerCase();
      const badgeMod = v.modalidad ? '<span class="badge badge-mod">' + escapar(v.modalidad) + '</span>' : '';
      const badgeLoc = (v.ubicacion && locNorm !== modNorm) ? '<span class="badge badge-loc">📍 ' + escapar(v.ubicacion) + '</span>' : '';
      const badgeLang = esIdiomaEspanol(v)
        ? '<span class="badge badge-lang-es">🇪🇸 Español</span>'
        : (v.idioma === 'Inglés' ? '<span class="badge badge-lang-en">🌐 Inglés</span>' : '<span class="badge badge-lang-en">🗣️ Otro idioma</span>');
      const badgeCat = v.categoria ? '<span class="badge badge-cat">' + escapar(v.categoria) + '</span>' : '';
      return badgeMod + badgeLoc + badgeLang + badgeCat;
    }

    function renderizar() {
      const total = vacantesFiltradas.length;
      const totalPaginas = Math.ceil(total / POR_PAGINA) || 1;
      const inicio = (paginaActual - 1) * POR_PAGINA;
      const lote = vacantesFiltradas.slice(inicio, inicio + POR_PAGINA);

      const contenedor = document.getElementById('lista-vacantes');
      const contador = document.getElementById('contador-vacantes');
      const paginador = document.getElementById('paginador');

      contador.textContent = total === 1 ? '1 vacante disponible' : total + ' vacantes disponibles';

      if (lote.length === 0) {
        contenedor.innerHTML = '<div class="empty-state"><div style="font-size:28px;">🔎</div><p>No se encontraron vacantes con los filtros seleccionados.</p><button class="btn-reset" onclick="limpiarFiltros()">Ver todas las vacantes</button></div>';
        paginador.style.display = 'none';
        return;
      }

      let html = '';
      lote.forEach((v, i) => {
        const globalIdx = inicio + i;
        const vistasNum = Math.max(0, Number(v.vistas || 0));
        const isReported = Boolean(v.reportada || reportesLocales.has(v.enlace));
        const reportLabel = 'Reportar vacante como incorrecta o caducada: ' + escapar(v.titulo);

        html += '<article class="job-card">' +
          '<div class="job-header">' +
          '<div>' +
          '<h3 class="job-title">' + escapar(v.titulo) + '</h3>' +
          '<p class="job-company">🏢 ' + escapar(v.empresa) + '</p>' +
          '<div class="badges-row">' + construirBadges(v) + '</div>' +
          '</div>' +
          '<div class="job-meta">' +
          '<span class="badge-views" title="Vistas de la vacante"><span aria-hidden="true">👁️</span> <span id="vistas-count-' + globalIdx + '">' + vistasNum + '</span></span>' +
          '<span class="job-date" title="' + escapar(v.fecha) + '">' + formatearFechaRelativa(v.fecha) + '</span>' +
          '</div>' +
          '</div>' +
          '<p class="job-desc">' + escapar(v.requisitos) + '</p>' +
          '<div class="job-footer">' +
          '<button type="button" class="btn-report' + (isReported ? ' is-reported' : '') + '" id="btn-report-' + globalIdx + '" aria-pressed="' + (isReported ? 'true' : 'false') + '" aria-label="' + reportLabel + '" onclick="reportarVacante(' + globalIdx + ')"' + (isReported ? ' disabled' : '') + '><span aria-hidden="true">👎</span> ' + (isReported ? 'Marcada' : 'Reportar') + '</button>' +
          '<a href="' + escapar(v.enlace) + '" target="_blank" rel="noopener noreferrer" class="btn-apply" onclick="registrarVista(' + globalIdx + ')">Ver Vacante ↗</a>' +
          '</div>' +
          '</article>';
      });

      contenedor.innerHTML = html;
      paginador.style.display = totalPaginas > 1 ? 'flex' : 'none';
      document.getElementById('info-pagina').textContent = 'Página ' + paginaActual + ' de ' + totalPaginas;
      document.getElementById('btn-ant').disabled = (paginaActual === 1);
      document.getElementById('btn-sig').disabled = (paginaActual === totalPaginas);
    }

    function cambiarPagina(delta) {
      paginaActual += delta;
      renderizar();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function limpiarFiltros() {
      document.getElementById('buscador').value = '';
      document.getElementById('filtro-empresa').value = '';
      document.getElementById('filtro-categoria').value = '';
      document.getElementById('filtro-orden').value = 'recientes';
      aplicarFiltros();
    }

    function escapar(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    }

    inicializarContadores();
    aplicarFiltros();
  </script>
</body>

</html>`;
}

function escapeHtml(str) {
return String(str || '')
.replace(/&/g, '&amp;')
.replace(/</g, '&lt;' ) .replace( />/g, '&gt;')
.replace(/"/g, '&quot;')
.replace(/'/g, '&#039;');
}