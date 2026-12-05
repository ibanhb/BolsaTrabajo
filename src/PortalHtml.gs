// ========================================================
// MÓDULO: VISTA Y RENDERIZADO DEL PORTAL (PortalHtml.gs)
// ========================================================

/**
 * Renderiza la interfaz gráfica del portal web con pestañas de idioma y filtros estilo Indeed.
 */
function renderPortalHtml(portalData) {
  const jsonVacantes = JSON.stringify(portalData.vacantes || []);
  const opcionesEmpresas = (portalData.empresas || []).map(e => `<option value="${escapeHtml(e)}">${escapeHtml(e)}</option>`).join('');
  const opcionesCategorias = (portalData.categorias || []).map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  const totalVisitas = Number(portalData.totalVisitas || 1).toLocaleString();

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Portal de Vacantes Remotas</title>
  <style>
    :root {
      --primary: #2563eb;
      --primary-dark: #1d4ed8;
      --bg-page: #f8fafc;
      --card-bg: #ffffff;
      --text-main: #0f172a;
      --text-sub: #475569;
      --border-color: #e2e8f0;
      --badge-es-bg: #dcfce7;
      --badge-es-text: #166534;
      --badge-en-bg: #ede9fe;
      --badge-en-text: #5b21b6;
    }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: var(--bg-page); color: var(--text-main); margin: 0; padding: 16px; }
    .container { max-width: 900px; margin: 0 auto; }
    
    /* Pestañas superiores de idioma */
    .tabs-container { display: flex; gap: 8px; margin-bottom: 16px; border-bottom: 2px solid var(--border-color); padding-bottom: 8px; overflow-x: auto; }
    .tab-btn { background: none; border: none; padding: 10px 18px; font-size: 14px; font-weight: 600; color: var(--text-sub); border-radius: 8px; cursor: pointer; transition: all 0.2s; white-space: nowrap; }
    .tab-btn:hover { background: #e2e8f0; color: var(--text-main); }
    .tab-btn.active { background: #eff6ff; color: var(--primary); border-bottom: 3px solid var(--primary); border-radius: 8px 8px 0 0; }

    /* Barra de filtros estilo Indeed */
    .filter-panel { background: var(--card-bg); border: 1px solid var(--border-color); border-radius: 12px; padding: 16px; margin-bottom: 20px; box-shadow: 0 1px 3px rgba(0,0,0,0.04); }
    .search-input { width: 100%; padding: 12px 16px; font-size: 15px; border: 1px solid #cbd5e1; border-radius: 8px; outline: none; margin-bottom: 12px; }
    .search-input:focus { border-color: var(--primary); box-shadow: 0 0 0 3px rgba(37,99,235,0.1); }
    .filter-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; align-items: center; }
    .filter-select { width: 100%; padding: 9px 12px; font-size: 13px; border: 1px solid #cbd5e1; border-radius: 6px; background: #ffffff; color: var(--text-main); outline: none; }
    .btn-reset { background: #f1f5f9; border: 1px solid #cbd5e1; color: var(--text-sub); padding: 9px 14px; border-radius: 6px; font-size: 13px; font-weight: 600; cursor: pointer; text-align: center; }
    .btn-reset:hover { background: #e2e8f0; }

    /* Meta barra con visitas y conteo */
    .meta-bar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; font-size: 13px; color: var(--text-sub); flex-wrap: wrap; gap: 8px; }
    .badge-visitas { background: #e0f2fe; color: #0369a1; padding: 4px 12px; border-radius: 20px; font-weight: 600; border: 1px solid #bae6fd; }

    /* Tarjetas de empleo */
    .job-card { background: var(--card-bg); border: 1px solid var(--border-color); border-radius: 12px; padding: 20px; margin-bottom: 16px; box-shadow: 0 1px 3px rgba(0,0,0,0.03); transition: transform 0.15s, box-shadow 0.15s; }
    .job-card:hover { transform: translateY(-2px); box-shadow: 0 6px 16px rgba(0,0,0,0.06); }
    .job-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
    .job-title { margin: 0 0 6px 0; font-size: 18px; color: var(--text-main); }
    .job-company { margin: 0; font-size: 14px; color: var(--text-sub); font-weight: 500; }
    
    /* Badges */
    .badge { padding: 3px 8px; border-radius: 6px; font-size: 11px; font-weight: 600; margin-left: 4px; display: inline-block; }
    .badge-mod { background: #dbeafe; color: #1d4ed8; }
    .badge-loc { background: #f1f5f9; color: #334155; }
    .badge-cat { background: #fef3c7; color: #92400e; }
    .badge-lang-es { background: var(--badge-es-bg); color: var(--badge-es-text); }
    .badge-lang-en { background: var(--badge-en-bg); color: var(--badge-en-text); }
    .job-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .badge-views { background: #f1f5f9; color: #334155; padding: 3px 8px; border-radius: 6px; font-size: 12px; font-weight: 600; white-space: nowrap; }
    .job-date { font-size: 12px; color: #64748b; white-space: nowrap; }

    .job-desc { font-size: 14px; color: #334155; line-height: 1.5; margin: 14px 0; }
    .job-footer { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
    .btn-report { background: #ffffff; border: 1px solid #cbd5e1; color: #475569; padding: 6px 12px; min-height: 32px; border-radius: 8px; font-size: 12px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; transition: all 0.2s; }
    .btn-report:hover:not(:disabled) { border-color: #f87171; color: #b91c1c; background: #fef2f2; }
    .btn-report.is-reported, .btn-report:disabled { background: #fef2f2; border-color: #fecaca; color: #991b1b; cursor: default; opacity: 0.9; }
    .btn-apply { background-color: var(--primary); color: #ffffff; text-decoration: none; padding: 9px 18px; border-radius: 8px; font-size: 14px; font-weight: 600; transition: background 0.2s; }
    .btn-apply:hover { background-color: var(--primary-dark); }
    :where(a, button, select, input):focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
    .visually-hidden { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }

    /* Paginador */
    .pagination { display: flex; justify-content: center; align-items: center; gap: 12px; margin: 28px 0 40px 0; }
    .btn-page { background: #ffffff; border: 1px solid #cbd5e1; padding: 8px 16px; border-radius: 8px; font-size: 14px; font-weight: 600; cursor: pointer; }
    .btn-page:hover:not(:disabled) { background: #f1f5f9; }
    .btn-page:disabled { opacity: 0.35; cursor: not-allowed; }
  </style>
</head>
<body>
  <main class="container">
    <div id="estado-accion" class="visually-hidden" aria-live="polite"></div>
    <!-- PESTAÑAS DE IDIOMA (Español primero; Todas global por defecto) -->
    <div class="tabs-container">
      <button class="tab-btn active" id="tab-todas" onclick="cambiarPestana('Todas')">🌍 Todas - Global (<span id="count-todas">0</span>)</button>
      <button class="tab-btn" id="tab-es" onclick="cambiarPestana('Español')">🇪🇸 En Español (<span id="count-es">0</span>)</button>
      <button class="tab-btn" id="tab-otros" onclick="cambiarPestana('Otros')">🌐 Inglés / Otros idiomas (<span id="count-otros">0</span>)</button>
    </div>

    <!-- PANEL DE FILTROS ESTILO INDEED -->
    <div class="filter-panel">
      <input type="text" id="buscador" class="search-input" placeholder="Buscar por puesto o palabra clave..." oninput="aplicarFiltros()">
      <div class="filter-grid">
        <select id="filtro-empresa" class="filter-select" onchange="aplicarFiltros()">
          <option value="">🏢 Todas las Empresas</option>
          ${opcionesEmpresas}
        </select>
        <select id="filtro-categoria" class="filter-select" onchange="aplicarFiltros()">
          <option value="">📂 Todos los Nichos</option>
          ${opcionesCategorias}
        </select>
        <button class="btn-reset" onclick="limpiarFiltros()">🔄 Limpiar filtros</button>
      </div>
    </div>

    <!-- BARRA DE INFORMACIÓN -->
    <div class="meta-bar">
      <span id="contador-vacantes">Cargando ofertas...</span>
      <span class="badge-visitas">👁️ ${totalVisitas} visitas</span>
    </div>

    <!-- LISTADO DE VACANTES -->
    <div id="lista-vacantes"></div>

    <!-- PAGINACIÓN -->
    <div class="pagination" id="paginador" style="display: none;">
      <button class="btn-page" id="btn-ant" onclick="cambiarPagina(-1)">← Anterior</button>
      <span id="info-pagina" style="font-size:14px; font-weight:600; color:var(--text-sub);">Página 1</span>
      <button class="btn-page" id="btn-sig" onclick="cambiarPagina(1)">Siguiente →</button>
    </div>
  </main>

  <script>
    const TODAS_VACANTES = ${jsonVacantes};
    const POR_PAGINA = 12;
    const KEY_VISTAS = 'vacantes_vistas_v1';
    const KEY_REPORTES = 'vacantes_reportadas_v1';
    let pestanaActual = 'Todas';
    let vacantesFiltradas = [];
    let paginaActual = 1;

    function leerSetStorage(storage, key) {
      try {
        const raw = storage.getItem(key);
        return new Set(raw ? JSON.parse(raw) : []);
      } catch (e) { return new Set(); }
    }

    function guardarEnStorage(storage, key, setObj) {
      try { storage.setItem(key, JSON.stringify(Array.from(setObj))); } catch (e) {}
    }

    const vistasSesion = leerSetStorage(window.sessionStorage, KEY_VISTAS);
    const reportesLocales = leerSetStorage(window.localStorage, KEY_REPORTES);

    function inicializarContadores() {
      const totalEs = TODAS_VACANTES.filter(v => v.idioma === 'Español').length;
      const totalOtros = TODAS_VACANTES.filter(v => v.idioma !== 'Español').length;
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

      vacantesFiltradas = TODAS_VACANTES.filter(v => {
        if (pestanaActual === 'Español' && v.idioma !== 'Español') return false;
        if (pestanaActual === 'Otros' && v.idioma === 'Español') return false;
        if (empresa && v.empresa !== empresa) return false;
        if (categoria && v.categoria !== categoria) return false;
        if (termino) {
          const bolsaTexto = (v.titulo + ' ' + v.empresa + ' ' + v.requisitos + ' ' + v.categoria).toLowerCase();
          if (!bolsaTexto.includes(termino)) return false;
        }
        return true;
      });

      paginaActual = 1;
      renderizar();
    }

    function registrarVista(globalIdx) {
      const v = vacantesFiltradas[globalIdx];
      if (!v || !v.enlace || vistasSesion.has(v.enlace)) return;
      vistasSesion.add(v.enlace);
      guardarEnStorage(window.sessionStorage, KEY_VISTAS, vistasSesion);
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
      guardarEnStorage(window.localStorage, KEY_REPORTES, reportesLocales);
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
        contenedor.innerHTML = '<p style="text-align:center; color:#64748b; padding:50px 0;">No se encontraron vacantes con los filtros seleccionados.</p>';
        paginador.style.display = 'none';
        return;
      }

      let html = '';
      lote.forEach((v, i) => {
        const globalIdx = inicio + i;
        const badgeMod = v.modalidad ? '<span class="badge badge-mod">' + escapar(v.modalidad) + '</span> ' : '';
        const badgeLang = v.idioma === 'Español'
          ? '<span class="badge badge-lang-es">🇪🇸 Español</span>'
          : (v.idioma === 'Inglés' ? '<span class="badge badge-lang-en">🌐 Inglés (Global)</span>' : '<span class="badge badge-lang-en">🗣️ Otro idioma (Global)</span>');
        const vistasNum = Math.max(0, Number(v.vistas || 0));
        const isReported = Boolean(v.reportada || reportesLocales.has(v.enlace));
        const reportLabel = 'Reportar vacante como incorrecta o caducada: ' + escapar(v.titulo);

        html += '<div class="job-card">' +
          '<div class="job-header">' +
            '<div>' +
              '<h3 class="job-title">' + escapar(v.titulo) + '</h3>' +
              '<p class="job-company">' + escapar(v.empresa) + ' • ' + badgeMod + '<span class="badge badge-loc">' + escapar(v.ubicacion) + '</span> ' + badgeLang + (v.categoria ? ' <span class="badge badge-cat">' + escapar(v.categoria) + '</span>' : '') + '</p>' +
            '</div>' +
            '<div class="job-meta">' +
              '<span class="badge-views" title="Vistas de la vacante"><span aria-hidden="true">👁️</span> <span id="vistas-count-' + globalIdx + '">' + vistasNum + '</span></span>' +
              '<span class="job-date">' + escapar(v.fecha) + '</span>' +
            '</div>' +
          '</div>' +
          '<p class="job-desc">' + escapar(v.requisitos) + '</p>' +
          '<div class="job-footer">' +
            '<button type="button" class="btn-report' + (isReported ? ' is-reported' : '') + '" id="btn-report-' + globalIdx + '" aria-pressed="' + (isReported ? 'true' : 'false') + '" aria-label="' + reportLabel + '" onclick="reportarVacante(' + globalIdx + ')"' + (isReported ? ' disabled' : '') + '><span aria-hidden="true">👎</span> ' + (isReported ? 'Marcada' : 'Reportar') + '</button>' +
            '<a href="' + v.enlace + '" target="_blank" rel="noopener noreferrer" class="btn-apply" onclick="registrarVista(' + globalIdx + ')">Ver Vacante ↗</a>' +
          '</div>' +
        '</div>';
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
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
