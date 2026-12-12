# 📋 Registro Histórico de Cambios (Changelog)

Todos los cambios notables, decisiones de arquitectura y soluciones técnicas aplicadas a la plataforma de agregación y curaduría de empleo remoto se documentan en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.0.0/) y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

---

## [3.0.0] - 2026-12-11
### 🧱 Reestructuración ELT — Paso 1: Ingesta Cruda (`Raw_Vacantes`)
#### Planeación y Causa Raíz
Para evitar perder candidatas válidas por topes tempranos (`MAX_ENRICH_CANDIDATES = 75`) o fallos puntuales de IA antes de guardar, se introduce la fase **Extract + Load** desacoplada en una pestaña dedicada **`Raw_Vacantes`** dentro del mismo Google Sheet.

#### Cambios Implementados
* **Added:** `RAW_SHEET_NAME`, `RAW_SHEET_HEADERS` y `getRawSheet()` (creación automática e idempotente de `Raw_Vacantes`) en [src/Config.gs](src/Config.gs).
* **Added:** `getRawLinks()` y `saveRawJobsToStaging()` en [src/DatabaseService.gs](src/DatabaseService.gs) para almacenar las 12 columnas crudas con estado inicial `PENDIENTE` evitando duplicados contra la hoja principal y contra `Raw_Vacantes`.
* **Added:** Extractores crudos sin prefiltrado (`extractRawRssItem`, `extractRawJsonJob` en [src/FeedsService.gs](src/FeedsService.gs); `extractRawJSearchJob`, `extractRawJoobleJob` en [src/JobApisService.gs](src/JobApisService.gs)) y el punto de entrada `ingestarVacantesCrudas()` en [src/Main.gs](src/Main.gs).

### ⚙️ Reestructuración ELT — Paso 2: Transformación, Filtrado y Etiquetado
* **Added:** `evaluateRawJobEligibility`, `getPendingRawJobs`, `applyRawJobStatuses` y `buildFallbackCuratedJob` en [src/DatabaseService.gs](src/DatabaseService.gs) para evaluar filas `PENDIENTE` de `Raw_Vacantes` y persistir en lote su estado (`PUBLICADA`, `DESCARTADA`, `DUPLICADA`) y motivo.
* **Added:** `curateJobsWithStatus` en [src/GeminiService.gs](src/GeminiService.gs) y `resolveEltCuratedBatch` + `transformarVacantesCrudas()` en [src/Main.gs](src/Main.gs) con fallback heurístico si la API de IA no responde.
* **Changed:** `importarVacantesDiarias()` en [src/Main.gs](src/Main.gs) ahora orquesta el ciclo ELT completo (`ingestarVacantesCrudas()` + `transformarVacantesCrudas()`).
* **Added:** Ampliación de `PALABRAS_CLAVE` ([src/Config.gs](src/Config.gs)), `CATEGORY_RULES` y `isExplicitlyRemote` ([src/TextSanitizer.gs](src/TextSanitizer.gs)), y `PROMPT_NICHES_LIST` ([src/GeminiService.gs](src/GeminiService.gs)) para cubrir nuevos nichos (`Growth Marketing`, `Diseñador de Producto UX/UI`, `Billing Success`, `Onboarding & Implementation Associate`, `Líder Técnico`, `Analista TI`, `IT Service Manager`, `QA Automatizador`, `Ingenier de Sistemas`, `Data Engineer`, `Arquitecto de Integraciones`, `Business Analytics`, `Security Consulting Architect`, `Account Executive`, `Logistics & Transportation`, entre otros) y marcadores remotos (`homeoffice`, `fully_remote`, `remote_local`).

### 🎨 Reestructuración ELT — Paso 3: Presentación, Rediseño Web y Limpieza de Orquestador
* **Changed:** Rediseño visual completo de [src/PortalHtml.gs](src/PortalHtml.gs) con encabezado hero, pestañas segmentadas, selector de ordenamiento (`Más recientes` / `Más vistas`), fechas relativas (`Hoy`, `Ayer`, `Hace N días`), badges sin redundancia (`construirBadges`), diseño responsivo y estado vacío interactivo.
* **Fixed:** `buildPortalRow` en [src/WebController.gs](src/WebController.gs) normaliza ubicaciones redundantes (`Remoto`, `Remote`, `Global / Remoto`) a `Global` y compacta espacios en requisitos.
* **Cleaned:** [src/Main.gs](src/Main.gs) conserva únicamente las 3 funciones operativas del ciclo ELT (`importarVacantesDiarias`, `ingestarVacantesCrudas`, `transformarVacantesCrudas`), moviendo `prioritizeCandidates` a [src/EnrichmentService.gs](src/EnrichmentService.gs) y `resolveEltCuratedBatch` a [src/GeminiService.gs](src/GeminiService.gs) y retirando utilidades obsoletas (`probarFeeds`, `ejecutarLimpiezaDeDatos`, `ejecutarReclasificacionDeIdiomas`).
* **Removed:** Eliminadas las rutas legadas pre-ELT (`processSingleRssItem`, `resolveJsonRemoteModality`, `mapSingleJsonJob` en [src/FeedsService.gs](src/FeedsService.gs) y `mapSingleJSearchJob`, `mapSingleJoobleJob` en [src/JobApisService.gs](src/JobApisService.gs)), simplificando todos los extractores al flujo ELT único.
* **Fixed:** `getSheetSampleRows` / `ensureTrackingHeaders` en [src/DatabaseService.gs](src/DatabaseService.gs) y `normalizePortalFields` / `getPortalData` en [src/WebController.gs](src/WebController.gs) ahora muestrean filas recientes además de las iniciales, normalizan encabezados heredados en `A..G` y reparan/bloquean filas donde una URL aparezca desplazada en `Descripción`.

---

## [2.9.10] - 2026-12-09
### 🔎 Visibilidad de Vacantes con `Modalidad: Remoto` sin Palabra Repetida en Requisitos
#### Planeación y Causa Raíz
Vacantes reales (ej. `"Full-Stack Developer GCP (Inglés Avanzado)"` en GetOnBoard) ya tenían `Modalidad = "Remoto"` y requisitos técnicos reales en Google Sheets, pero quedaban ocultas por `buildPortalRow()` cuando ni el título, ni `Ubicación`, ni el resumen técnico incluían literalmente la palabra `"remoto"`.

#### Cambios Implementados
* **Added:** `isSyntheticPlaceholder` en [src/TextSanitizer.gs](src/TextSanitizer.gs) para distinguir descripciones reales de frases sintéticas heredadas.
* **Fixed:** `buildPortalRow` en [src/WebController.gs](src/WebController.gs) acepta filas con `Modalidad` explícitamente remota (`isExplicitlyRemote(mod)`) cuando su descripción no es sintética ni presencial/restringida; versión actualizada a `2.9.10` en [src/Config.gs](src/Config.gs).

---

## [2.9.9] - 2026-12-09
### 🖱️ Blindaje del Script del Portal (`PortalHtml.gs`) para Filtros y Pestañas de Idioma
#### Planeación y Causa Raíz
En contextos incrustados (iframe de Google Sites o navegadores con cookies de terceros bloqueadas), evaluar `window.sessionStorage` / `window.localStorage` fuera del `try/catch` o inyectar secuencias `</` / `\u2028` sin escapar en `JSON.stringify` podía interrumpir la ejecución del `<script>` cliente, dejando inoperantes las pestañas de idioma (`En Español`, `Inglés / Otros idiomas`) y los filtros.

#### Cambios Implementados
* **Fixed:** `leerSetStorage` y `guardarEnStorage` en [src/PortalHtml.gs](src/PortalHtml.gs) acceden a `window[storageName]` estrictamente dentro de `try/catch`.
* **Fixed:** `renderPortalHtml` en [src/PortalHtml.gs](src/PortalHtml.gs) escapa `<` (`\u003c`) y separadores Unicode (`\u2028`/`\u2029`) dentro de `TODAS_VACANTES` y normaliza la comparación con `esIdiomaEspanol(v)`.
* **Changed:** Versión actualizada a `2.9.9` en [src/Config.gs](src/Config.gs).

---

## [2.9.8] - 2026-12-09
### 🧩 Anclaje de Columnas 0–6 ante Encabezados Heredados (`Ubicación / Descripción` en `D1:G1`)
#### Planeación y Causa Raíz
En hojas donde los encabezados `D1:G1` conservaban nombres heredados del formato antiguo (`"Ubicación / Modalidad"` en D1, `"Descripción / Requisitos"` en E1, `"Enlace para Postular"` en F1, `"Fuente"` en G1) mientras los datos reales ya seguían el esquema de 11 columnas (`D="Remoto"`, `E="Global"`, `F=Requisitos`, `G=URL`), el mapeo por texto mostraba `"Remoto"` como ubicación y `"Global"` como descripción de la vacante.

#### Cambios Implementados
* **Fixed:** `resolveSheetColumnMap` y `getSheetColInfo` en [src/DatabaseService.gs](src/DatabaseService.gs) verifican una muestra de filas (`sampleRows`) y, cuando la columna G (`índice 6`) contiene URLs válidas, fijan las columnas `0..6` en su posición estándar y mapean dinámicamente `Idioma`, `Categoría de Nicho`, `Vistas` y `Fecha Reporte` a partir de la columna H (`>= 7`).
* **Changed:** `getPortalData` en [src/WebController.gs](src/WebController.gs) pasa las filas de muestra a `resolveSheetColumnMap`; versión actualizada a `2.9.8` en [src/Config.gs](src/Config.gs).

---

## [2.9.7] - 2026-12-09
### 🔒 Mapeo 1-a-1 de Columnas y Protección Antidestrucción en `cleanCorruptedRows`
#### Planeación y Causa Raíz
Si un encabezado no estándar desplazaba o colisionaba con columnas por defecto, `resolveSheetColumnMap` podía asignar el mismo índice a dos campos distintos y `cleanCorruptedRows()` podía sobrescribir/limpiar masivamente la hoja de cálculo.

#### Cambios Implementados
* **Fixed:** `resolveSheetColumnMap` en [src/DatabaseService.gs](src/DatabaseService.gs) garantiza asignación estricta 1-a-1 sin reutilizar columnas ya asignadas.
* **Added:** Guardia antidestrucción en `cleanCorruptedRows()` ([src/DatabaseService.gs](src/DatabaseService.gs)) que aborta automáticamente sin borrar ni modificar el Sheet si las filas resultantes fueran menores al 50% del total.
* **Changed:** Versión actualizada a `2.9.7` en [src/Config.gs](src/Config.gs).

---

## [2.9.6] - 2026-12-09
### 🛟 Corrección de Colisión en Encabezados de Google Sheets (`0` Vacantes Visibles)
#### Planeación y Causa Raíz
En hojas con encabezados compuestos (ej. `"Descripción del Puesto"`, `"Enlace del Puesto"` o `"Fecha Reportado"`), `resolveSheetColumnMap` sobrescribía las columnas de `titulo` o `fecha` hacia celdas vacías o distintas, haciendo que `buildPortalRow` filtrara todas las filas (`Todas - Global (0)`).

#### Cambios Implementados
* **Fixed:** Añadido `detectHeaderField` y guardia de primera coincidencia (`!seen.has(field)`) en [src/DatabaseService.gs](src/DatabaseService.gs) evitando colisiones entre subcadenas y columnas posteriores.
* **Added:** `mapPortalRows` y respaldo automático en `getPortalData()` ([src/WebController.gs](src/WebController.gs)) para usar `SHEET_DEFAULT_COLS` (conservando `Idioma` y `Categoría de Nicho` detectados) si el mapeo dinámico diera 0 resultados; versión actualizada a `2.9.6` en [src/Config.gs](src/Config.gs).

---

## [2.9.5] - 2026-12-09
### 📊 Lectura Dinámica de Columnas `Idioma` y `Categoría de Nicho` en Google Sheets
#### Planeación y Causa Raíz
`WebController.gs` y `DatabaseService.gs` leían índices fijos (`row[7]`, `row[8]`) y `resolvePortalLanguage` sobrescribía `"Español"` cuando el enlace correspondía a un dominio anglosajón (`jobicy.com`, `remotive.com`, etc.), ignorando las declaraciones explícitas de **Idioma** y **Categoría de Nicho** presentes en la hoja de Google Sheets.

#### Cambios Implementados
* **Added:** `resolveSheetColumnMap`, `getSheetColInfo` y `placeFieldsInRow` en [src/DatabaseService.gs](src/DatabaseService.gs) para mapear dinámicamente columnas desde los encabezados reales de la fila 1 (`Idioma`, `Categoría de Nicho`, `Vistas`, `Fecha Reporte`, etc.), tanto al leer para el portal como al guardar o limpiar filas.
* **Fixed:** `resolvePortalLanguage` en [src/WebController.gs](src/WebController.gs) respeta incondicionalmente cualquier declaración explícita en la columna `Idioma` (`Español`, `Inglés`, `Otro` y variantes) e infiere solo cuando la celda está vacía.
* **Changed:** `getPortalData` y `buildPortalRow` en [src/WebController.gs](src/WebController.gs) pasan el mapa de columnas real de la hoja; versión actualizada a `2.9.5` en [src/Config.gs](src/Config.gs).

---

## [2.9.4] - 2026-12-08
### 🇪🇸 Corrección de Detección y Separación de Vacantes en Español
#### Planeación y Causa Raíz
Vacantes redactadas en español con título anglosajón (típico en GetOnBoard, Jooble y JSearch, ej. `"Customer Support Specialist"`, `"Backend Engineer"`) eran clasificadas prematuramente como `"Inglés"` en `detectLanguage()` antes de evaluar su descripción original, y además `sanitizeExistingRow()` / `reclasificarIdiomasBaseDeDatos()` sobrescribían a `"Inglés"` registros ya guardados como `"Español"`.

#### Cambios Implementados
* **Fixed:** `detectLanguage` en [src/TextSanitizer.gs](src/TextSanitizer.gs) ahora evalúa primero el idioma real de la descripción cruda (`scoreEs` vs `scoreEn`) antes de aplicar `hasEnMarkers`, evitando etiquetar como `"Inglés"` ofertas en español con título en inglés.
* **Changed:** `hasSpanishTitleMarkers` añade términos frecuentes (`soporte`, `remoto`, `remota`, `teletrabajo`, `desde casa`).
* **Fixed:** `resolvePortalLanguage` en [src/WebController.gs](src/WebController.gs) normaliza variantes (`espanol`, `es`, `ingles`, `en`), y `sanitizeExistingRow` / `reclasificarIdiomasBaseDeDatos` en [src/DatabaseService.gs](src/DatabaseService.gs) preservan la clasificación válida existente en la hoja.
* **Changed:** `prioritizeCandidates` en [src/Main.gs](src/Main.gs) eleva el bono de `Español` a `+6` para liderar el lote hacia Gemini; versión actualizada a `2.9.4` en [src/Config.gs](src/Config.gs).

---

## [2.9.3] - 2026-12-08
### 🌎 Soporte Remoto en Español / Hispanoamérica y Preservación de Históricos
#### Planeación y Causa Raíz
El bloqueo geográfico estricto hacia `LATAM` y países hispanohablantes (`México`, `Colombia`, `Argentina`, `Chile`, `Perú`, `España`) eliminaba casi el 100% de las vacantes remotas en español (que rara vez incluyen la palabra `"Worldwide"`), dejando visible casi únicamente contenido en inglés; además `sanitizeExistingRow` borraba filas históricas tras caducar su reporte.

#### Cambios Implementados
* **Changed:** `isRestrictedLocation` e `isRestrictedRegion` en [src/TextSanitizer.gs](src/TextSanitizer.gs) ahora admiten vacantes 100% remotas abiertas a **Global** o **Hispanoamérica / LATAM**, manteniendo el bloqueo a países cerrados ajenos (`US-only`, `UK`, `Brasil`, `Filipinas`, `Canadá`, `Australia`, etc.) y empleos presenciales/híbridos.
* **Changed:** Reglas 2, 3 y 4 en [src/GeminiService.gs](src/GeminiService.gs) ajustadas para admitir explícitamente teletrabajo en Español e Inglés con alcance global o hispanoamericano.
* **Changed:** `sanitizeExistingRow` en [src/DatabaseService.gs](src/DatabaseService.gs) conserva los registros históricos en Google Sheets sin borrarlos tras expirar el reporte (el ocultamiento sigue ocurriendo en [src/WebController.gs](src/WebController.gs)), manteniendo intactos `DIAS_MAXIMOS_FEEDS = 7` y `DIAS_MAXIMOS_PORTAL = 15`.
* **Added:** 4 categorías de **GetOnBoard** en [src/Config.gs](src/Config.gs) (`programming`, `sysadmin-devops-qa`, `data-science-analytics`, `mobile-dev`) y consultas reales en español para `JSEARCH_QUERIES` y `JOOBLE_QUERIES`.

---

## [2.9.2] - 2026-12-08
### 🛡️ Estabilización de Gemini (`gemini-3.1-flash-lite` Único por Defecto)
#### Planeación y Causa Raíz
Los modelos `gemini-4-hydrogen` y `gemini-3.8-flash` en `GEMINI_MODELS_DEFAULT` provocaban múltiples errores HTTP en tiempo de ejecución y reintentos fallidos que demoraban el ciclo de curaduría. Se retiran ambos de la configuración para ejecutar directamente con `gemini-3.1-flash-lite`.

#### Cambios Implementados
* **Removed:** Eliminados `gemini-4-hydrogen` y `gemini-3.8-flash` de `GEMINI_MODELS_DEFAULT` y `getGeminiModelChain()` en [src/Config.gs](src/Config.gs) y del fallback en [src/GeminiService.gs](src/GeminiService.gs), conservando `gemini-3.1-flash-lite` como modelo activo por defecto.
* **Changed:** Actualizada la referencia en [README.md](README.md) y subida la versión a `2.9.2` en [src/Config.gs](src/Config.gs).

---

## [2.9.1] - 2026-12-08
### 🧹 Eliminación Completa de Integración con Gmail / Correo
#### Planeación y Causa Raíz
Tras migrar hacia fuentes estructuradas (**JSearch** y **Jooble API** junto con RSS/JSON), se decidió retirar por completo la integración con correo electrónico para simplificar la arquitectura y reducir el consumo innecesario de cuota y tiempo de ejecución.

#### Cambios Implementados
* **Removed:** Eliminado el módulo `src/GmailService.gs`.
* **Removed:** Removidas las constantes y configuraciones de Gmail (`ACTIVAR_GMAIL`, `GMAIL_LABEL_NAME`, `GMAIL_SEARCH_QUERY`, `MAX_GMAIL_AI_THREADS`) en [src/Config.gs](src/Config.gs) y subida la versión a `2.9.1`.
* **Changed:** Limpiados [src/Main.gs](src/Main.gs), [src/EnrichmentService.gs](src/EnrichmentService.gs), [src/GeminiService.gs](src/GeminiService.gs) y [README.md](README.md) para operar únicamente con los 10 módulos activos (Feeds RSS/JSON + JSearch + Jooble).

---

## [2.9.0] - 2026-12-07
### 🔌 Desactivación de Gmail por Defecto e Integración JSearch + Jooble con Control de Cuota
#### Planeación y Causa Raíz
Las alertas de correo en Gmail traían tarjetas incompletas y apuntaban mayoritariamente a dominios con bloqueo anti-bot, aportando muy pocas vacantes válidas frente al costo de procesamiento. Para reemplazar esa cobertura con datos estructurados de Indeed/LinkedIn/Glassdoor y bolsas globales sin agotar planes gratuitos en ejecuciones cada 6 horas, se integran las APIs **JSearch (RapidAPI)** y **Jooble** con límites persistentes en `PropertiesService`.

#### Cambios Implementados
* **Changed:** `ACTIVAR_GMAIL = false` por defecto en [src/Config.gs](src/Config.gs) y actualizada la versión a `2.9.0`.
* **Added:** Nuevo módulo [src/JobApisService.gs](src/JobApisService.gs) (`fetchJSearchJobs`, `fetchJoobleJobs`, `fetchExternalApiJobs`, `canConsumeApiQuota`, `commitApiQuotaUsage`) conectado a `importarVacantesDiarias()` en [src/Main.gs](src/Main.gs).
* **Added:** Reglas de cuota y cooldown en [src/Config.gs](src/Config.gs): JSearch restringido a ciclos cada **`12h`** (2 consultas/ciclo ≈ 120 req/mes con tope de seguridad `JSEARCH_MONTHLY_LIMIT = 140`) y Jooble cada **`6h`** (`JOOBLE_DAILY_LIMIT = 24`), leyendo `JSEARCH_RAPIDAPI_KEY`, `JOOBLE_API_KEY` y opcionalmente `JOOBLE_HOST` desde `PropertiesService`.
* **Changed:** Actualizada la guía de propiedades y estructura en [README.md](README.md).

---

## [2.8.6] - 2026-12-07
### 📩 Extracción Completa de Tarjetas Indeed / Glassdoor / Computrabajo desde Gmail
#### Planeación y Causa Raíz
Las alertas de correo de Indeed, Glassdoor y Computrabajo suelen incluir enlaces secundarios internos (perfil de empresa `/cmp/`, `/empresas/`, reseñas o botones `"Postularme"`) dentro de la misma tarjeta HTML antes de mostrar salario y modalidad, lo que provocaba que `extractEmailSnippet` cortara la lectura de inmediato y que `applyEnrichmentToJob` descartara tarjetas legítimas de portales bloqueados por exigir `>= 100` caracteres.

#### Cambios Implementados
* **Added:** `findSnippetStopIndex` en [src/GmailService.gs](src/GmailService.gs) para continuar leyendo detalles dentro de la tarjeta cuando hay enlaces de empresa o UI y detenerse únicamente al cierre del bloque o antes de otra vacante distinta.
* **Changed:** `extractEmailLinksMap` en [src/GmailService.gs](src/GmailService.gs) conserva como texto plano los enlaces de perfil de empresa/reseñas (`/cmp/`, `/company/`, `/empresa/`, `/reviews/`) sin gastar tokens `[L#]`.
* **Added:** `isGatedEmailPortal` y `hasValidGmailContent` en [src/EnrichmentService.gs](src/EnrichmentService.gs) para admitir extractos reales desde `>= 50` caracteres en portales que bloquean descargas directas (Indeed, Glassdoor, Computrabajo, OCC, LinkedIn), manteniendo rechazo a plantillas sintéticas.
* **Changed:** Ajustado el rango de penalización en `prioritizeCandidates` ([src/Main.gs](src/Main.gs)) y subida la versión a `2.8.6` en [src/Config.gs](src/Config.gs).

---

## [2.8.5] - 2026-12-07
### 🗑️ Eliminación Completa de WeWorkRemotely
#### Planeación y Causa Raíz
Se decidió retirar WeWorkRemotely como fuente de vacantes debido a su esquema de pago para publicación/acceso y experiencia confusa para el usuario final.

#### Cambios Implementados
* **Removed:** Eliminadas las 8 URLs RSS de `weworkremotely.com` de `RSS_FEEDS` en [src/Config.gs](src/Config.gs) y su referencia en [README.md](README.md).
* **Changed:** Excluido `weworkremotely.com` de `isRemoteBoardUrl` e `isEnglishDomain` y añadido bloqueo explícito en `isExcludedRole` dentro de [src/TextSanitizer.gs](src/TextSanitizer.gs) para impedir ingesta desde correos y purgar filas existentes del portal web y Google Sheets (`cleanCorruptedRows()`).
* **Removed:** Removido `weworkremotely.com` de `skipDomains` en [src/EnrichmentService.gs](src/EnrichmentService.gs) y subida la versión a `2.8.5` en [src/Config.gs](src/Config.gs).

---

## [2.8.4] - 2026-12-07
### ⚡ Ejecución Paralela en Gmail IA, Circuit Breaker de Modelos y Truncado RSS
#### Planeación y Causa Raíz
Se identificó que `fetchGmailJobs` ejecutaba llamadas síncronas secuenciales a Gemini (`UrlFetchApp.fetch`) hilo por hilo y reintentaba repetidamente modelos agotados (`HTTP 429`), provocando que la corrida superara el límite de 6 minutos (`360s`) de Google Apps Script antes de finalizar `[2/4] Gmail`. Además, feeds RSS extensos como `weworkremotely.com` superaban el límite `JAXP00010003` (`100,000`) de `XmlService.parse`.

#### Cambios Implementados
* **Added:** `UNAVAILABLE_GEMINI_MODELS`, `resetGeminiModelState()`, `getActiveGeminiModels()` y `fetchGeminiRawBatches` en [src/GeminiService.gs](src/GeminiService.gs) para descartar en esa corrida cualquier modelo que responda `429`/`404` y reutilizar lotes paralelos (`fetchAll`).
* **Changed:** Refactorizado [src/GmailService.gs](src/GmailService.gs) (`collectGmailEntries`, `runGmailAiBatch`, `fetchGmailJobs`) para analizar los correos recientes en un único lote paralelo en lugar de secuencial, optimizando también las expresiones regulares de limpieza HTML y reduciendo `MAX_GMAIL_AI_THREADS = 5`.
* **Added:** Presupuesto máximo de ejecución (`MAX_EXECUTION_MS = 270000`) en [src/Config.gs](src/Config.gs), [src/Main.gs](src/Main.gs) y [src/EnrichmentService.gs](src/EnrichmentService.gs) para resguardar tiempo suficiente hacia Gemini y Google Sheets.
* **Added:** `truncateLargeXmlFeed` en [src/TextSanitizer.gs](src/TextSanitizer.gs) para recortar feeds RSS/Atom >180 KB conservando los nodos más recientes sin exceder el límite JAXP.

---

## [2.8.3] - 2026-12-07
### 📬 Extracción Estructural por Bloques `[L#]` y Filtro de Calidad para Gmail
#### Planeación y Causa Raíz
Las vacantes originadas desde Gmail resultaban sistemáticamente más débiles que las de feeds RSS/JSON debido al doble truncamiento del correo (`7000` -> `3500` chars) saturado por URLs de seguimiento largas, un límite de solo `3` hilos procesados con IA (`aiCalls < 3`), snippets HTML cortados por atributos inline, ausencia de control mínimo tras `Deep Fetch` (o muros anti-bot/login) y un sesgo positivo artificial en `prioritizeCandidates`.

#### Cambios Implementados
* **Added:** `normalizeTrackingUrl`, `extractEmailLinksMap`, `prepareEmailForAi`, `resolveEmailJobLink` y `parseGmailMessage` en [src/GmailService.gs](src/GmailService.gs) para mapear enlaces limpios en tokens cortos `[L1]`, `[L2]`..., filtrar ruido UI (`Postularse`, `Ver empleo`), respetar saltos de bloque hasta `12,000` chars e inspeccionar los últimos mensajes recientes por hilo.
* **Changed:** Elevados `MAX_GMAIL_AI_THREADS = 8` y `MAX_DEEP_FETCH = 16` en [src/Config.gs](src/Config.gs); `extractEmailSnippet` elimina atributos HTML ruidosos antes de recortar la tarjeta y `buildHtmlJobMatch` descarta extractos vacíos (`< 30` chars) sin generar plantillas sintéticas.
* **Added:** `isBlockedOrLoginPage` y compuerta de contenido mínimo (`hasRealContent`) para vacantes de `Correo / Gmail` en [src/EnrichmentService.gs](src/EnrichmentService.gs), evitando que muros Cloudflare/login reemplacen descripciones o avancen vacantes sin requisitos reales.
* **Changed:** `prioritizeCandidates` en [src/Main.gs](src/Main.gs) penaliza teasers débiles de correo (`< 150` chars) y reserva el bono de prioridad a vacantes con descripción sustancial; ajustada la regla 5 de calidad en [src/GeminiService.gs](src/GeminiService.gs).

---

## [2.8.2] - 2026-12-05
### 🧹 Cero Auto-Validación por `"Global / Remoto"` y Etiquetado Limpio en Correos
#### Planeación y Causa Raíz
Se detectó que filas provenientes de Gmail o reparaciones históricas con la plantilla `"Oportunidad para ... en ... Consulta los detalles en el enlace oficial."` y `ubicacion: "Global / Remoto"` seguían apareciendo en el portal y duplicaban la palabra `"Remoto"` en ambas insignias (`Remoto` + `Global / Remoto`), ya que `stripSyntheticRemoteText` no limpiaba `"Global / Remoto"` al evaluar `hasRemoteIndications()`.

#### Cambios Implementados
* **Changed:** `stripSyntheticRemoteText` en [src/TextSanitizer.gs](src/TextSanitizer.gs) elimina también `"Global / Remoto"`, impidiendo que filas sin evidencia real en título o descripción se auto-validen como remotas.
* **Changed:** [src/DatabaseService.gs](src/DatabaseService.gs) (`sanitizeExistingRow`) descarta filas reparadas sin enlace o descripción válida y normaliza ubicaciones confirmadas a `Global` sin repetir `"/ Remoto"`.
* **Changed:** [src/GmailService.gs](src/GmailService.gs) deja de rellenar `"Global / Remoto"` por defecto en extractores IA/HTML/texto y conserva el dato real hasta su curaduría; [src/GeminiService.gs](src/GeminiService.gs) exige confirmación mundial en correos generales y emite `ubicacion: "Global"`.
* **Changed:** [src/WebController.gs](src/WebController.gs), [src/FeedsService.gs](src/FeedsService.gs) y [src/EnrichmentService.gs](src/EnrichmentService.gs) limpian `"/ Remoto"` de `ubicacion` para evitar insignias duplicadas.
* **Changed:** Versión actualizada a `2.8.2` en [src/Config.gs](src/Config.gs).

---

## [2.8.1] - 2026-12-05
### ⚡ Resiliencia Multi-Modelo en Gemini (`gemini-4-hydrogen` + Fallback Automático)
#### Planeación y Causa Raíz
El uso exclusivo de `gemini-3.1-flash-lite` en 5 lotes paralelos simultáneos (`GEMINI_BATCH_SIZE = 15`) generaba saturación por cuota/RPM (`429` / `503`) al no contar con respaldo automático hacia otros modelos vigentes de Google AI Studio.

#### Cambios Implementados
* **Added:** `GEMINI_MODELS_DEFAULT` (`["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.1-flash-lite"]`) y `getGeminiModelChain()` en [src/Config.gs](src/Config.gs), permitiendo definir un modelo principal personalizado mediante la propiedad de script `GEMINI_MODEL`.
* **Changed:** `fetchGeminiBatchesWithFallback`, `curateJobsWithGemini` y `callGeminiApi` en [src/GeminiService.gs](src/GeminiService.gs) ahora reintentan automáticamente los lotes fallidos (`429`, `503`, `404` o red) con el siguiente modelo disponible en la cadena.
* **Changed:** Aumentado `GEMINI_BATCH_SIZE` a `25` en [src/Config.gs](src/Config.gs) para reducir un 40% las peticiones paralelas por minuto sin recortar el tope de `75` candidatas.
* **Changed:** Actualizada la guía en [README.md](README.md) y subida la versión a `2.8.1` en [src/Config.gs](src/Config.gs).

---

## [2.8.0] - 2026-12-05
### 👁️ Contador de Vistas por Vacante y Marcador de Reporte (Pulgar Abajo / Expiración 24h)
#### Planeación y Causa Raíz
Se requería medir la tracción de cada vacante individualmente mostrando su número de vistas junto a la fecha y permitir a los visitantes reportar con un solo clic (`👎`) ofertas incorrectas o caducadas para ocultarlas automáticamente después de 1 día, evitando además que la ingesta diaria vuelva a importar una oferta reportada mientras siga en la ventana de 7 días.

#### Cambios Implementados
* **Added:** Columnas `Vistas` (Columna J) y `Fecha Reporte` (Columna K) con encabezados automáticos (`ensureTrackingHeaders`) y preservación retroactiva en [src/DatabaseService.gs](src/DatabaseService.gs).
* **Added:** `isReportExpired` en [src/TextSanitizer.gs](src/TextSanitizer.gs) (usando `HORAS_EXPIRACION_REPORTE = 24` en [src/Config.gs](src/Config.gs)) para ocultar automáticamente del portal web toda vacante cuyo reporte cumpla 1 día (24h).
* **Added:** `findJobRowByLink` y `updateJobMetric` con `LockService` en [src/DatabaseService.gs](src/DatabaseService.gs), expuestos mediante `registrarVistaVacante` y `reportarVacanteCaducada` en [src/WebController.gs](src/WebController.gs), garantizando bloqueo de reporte único tanto en servidor como en navegador.
* **Changed:** [src/PortalHtml.gs](src/PortalHtml.gs) muestra el badge `👁️` junto a la fecha, añade el botón accesible único `👎 Reportar` (deshabilitado tras marcarse o si ya fue reportada) y actualiza el botón principal a **`Ver Vacante ↗`**.
* **Removed:** Eliminado el archivo monolítico `codigo.gs`; el proyecto opera únicamente con los módulos desacoplados en `src/`.
* **Changed:** Versión actualizada a `2.8.0` en [src/Config.gs](src/Config.gs).

---

## [2.7.3] - 2026-12-04
### 🛡️ Retiro de Himalayas RSS y Purga Automática de Ofertas `United States only`
#### Planeación y Causa Raíz
Se confirmó mediante capturas reales (*Senior Statutory Reporting Accountant — Devoted Health*) que `himalayas.app` continuaba ingresando ofertas `"United States only"` al portal debido a:
1. Himalayas oculta su insignia geográfica fuera de la descripción RSS y utiliza renderizado cliente / bloqueos a fetch masivo, provocando que vacantes por encima de `MAX_DEEP_FETCH` o sin descarga pasaran sin verificación geográfica.
2. Las filas históricas de `himalayas.app` ya guardadas en Google Sheets tenían `ubicacion: "Global / Remoto"` asignada por Gemini, sin conservar `"United States only"` en el texto.

#### Cambios Implementados
* **Removed:** Retirada la fuente `https://himalayas.app/jobs/rss` de `RSS_FEEDS` en [src/Config.gs](src/Config.gs) y sustituidos esos cupos por categorías globales adicionales de WeWorkRemotely (`design`, `product`, `management-and-finance`).
* **Changed:** Aumentado `MAX_ENRICH_CANDIDATES` a `75` en [src/Config.gs](src/Config.gs) y el límite de lectura por feed a `100` en [src/FeedsService.gs](src/FeedsService.gs); marcado `RemoteOK` sin país como `worldwideConfirmed`.
* **Changed:** `isExcludedRole(title, text, location, link)` en [src/TextSanitizer.gs](src/TextSanitizer.gs) (propagado a [src/WebController.gs](src/WebController.gs), [src/DatabaseService.gs](src/DatabaseService.gs), [src/EnrichmentService.gs](src/EnrichmentService.gs), [src/GeminiService.gs](src/GeminiService.gs), [src/GmailService.gs](src/GmailService.gs) y [src/Main.gs](src/Main.gs)) bloquea de inmediato cualquier URL de `himalayas.app` sin confirmación explícita de alcance mundial, ocultando al instante las filas previas del portal web y purificándolas con `ejecutarLimpiezaDeDatos()`.
* **Changed:** [src/GeminiService.gs](src/GeminiService.gs) registra códigos HTTP de error si algún lote falla.
* **Changed:** Versión actualizada a `2.7.3` en [src/Config.gs](src/Config.gs) y compilado `codigo.gs`.

---

## [2.7.2] - 2026-12-04
### 🗂️ Propagación Completa de los 18 Nichos en Toda la Aplicación
#### Planeación y Causa Raíz
Al ampliar `getPromptNiches()` en [src/GeminiService.gs](src/GeminiService.gs) con nuevos verticales (Gestión de Proyectos, RRHH, Salud/Telemedicina, Legal/Cumplimiento, Entrenamiento de IA, Logística, Ciberseguridad/Auditoría y Bienes Raíces/Seguros), se detectaron tres ajustes necesarios:
1. `getPromptNiches()` superaba el límite arquitectónico de 30 líneas por función y contenía líneas duplicadas de los 10 nichos previos.
2. `PALABRAS_CLAVE` en [src/Config.gs](src/Config.gs) aún no incluía términos de los nuevos nichos, bloqueándolos en el prefiltro de [src/Main.gs](src/Main.gs) antes de llegar a Gemini.
3. `detectCategory` en [src/TextSanitizer.gs](src/TextSanitizer.gs) devolvía `"General"` para esas áreas cuando se invocaba desde [src/WebController.gs](src/WebController.gs) o [src/DatabaseService.gs](src/DatabaseService.gs).

#### Cambios Implementados
* **Refactored:** `PROMPT_NICHES_LIST` y `getPromptNiches()` en [src/GeminiService.gs](src/GeminiService.gs) eliminando duplicados bilingües y respetando el límite < 30 líneas por función.
* **Changed:** `PALABRAS_CLAVE` en [src/Config.gs](src/Config.gs) ampliado con palabras clave específicas para los 18 nichos permitidos.
* **Changed:** `CATEGORY_RULES` y `detectCategory` en [src/TextSanitizer.gs](src/TextSanitizer.gs) actualizados de forma tabular para clasificar los 18 nichos manteniendo prioridad exacta en categorías previas.
* **Changed:** Versión actualizada a `2.7.2` en [src/Config.gs](src/Config.gs) y compilado `codigo.gs`.

---

## [2.7.1] - 2026-12-04
### 🛡️ Bloqueo de `United States only` en Himalayas y Mayor Cobertura de Ofertas Worldwide
#### Planeación y Causa Raíz
Se identificó por qué aparecían vacantes `"United States only"` (como *Integration System Engineer II* de Himalayas) y por qué disminuyó drásticamente el volumen de ofertas válidas:
1. **Metadatos con namespace ocultos en RSS ([src/FeedsService.gs](src/FeedsService.gs)):** `extractRssNodeData` ignoraba etiquetas XML con namespace (`<himalayasJobs:locationRestriction>`) y rellenaba por defecto `Global / Remoto` antes de verificar si realmente aceptaban cualquier país.
2. **Omisión de Deep Fetch y recorte de `<header>` ([src/EnrichmentService.gs](src/EnrichmentService.gs)):** `needsDeepFetch` omitía vacantes de `himalayas.app` con descripción larga y `extractCleanPageText` eliminaba `<header>`, borrando las insignias `United States only`.
3. **Cuello de botella previo a curaduría ([src/Config.gs](src/Config.gs), [src/Main.gs](src/Main.gs)):** `MAX_ENRICH_CANDIDATES = 30` descartaba ofertas genuinas `Worldwide` de Remotive, RemoteOK y WeWorkRemotely sin priorizarlas antes del recorte.

#### Cambios Implementados
* **Added:** `extractRssRegionTags` en [src/FeedsService.gs](src/FeedsService.gs) para leer restricciones con cualquier namespace XML, y `worldwideConfirmed` mediante `isWorldwideText` en [src/TextSanitizer.gs](src/TextSanitizer.gs).
* **Changed:** [src/EnrichmentService.gs](src/EnrichmentService.gs) conserva `<header>` al limpiar HTML (captura `United States only`), inspecciona `himalayas.app` o vacantes sin confirmación mundial y aumenta `MAX_DEEP_FETCH` a `12`.
* **Changed:** [src/Config.gs](src/Config.gs) amplía `MAX_ENRICH_CANDIDATES` a `60`, Remotive a `limit=100` e incorpora categorías técnicas de WeWorkRemotely; [src/Main.gs](src/Main.gs) agrega `prioritizeCandidates` para priorizar Español y fuentes `Worldwide` confirmadas.
* **Changed:** `isRestrictedLocation` e `isRestrictedRegion` en [src/TextSanitizer.gs](src/TextSanitizer.gs) bloquean `united states only`, códigos ISO combinados (`GB`, `US, CA`) y evitan falsos positivos en descripciones globales sin restricción de país.
* **Changed:** Versión actualizada a `2.7.1` en [src/Config.gs](src/Config.gs) y compilado `codigo.gs`.

---

## [2.7.0] - 2026-12-03
### 🌍 Acceso Remoto Global Obligatorio (Sin Restricción de País ni Bloqueo de Idiomas)
#### Planeación y Causa Raíz
Se redefinió el criterio del portal para evitar cualquier regionalización cerrada y eliminar falsos descartes por detección de idiomas:
1. Toda vacante admitida debe ser 100% remota y accesible **desde cualquier parte del mundo** (`Global`, `Worldwide`, `Anywhere`, sin restricción de país ni zona cerrada).
2. El filtro regional debía rechazar ofertas atadas a cualquier país o región cerrada (UK, Brasil/SP, Filipinas/PH, EE.UU., Europa/EMEA, Canadá, Australia, ni un país individual).
3. El idioma **no** debe bloquear ofertas válidas globales: se prioriza Español en ordenamiento y presentación, permitiendo Inglés u otros idiomas cuando cumplen acceso remoto mundial.

#### Cambios Implementados
* **Changed:** `isExcludedRole` en [src/TextSanitizer.gs](src/TextSanitizer.gs) deja de descartar por idioma y se enfoca en rechazar ofertas presenciales/híbridas, fraudes o restringidas por país/región mediante `isRestrictedLocation` e `isRestrictedRegion` ampliados.
* **Changed:** [src/WebController.gs](src/WebController.gs) (`resolvePortalLanguage`, `buildPortalRow`, `getPortalData`) acepta `Español`, `Inglés` y `Otro`, oculta toda vacante con restricción de país/región y ordena mostrando Español primero.
* **Changed:** [src/PortalHtml.gs](src/PortalHtml.gs) activa por defecto la vista global ordenada (`Todas - Global`), mantiene pestañas `En Español` e `Inglés / Otros idiomas` y retira el filtro de países locales.
* **Changed:** [src/GeminiService.gs](src/GeminiService.gs), [src/FeedsService.gs](src/FeedsService.gs), [src/GmailService.gs](src/GmailService.gs), [src/EnrichmentService.gs](src/EnrichmentService.gs) y [src/DatabaseService.gs](src/DatabaseService.gs) normalizan a `Global / Remoto` y exigen alcance mundial sin restricción de país.
* **Changed:** Versión actualizada a `2.7.0` en [src/Config.gs](src/Config.gs) y compilado `codigo.gs`.

---

## [2.6.7] - 2026-12-03
### 🇵🇭🇧🇷 Refuerzo contra Portugués Sutil (`Pleno` / `SP`), Tagalog/Filipino y Filipinas
#### Planeación y Causa Raíz
Se identificaron casos reales en producción donde vacantes brasileñas y filipinas evadían los filtros previos:
1. Títulos en portugués sin tildes (`"Analista de Infraestrutura Cloud Pleno (Home Office/ Brasil)"`, `"Executivo de Contas - Pleno - Home Office SP"`) cuya descripción ya había sido resumida en español o inglés por Gemini con `ubicacion: "LATAM"`.
2. La expresión `(Home Office/ Brasil)` usaba separador `/` y no era capturada por el patrón de etiquetas del título ni por vocabulario léxico de portugués (`infraestrutura`, `executivo`, `contas`, `pleno`, `home office sp`).
3. Ofertas en filipino/tagalog o restringidas exclusivamente a Filipinas (`(PH)`, `Manila`, `Philippines only`).

#### Cambios Implementados
* **Added:** `hasFilipinoMarkers` y ampliación léxica de `hasPortugueseMarkers` (`infraestrutura`, `executivo`, `de contas`, `pleno`, `vendas`, `suporte`, `projetos`, `de dados`, `home office sp/rj`, etc.) en [src/TextSanitizer.gs](src/TextSanitizer.gs).
* **Changed:** `isRestrictedLocation` e `isRestrictedRegion` en [src/TextSanitizer.gs](src/TextSanitizer.gs) ahora aplican coincidencia directa de países/ciudades en el título sin depender de delimitadores, reconocen separadores `/` y códigos `SP`/`RJ`/`PH`, y bloquean ofertas restringidas a Filipinas/Manila/Cebu/PH.
* **Changed:** Endurecida la regla de [src/GeminiService.gs](src/GeminiService.gs) para impedir traducir vacantes de Brasil, Portugal o Filipinas.
* **Changed:** Versión actualizada a `2.6.7` en [src/Config.gs](src/Config.gs) y compilado `codigo.gs`.

---

## [2.6.6] - 2026-12-03
### 🌎 Bloqueo Estricto de Portugués y Regiones No-LATAM (UK, Brasil, US-only, Europa)
#### Planeación y Causa Raíz
Se detectó que reaparecieron vacantes en portugués y ofertas regionalizadas fuera del público objetivo (UK, Brasil, EE.UU. exclusivo o Europa):
1. `isForeignLanguage` en [src/TextSanitizer.gs](src/TextSanitizer.gs) detectaba neerlandés, alemán y francés, pero carecía de reglas para portugués (`ã`, `õ`, `ç`, `vaga`, `desenvolvedor`, `atendimento`, `não`, `você`, etc.).
2. Ningún módulo filtraba de forma determinista el campo de ubicación o restricciones geográficas de país (`UK`, `United Kingdom`, `Brazil`, `Brasil`, `US Only`, `EMEA`, `Europe`) en feeds, JSON-LD, base de datos o portal web.
3. `parseJobPostingNode` en [src/EnrichmentService.gs](src/EnrichmentService.gs) ignoraba `applicantLocationRequirements`.

#### Cambios Implementados
* **Added:** `hasPortugueseMarkers` y ampliación de `isForeignLanguage` en [src/TextSanitizer.gs](src/TextSanitizer.gs) para descartar vacantes redactadas en portugués o que exijan portugués.
* **Added:** `isRestrictedLocation` e `isRestrictedRegion` en [src/TextSanitizer.gs](src/TextSanitizer.gs), integradas en `isExcludedRole(title, text, location)` para bloquear ofertas restringidas a UK, Brasil, US-only, Europa/EMEA, Canadá y Australia.
* **Changed:** [src/EnrichmentService.gs](src/EnrichmentService.gs) extrae `applicantLocationRequirements` de `JSON-LD JobPosting` y descarta restricciones no-LATAM.
* **Changed:** [src/WebController.gs](src/WebController.gs), [src/DatabaseService.gs](src/DatabaseService.gs), [src/FeedsService.gs](src/FeedsService.gs), [src/GmailService.gs](src/GmailService.gs), [src/GeminiService.gs](src/GeminiService.gs) y [src/Main.gs](src/Main.gs) aplican `isExcludedRole(..., location)` en cada fase y refuerzan la instrucción en Gemini para excluir explícitamente Brasil/Portugués y Reino Unido.
* **Changed:** Versión actualizada a `2.6.6` en [src/Config.gs](src/Config.gs) y compilado `codigo.gs`.

---

## [2.6.5] - 2026-12-03
### 🎯 Cero Tolerancia a Vacantes Locales (Portal y Base de Datos 100% Remotos)
#### Planeación y Causa Raíz
Se detectó que seguían apareciendo vacantes locales en el portal web debido a tres causas:
1. `buildPortalRow` en [src/WebController.gs](src/WebController.gs) permitía renderizar vacantes sin confirmación remota (`modalidad: ""`) siempre que no incluyeran literalmente la palabra `"presencial"`.
2. `normalizeModality` y `sanitizeExistingRow` en [src/DatabaseService.gs](src/DatabaseService.gs) persistían filas con `modalidad: ""` en lugar de rechazarlas cuando faltaban indicios remotos reales.
3. El esquema de salida en [src/GeminiService.gs](src/GeminiService.gs) admitía `modalidad: ""` y `FeedsService.gs` aceptaba la modalidad `remote_local` de GetOnBoard.

#### Cambios Implementados
* **Added:** Función `isConfirmedRemote` y ampliación de marcadores locales/oficina en `isPresentialJob` dentro de [src/TextSanitizer.gs](src/TextSanitizer.gs) (`in-office`, `esquema presencial`, `disponibilidad para trasladarse`, `radicar en`, etc.).
* **Changed:** [src/WebController.gs](src/WebController.gs) (`buildPortalRow`) oculta automáticamente (`return null`) toda fila histórica o actual que no pase `isConfirmedRemote()`, mostrando únicamente vacantes `Remoto` confirmadas.
* **Changed:** [src/DatabaseService.gs](src/DatabaseService.gs) (`normalizeModality` y `sanitizeExistingRow`) rechaza cualquier vacante sin confirmación remota y permite purgar filas locales existentes mediante `ejecutarLimpiezaDeDatos()`.
* **Changed:** [src/GeminiService.gs](src/GeminiService.gs), [src/FeedsService.gs](src/FeedsService.gs), [src/GmailService.gs](src/GmailService.gs) y [src/EnrichmentService.gs](src/EnrichmentService.gs) restringen el pipeline a `modalidad: "Remoto"`, descartan `remote_local` en GetOnBoard y validan indicios reales en respuestas IA de Gmail.
* **Changed:** Versión actualizada a `2.6.5` en [src/Config.gs](src/Config.gs) y compilado `codigo.gs`.

---

## [2.6.4] - 2026-12-03
### 🔐 Migración de `SPREADSHEET_ID` / `SHEET_NAME` a Propiedades del Script y Saneamiento de Rutas
#### Planeación y Causa Raíz
Se detectó que el identificador real de Google Sheets (`SPREADSHEET_ID`) y el nombre de la pestaña (`SHEET_NAME`) permanecían declarados en texto plano dentro de [src/Config.gs](src/Config.gs) y compilados en `codigo.gs`, además de enlaces locales absolutos en el historial de cambios.

#### Cambios Implementados
* **Security:** Eliminadas las constantes hardcodeadas `SPREADSHEET_ID` y `SHEET_NAME` de [src/Config.gs](src/Config.gs); ahora se resuelven en tiempo de ejecución mediante `PropertiesService.getScriptProperties()` en el helper centralizado `getTargetSheet()`.
* **Changed:** [src/DatabaseService.gs](src/DatabaseService.gs) y [src/WebController.gs](src/WebController.gs) unifican la apertura de la hoja de cálculo llamando a `getTargetSheet()` (con fallback seguro a `SpreadsheetApp.getActiveSpreadsheet()` cuando el script está vinculado).
* **Changed:** Actualizada la guía de replicación en [README.md](README.md) para configurar `GEMINI_API_KEY`, `SPREADSHEET_ID` y `SHEET_NAME` en *Propiedades del Script*, y convertidos los enlaces de `CHANGELOG.md` a rutas relativas compatibles con GitHub.
* **Changed:** Versión actualizada a `2.6.4` en [src/Config.gs](src/Config.gs) y recompilado `codigo.gs`.

---

## [2.6.3] - 2026-12-03
### 🛡️ Restricción de Publicación de Lineamientos Internos y Herramientas Locales
#### Planeación y Causa Raíz
Se detectó que los lineamientos internos de desarrollo y las herramientas locales de compilación y pruebas seguían rastreados en el repositorio público y citados en la documentación técnica, aunque no forman parte del runtime necesario en Google Apps Script para quienes replican el proyecto.

#### Cambios Implementados
* **Removed:** Exclusión y purga del historial Git de los lineamientos internos de desarrollo y herramientas locales de compilación y pruebas (manteniéndose intactos únicamente en el entorno local).
* **Changed:** Actualización de [.gitignore](.gitignore) para impedir el rastreo de dichos archivos internos y utilidades locales.
* **Changed:** Limpieza de [README.md](README.md) y `CHANGELOG.md` eliminando referencias a lineamientos y utilidades exclusivas del entorno de desarrollo local.
* **Changed:** Versión actualizada a `2.6.3` en `src/Config.gs` y compilado `codigo.gs`.

---

## [2.6.2] - 2026-12-03
### 🔒 Saneamiento del Repositorio Público y Exclusión de Datos/Skills Privados
#### Planeación y Causa Raíz
Se detectó que los respaldos `.csv` con vacantes propias y los archivos de habilidades locales (`SKILL.md` / `.agents/`) estaban rastreados en Git y documentados en `README.md`. Para que cualquier replicación del proyecto parta únicamente de los datos propios del usuario final, estos archivos no deben residir en el repositorio remoto.

#### Cambios Implementados
* **Removed:** Exclusión y purga del historial Git de `*.csv`, `SKILL.md` y `.agents/` (manteniéndose intactos únicamente en el entorno local).
* **Changed:** Actualización de [.gitignore](.gitignore) añadiendo `*.csv`, `SKILL.md`, `.agents/`, `.env`, `*.pem` y `*.key`.
* **Changed:** Limpieza de [README.md](README.md) eliminando referencias a los archivos CSV y skills internos, e indicando configurar `SPREADSHEET_ID` y `PALABRAS_CLAVE` con datos propios.
* **Changed:** Versión actualizada a `2.6.2` en `src/Config.gs` y compilado `codigo.gs`.

---

## [2.6.1] - 2026-12-03
### ⚡ Optimización de Rendimiento y Prevención de Timeouts (> 283s -> ~15–35s)
#### Planeación y Causa Raíz
La ejecución de `importarVacantesDiarias()` superaba los 283 segundos (cerca del límite de 6 min de Google Apps Script) por tres cuellos de botella:
1. **Caída secuencial en `executeConcurrentRequests` (`FeedsService.gs`):** Si una sola URL entre 30 en `UrlFetchApp.fetchAll()` fallaba por DNS, SSL o timeout, el bloque `catch` reintentaba todas las URLs una por una de forma secuencial (pudiendo acumular ~200+ segundos).
2. **Deep Fetch sobre sitios con Cloudflare / muros de login (`EnrichmentService.gs`):** Se consultaban páginas HTML de `linkedin.com`, `indeed`, `remoteok`, `jobicy`, `weworkremotely` cuando la descripción tenía `< 700` caracteres, provocando bloqueos y reintentos lentos.
3. **Llamadas secuenciales a Gemini en `GmailService.gs` y `GeminiService.gs`:** Hasta 15 llamadas secuenciales por hilo de correo + 3 lotes secuenciales de curaduría.

#### Cambios Implementados
* **Fixed:** `executeConcurrentRequests` en [src/FeedsService.gs](src/FeedsService.gs) ahora ejecuta bloques pequeños de 5 peticiones, permite `allowRetry = false` (fail-fast en enriquecimiento) y limita los reintentos a una ventana máxima de 15 segundos (`retryRequestChunk`).
* **Changed:** `needsDeepFetch` y `enrichCandidateJobs` en [src/EnrichmentService.gs](src/EnrichmentService.gs) omiten dominios con muros anti-bot/Cloudflare y limitan las descargas HTML a un tope de `MAX_DEEP_FETCH = 8` URLs.
* **Changed:** [src/GmailService.gs](src/GmailService.gs) prefiltra hilos por palabras clave antes de invocar la IA y limita a máximo 3 llamadas IA por ciclo; [src/GeminiService.gs](src/GeminiService.gs) envía todos los lotes en paralelo con `UrlFetchApp.fetchAll` (`GEMINI_BATCH_SIZE = 15`).
* **Added:** Telemetría de tiempos por fase (`[1/4] Feeds`, `[2/4] Gmail`, `[3/4] Enriquecimiento`, `[4/4] Gemini + Sheets`) en [src/Main.gs](src/Main.gs).
* **Added:** Verificación de `needsDeepFetch` (34 validaciones, 100% passing) y compilado `codigo.gs` `v2.6.1`.

---

## [2.6.0] - 2026-12-03
### 🧠 Análisis Profundo (Deep Fetch + JSON-LD), Rediseño de Gmail y Lotes Pequeños con Schema Estricto
#### Planeación y Causa Raíz
Se identificaron 3 debilidades estructurales en versiones previas que permitían la entrada de vacantes presenciales y obligaban a correcciones manuales:
1. **Filtro permisivo en fuentes mixtas y recorte de 450 caracteres:** Permitir vacantes sin confirmación remota y cortar las descripciones en 450 caracteres ocultaba la modalidad real ("presencial en oficinas...") que aparecía más abajo en la oferta.
2. **Ruido por extracción cruda de `<a>` en `GmailService.gs`:** Capturar todos los enlaces HTML de boletines traía botones UI (*"Ver empleo"*, *"Postularse"*), títulos sucios y snippets fragmentados.
3. **Lotes gigantes en Gemini (60 vacantes/llamada) sin `responseSchema`:** La IA recibía poca información y devolvía análisis superficiales.

#### Cambios Implementados
* **Added:** Nuevo módulo [src/EnrichmentService.gs](src/EnrichmentService.gs) con descarga paralela (`enrichCandidateJobs`), extracción automática de **`schema.org/JobPosting` (`JSON-LD`)** (confirmando `jobLocationType: TELECOMMUTE`, empresa real, salario y ubicación física) y limpieza HTML completa hasta 1,800 caracteres, descartando ofertas presenciales ocultas antes de llamar a Gemini.
* **Changed:** Rediseño de [src/GmailService.gs](src/GmailService.gs): agrega `cleanEmailHtmlToText` y `extractEmailJobsWithAi` para que Gemini lea el correo completo estructurado, ignore botones UI/ruido y empareje correctamente empresa, título, enlace y modalidad (con respaldo determinista libre de botones UI).
* **Changed:** Whitelist estricta en [src/FeedsService.gs](src/FeedsService.gs) y [src/TextSanitizer.gs](src/TextSanitizer.gs) (`isTrustedRemoteSource`): las fuentes mixtas sin confirmación remota se descartan y los feeds pasan hasta 1,800 caracteres limpios de descripción.
* **Changed:** Análisis profundo en [src/GeminiService.gs](src/GeminiService.gs): lotes pequeños (`GEMINI_BATCH_SIZE = 12`), `responseSchema` OpenAPI estricto y filtrado por `es_remoto_confirmado` + `nivel_confianza` (`alta`/`media`).
* **Changed:** [src/Main.gs](src/Main.gs) integra `enrichCandidateJobs` antes de `curateJobsWithGemini`; [src/Config.gs](src/Config.gs) añade `MAX_ENRICH_CANDIDATES`, `GEMINI_BATCH_SIZE` y exclusión de oficios físicos no teletrabajables.
* **Changed:** Actualizado [README.md](README.md) y batería de validación (33 verificaciones automatizadas); compilado `codigo.gs` `v2.6.0`.

---

## [2.5.7] - 2026-12-01
### 📅 Corrección Integral de Fechas (Unix Seconds, DD/MM/YYYY, Desfase GMT-6 y Ordenamiento Web)
#### Planeación y Causa Raíz
Se detectaron múltiples fallos en el manejo, normalización y filtrado de fechas:
1. **Desfase de -1 día en cadenas `YYYY-MM-DD`:** `new Date("2026-11-30")` se interpretaba como medianoche UTC; al formatearse a `GMT-6`, retrocedía a `"2026-11-29"`.
2. **Timestamps Unix en segundos (Arbeitnow / RemoteOK):** Valores numéricos de 10 dígitos (`created_at`, `epoch`) eran tratados como milisegundos, generando fechas de `1970-01-21` y descartando vacantes válidas.
3. **Formatos regionales `DD/MM/YYYY`:** Celdas en Google Sheets o feeds en español con formato `DD/MM/YYYY` arrojaban `Invalid Date` en `WebController.gs` y `isRecentDate()`, ocultando filas válidas en el portal.
4. **Falta de normalización al persistir y ordenar:** `DatabaseService.gs` no estandarizaba fechas devueltas por Gemini ni filas históricas, y `WebController.gs` no ordenaba cronológicamente los resultados.

#### Cambios Implementados
* **Added:** `parseYmdDate(rawDate)` en `src/TextSanitizer.gs` con soporte nativo para objetos `Date`, timestamps Unix en segundos/milisegundos, `YYYY-MM-DD` (sin desfase UTC), `DD/MM/YYYY` / `DD-MM-YYYY` y RFC 822 / ISO-8601 en `GMT-6`.
* **Fixed:** `isRecentDate` y `normalizeDate` en `src/TextSanitizer.gs` comparan días calendario exactos en `GMT-6` sin deriva horaria.
* **Changed:** `src/WebController.gs` normaliza cualquier formato de `row[0]` mediante `parseYmdDate` y ordena las tarjetas de la fecha más reciente a la más antigua.
* **Changed:** `src/DatabaseService.gs` y `src/FeedsService.gs` normalizan fechas con `parseYmdDate` y soportan `job.epoch`.
* **Added:** Respaldo inicial con Git (`.gitignore` e historial local en rama `main`).
* **Added:** Pruebas de regresión de fechas (30 validaciones, 100% passing).
* **Changed:** Versión actualizada a `2.5.7` en `src/Config.gs` y compilado en `codigo.gs`.

---

## [2.5.6] - 2026-12-01
### 🧹 Limpieza de Textos Sintéticos Heredados ("Oportunidad remota", "General / Remoto") y Aislamiento de Digest Gmail
#### Planeación y Causa Raíz
A pesar de la validación condicional por indicios, vacantes presenciales o locales como `"Auxiliar de cafe - La Comer"` seguían mostrando `[Remoto]`, `[LATAM / Remoto]`, `[General / Remoto]` y el texto `"Oportunidad remota para Auxiliar de cafe..."`.
Se detectaron tres causas en los datos y extractores:
1. **Auto-contaminación por plantillas sintéticas:** Versiones previas de `DatabaseService.gs` escribieron en Google Sheets la frase `"Oportunidad remota para X en Y..."` cuando faltaba descripción; al leerla, `hasRemoteIndications()` encontraba la palabra `"remota"` de nuestra propia plantilla y reactivaba la etiqueta `[Remoto]`.
2. **Categoría por defecto engañosa:** `detectCategory()` retornaba `"General / Remoto"`, imprimiendo la palabra `Remoto` en la etiqueta de categoría aun cuando la oferta no era remota.
3. **Contaminación en resúmenes de correo (Gmail):** El asunto del correo (`"Vacantes remotas"`) y el corte largo hacia la siguiente etiqueta `<a>` contagiaban la marca `"Remoto"` a otras ofertas del mismo correo.

#### Cambios Implementados
* **Added:** `stripSyntheticRemoteText` y `cleanSyntheticReqs` en `src/TextSanitizer.gs` para ignorar frases autogeneradas heredadas (`"Oportunidad remota para/en..."`, `"Vacante remota en..."`, `"LATAM / Remoto"`, `"General / Remoto"`) al evaluar indicios reales, y sanear dichos textos cuando la oferta no es remota.
* **Changed:** `detectCategory` en `src/TextSanitizer.gs` ahora usa `"General"` (en vez de `"General / Remoto"`) como categoría base; `WebController.gs` y `DatabaseService.gs` normalizan `"General / Remoto"` -> `"General"` y limpian `"Oportunidad remota"` cuando `!isRemote`.
* **Fixed:** `src/GmailService.gs` (`extractEmailSnippet` y `buildHtmlJobMatch`) aísla el contexto deteniéndose antes del siguiente enlace `<a ...>` y no utiliza el asunto general del correo digest para marcar como remotas las ofertas individuales de su cuerpo.
* **Added:** Pruebas de regresión exactas para el caso `"Auxiliar de cafe | La Comer"` y aislamiento de correos digest.
* **Changed:** Versión actualizada a `2.5.6` en `src/Config.gs` y compilado en `codigo.gs`.

---

## [2.5.5] - 2026-11-30
### 🏷️ Etiqueta "Remoto" Condicional Basada en Indicios Reales (Español e Inglés)
#### Planeación y Causa Raíz
Se identificaron fallas combinadas tanto en la captura de vacantes remotas como en el etiquetado forzado de `"Remoto"`:
1. **Etiquetado forzado sin indicios (`WebController.gs`, `DatabaseService.gs`, `GeminiService.gs`, `PortalHtml.gs`):** Todas las vacantes —tanto en español como en inglés— recibían forzosamente `modalidad: "Remoto"` y la ubicación genérica `"LATAM / Remoto"`, mostrando la etiqueta azul `Remoto` en el portal incluso cuando la oferta no contenía ningún indicio de trabajo remoto.
2. **Desincronización y fragilidad de detección (`TextSanitizer.gs`, `GmailService.gs`, `FeedsService.gs`):** Faltaban `isPresentialJob` e `isExplicitlyRemote` en `TextSanitizer.gs`, el corte de snippet HTML en Gmail (`+220` chars) perdía contexto entre etiquetas de tabla, y no se leían las banderas nativas `remote` de GetOnBoard y Arbeitnow.

#### Cambios Implementados
* **Added:** `hasWordMatch` y `hasRemoteIndications(title, description, location)` en `src/TextSanitizer.gs`, ignorando el valor heredado `'LATAM / Remoto'`, reconociendo puntuación (`(Remoto)`, `[Remote]`) y evitando falsos positivos como `"Azure Virtual Desktop"` o `"Zona de trabajo: Home Office"`.
* **Changed:** `src/WebController.gs` (`buildPortalRow`) y `src/PortalHtml.gs`: la etiqueta `Remoto` (`badge-mod`) se asigna y renderiza **únicamente** cuando la vacante en español o en inglés tiene indicios reales de ser remota; de lo contrario, se omite el badge y se limpia `"/ Remoto"` de la ubicación.
* **Changed:** `src/GeminiService.gs`, `src/DatabaseService.gs`, `src/FeedsService.gs` y `src/GmailService.gs`: solo declaran `"Remoto"` cuando hay indicios textuales o banderas explícitas de API (`remote: true`), dejando `""` si no existen indicios, manteniendo el descarte de ofertas presenciales/híbridas y ampliando el snippet HTML de Gmail (`-150` a `+600` chars).
* **Fixed:** `src/Main.gs` evalúa `isExcludedRole(job.title, job.description)` incluyendo descripción.
* **Added:** Pruebas multi-módulo verificando Español e Inglés con y sin indicios remotos, `PortalHtml.gs`, `FeedsService.gs`, `GmailService.gs` y `DatabaseService.gs`.
* **Changed:** Versión actualizada a `2.5.5` en `src/Config.gs` y compilado en `codigo.gs`.

---

## [2.5.3] - 2026-11-26
### 🚫 Filtro Estricto de Presencialidad y Garantía de Empleo 100% Remoto
#### Planeación y Causa Raíz
Se detectó que vacantes presenciales o híbridas en español se mostraban en la plataforma, provenientes principalmente de alertas de correo electrónico (Gmail).
La investigación identificó 4 factores estructurales:
1. **Alertas mixtas en Gmail:** Plataformas generalistas (Indeed, OCC, Computrabajo) envían ofertas locales para sucursales, oficinas o tiendas que coincidían con las palabras clave de nicho (ej. Ventas o Atención a Clientes).
2. **Asignación ciega de ubicación:** `GmailService.gs` forzaba `location: 'LATAM / Remoto'` en todas las vacantes crudas de correo sin verificar su modalidad real.
3. **Ausencia de instrucción excluyente en Gemini:** El System Prompt de `GeminiService.gs` admitía vacantes por región y nicho, pero no ordenaba descartar vacantes presenciales o híbridas.
4. **Falta de filtrado en el portal:** `WebController.gs` renderizaba cualquier fila existente en Google Sheets, mostrando tarjetas con badge `Presencial`.

#### Cambios Implementados
* **Added:** `isPresentialJob(title, text)` e `isExplicitlyRemote(text)` en `src/TextSanitizer.gs` para identificar términos de trabajo físico (`presencial`, `en sitio`, `en oficina`, `en sucursal`, `híbrido`, etc.) y confirmar teletrabajo (`remoto`, `home office`, `teletrabajo`, `desde casa`, etc.).
* **Fixed:** Enriquecimiento de `isExcludedRole` en `src/TextSanitizer.gs` para descartar automáticamente cualquier vacante que requiera asistencia presencial obligatoria.
* **Changed:** Ingesta defensiva en `src/GmailService.gs` (`buildHtmlJobMatch` y `extractPlainTextJob`): descarta ofertas de correo que mencionen presencia física y exige mención explícita de teletrabajo para alertas de bolsas generalistas.
* **Changed:** Regla terminante en `src/GeminiService.gs` (`getPromptRules`): instruye a Gemini a descartar inmediatamente cualquier puesto presencial o híbrido, garantizando que el 100% de las vacantes aprobadas sean de teletrabajo.
* **Added:** Escudo defensivo en `src/WebController.gs` (`buildPortalRow`): oculta dinámicamente del portal web cualquier vacante histórica que tenga `modalidad: "Presencial"` o `"Híbrido"` o marcadores de presencialidad.
* **Added:** Modularización de `resolvePortalLanguage` en `src/WebController.gs` asegurando cumplimiento estricto de la regla de < 30 líneas por función.
* **Fixed:** Validación preventiva en `src/DatabaseService.gs` (`sanitizeJobRow` y `sanitizeExistingRow`) para no persistir filas presenciales.
* **Added:** 4 nuevas pruebas unitarias (24 pruebas en total, 100% passing).
* **Changed:** Archivo maestro `codigo.gs` compilado y actualizado a versión 2.5.3 (57,887 bytes).

---

## [2.5.2] - 2026-11-25
### ⏱️ Desacoplamiento de Ventanas de Ingesta (7 días) y Visualización Web (15 días)
#### Planeación y Causa Raíz
Se requería optimizar el procesamiento diario de vacantes para no malgastar recursos analizando ofertas viejas en los feeds, pero a la vez permitir que los usuarios del portal web consulten las ofertas durante 15 días completos antes de que expiren y se oculten automáticamente.

#### Cambios Implementados
* **Added:** Parámetros independientes en `src/Config.gs`:
  - `DIAS_MAXIMOS_FEEDS = 7`: Al revisar feeds RSS/JSON y Gmail, solo se analizan vacantes de hasta 7 días anteriores (`newer_than:7d`).
  - `DIAS_MAXIMOS_PORTAL = 15`: En el portal web (`WebController.gs`), las ofertas se muestran durante 15 días y, tras cumplirse ese plazo, se ocultan automáticamente.
* **Fixed:** Fortalecimiento de `isRecentDate` en `src/TextSanitizer.gs` para descartar de inmediato fechas vacías o inválidas.
* **Added:** Suite de 20 pruebas unitarias.
* **Changed:** Archivo maestro `codigo.gs` actualizado a versión 2.5.2 (55,251 bytes).

---

## [2.5.1] - 2026-11-25
### 🛡️ Reversión de Funciones de Truncado XML y Restauración de Feeds
#### Planeación y Causa Raíz
Una modificación experimental (`sanitizeHugeEntities`) que buscaba recortar descripciones largas a 3,000 caracteres rebanó la etiqueta de cierre `]]>` de los bloques `<![CDATA[ ... ]]>`, provocando fallos en Jobicy y Himalayas (`The element type "content:encoded" must be terminated by the matching end-tag`). Además, partió entidades HTML intermedias (`&gt;` transformado en `&g...`) provocando caídas en WeWorkRemotely.

#### Cambios Implementados
* **Removed:** Eliminación total de `sanitizeHugeEntities` y `limitXmlItems` en `src/TextSanitizer.gs`, preservando la versión robusta y limpia de `sanitizeXml` que purga comentarios dobles (`--`), scripts, estilos y caracteres ilegales sin alterar secciones CDATA ni entidades XML.
* **Changed:** Archivo maestro `codigo.gs` actualizado a versión 2.5.1.

---

## [2.5.0] - 2026-11-25
### 🚀 Pipeline Automatizado de Build/Tests y Desambiguación de Nichos
#### Planeación y Causa Raíz
1. **Colisión de Subcadenas y Prioridad de Nichos en `detectCategory`:**
   - La búsqueda de `"ia "` provocaba que palabras que terminan en "ia" (como *"auditoría"*, *"gerencia"*, *"ingeniería"*) clasificaran falsamente puestos en *"IA y Datos"*.
   - El título *"Sales Development Representative (SDR)"* era categorizado erróneamente en *"Desarrollo de Software"*.
   - El puesto *"Asistente Virtual y Data Entry"* coincidía con "data" en *"IA y Datos"*.

#### Cambios Implementados
* **Fixed:** Refinamiento estricto de `detectCategory` en `src/TextSanitizer.gs`:
  - Se utilizó frontera de palabra con regex `/(?:^|[^a-z0-9])(?:ia|ai)(?:[^a-z0-9]|$)/` eliminando falsos positivos con palabras como "auditoría".
  - Se reordenó la evaluación priorizando *Ciberseguridad y Soporte TI* y *Ventas y SDR* sobre *Desarrollo de Software*.
  - Se garantizó la precedencia de "Data Entry" dentro de *Asistencia Virtual*.
* **Added:** Validaciones unitarias automatizadas y generación consolidada de `codigo.gs` con inyección dinámica de versión y verificación con Node.js VM.

---

## [2.4.3] - 2026-11-22
### 🇧🇪 Filtro Estricto de Idiomas Europeos no Admitidos y Desambiguación de Preposiciones
#### Planeación y Causa Raíz
Se detectó una vacante de la empresa belga Engiflex (*"NIS2 IT System Engineer voor Asset Management en Platformsecurity"*) categorizada con la etiqueta `[ 🇪🇸 Español ]`.
La investigación reveló dos causas:
1. **Falso positivo por preposición ambigua (`" en "`):** En neerlandés/flamenco (idioma oficial en Flandes/Bélgica), la conjunción `" en "` significa "y" (*Asset Management en Platformsecurity*). El clasificador contenía `" en "` dentro de `hasSpanishTitleMarkers`, provocando que cualquier título en neerlandés con la conjunción "en" fuera erróneamente clasificado como español.
2. **Aprobación de vacantes en idiomas no objetivos:** Feeds europeos como Arbeitnow incluyen ofertas locales de la Unión Europea (Bélgica, Países Bajos, Alemania) en neerlandés/alemán. La IA de Gemini traducía el resumen al español y aprobaba la vacante asignando "LATAM / Remoto", cuando en realidad son vacantes exclusivas para residentes europeos bajo regulaciones locales (como la directiva NIS2).

#### Cambios Implementados
* **Added:** Función `isForeignLanguage(title, text)` en `src/TextSanitizer.gs` que detecta vocabulario estructural de idiomas extranjeros no permitidos:
  - *Neerlandés / Flamenco (Bélgica y Países Bajos):* `voor`, `gezocht`, `vacature`, `medewerker`, `ervaring`, `beheerder`, `ontwikkelaar`, `solliciteer`, etc.
  - *Alemán:* `für`, `gesucht`, `stellenangebot`, `entwickler`, `mitarbeiter`, etc.
  - *Francés:* `pour`, `recrute`, `recherche`, `developpeur`, `stagiaire`, etc.
* **Changed:** En `hasSpanishTitleMarkers()`, se eliminó el token aislado `" en "` y se sustituyó por marcadores contextuales unívocos (`en linea`, `en remoto`, `en espanol`, `especialista`, `experto`, `gerente`), previniendo colisiones con el neerlandés.
* **Changed:** Ingesta y filtrado preventivo:
  - `isExcludedRole()` ahora descarta de inmediato cualquier vacante con `isForeignLanguage() == true` antes de pasar por Gemini.
  - `buildPortalRow()` en `WebController.gs` omite automáticamente del portal web cualquier vacante en idiomas no permitidos.
  - `sanitizeExistingRow()` en `DatabaseService.gs` descarta estas vacantes durante la depuración de base de datos.
  - `getPromptRules()` en `GeminiService.gs` instruye expresamente a Gemini a descartar vacantes en neerlandés/flamenco/belga, alemán, francés o portugués.
* **Changed:** Archivo consolidado `codigo.gs` recompilado y verificado al 100%.

---

## [2.4.2] - 2026-11-22
### 🚫 Detección de HTML Falso y Eliminación de Scripts Inyectados en Feeds
#### Planeación y Causa Raíz
Al procesar `https://bolsadetrabajo.com/rss`, se produjo la siguiente excepción:
`Caught SAXException: org.xml.sax.SAXParseException; lineNumber: 213; columnNumber: 56; Attribute name "async" associated with an element type "script" must be followed by the ' = ' character.`
En la especificación HTML5, atributos booleanos como `<script async src="...">` son válidos. Sin embargo, en la gramática estricta de XML (W3C XML 1.0), **todo atributo debe tener obligatoriamente un valor entre comillas** (`async="true"` o `async="async"`). Plataformas CMS o redes de publicidad (como Google AdSense o scripts de analítica) a menudo inyectan etiquetas `<script async>` dentro de la plantilla del feed RSS o devuelven una página HTML en lugar de XML puro, haciendo que el parser SAX colapse de inmediato.

#### Cambios Implementados
* **Added:** Función de guarda `isHtmlDocument(xml)` en `src/TextSanitizer.gs` que detecta páginas web HTML devueltas por error (`<!doctype html` o `<html`) y las descarta limpiamente sin generar excepciones.
* **Fixed:** Enriquecimiento de `sanitizeXml` para purgar de raíz etiquetas `<script>`, `<style>` y `<noscript>` completas o huérfanas mediante expresiones regulares antes del análisis XML.
* **Changed:** Archivo consolidado `codigo.gs` recompilado y validado sintácticamente.

---

## [2.4.1] - 2026-11-22
### 🛡️ Depuración de Comentarios XML y Caracteres de Control Ilegales en Feeds
#### Planeación y Causa Raíz
Al consultar feeds RSS como `https://bolsadetrabajo.com/rss`, el motor SAX de Google Apps Script (`XmlService.parse()`) arrojaba la excepción:
`Caught SAXException: org.xml.sax.SAXParseException; lineNumber: 221; columnNumber: 7; The string "--" is not permitted within comments.`
De acuerdo con la especificación W3C XML 1.0 (Sección 2.5), los comentarios XML delimitados por `<!--` y `-->` tienen terminantemente prohibido incluir la secuencia de doble guion (`--`) en su interior. Plataformas como WordPress, plugins de caché (WP Rocket, W3 Total Cache) o generadores de feeds suelen insertar comentarios de depuración con separadores visuales (ej. `<!-- ---------- -->` o `<!-- Cache info -- 12 queries -->`). Al no eliminarse antes del parseo, el parser estricto de Java abortaba el procesamiento del feed completo.

#### Cambios Implementados
* **Fixed:** En `src/TextSanitizer.gs`, la función `sanitizeXml` ahora purga proactivamente todos los bloques de comentarios XML/HTML mediante `.replace(/<!--[\s\S]*?-->/g, "")`, previniendo excepciones por doble guion o comentarios malformados sin alterar el contenido de las vacantes.
* **Added:** Eliminación de caracteres de control ASCII ilegales en XML 1.0 (`[\x00-\x08\x0B\x0C\x0E-\x1F]`), evitando caídas por bytes nulos o corrupciones en descripciones de feeds.
* **Changed:** Archivo maestro `codigo.gs` recompilado y validado sintácticamente al 100%.

---

## [2.4.0] - 2026-11-22
### 🎯 Motor Heurístico Multi-Capa de Detección de Idioma y Desacoplamiento de Gemini
#### Planeación y Causa Raíz
Los usuarios detectaron que ofertas en inglés procedentes de bolsas anglosajonas (ej. Himalayas, Jobicy, RemoteOK, WWR) se mostraban en la pestaña `[ 🇪🇸 En Español ]` con la etiqueta de idioma `🇪🇸 Español`.
La investigación reveló cuatro fallas estructurales:
1. **Contaminación por resumen de IA:** Gemini generaba siempre el resumen de requisitos en español. `DatabaseService.gs` evaluaba el idioma combinando `${title} ${reqs}`, provocando que los conectores en español del resumen sesgaran a "Español" a vacantes 100% en inglés.
2. **Empate por omisión:** En `TextSanitizer.gs`, la evaluación `scoreEs >= scoreEn ? "Español" : "Inglés"` asignaba "Español" cuando una oferta tenía 0 conectores detectados (ej. *"Senior UI & UX Designer"* o *"lemon.io"* arrojaban 0 >= 0 = true).
3. **Ausencia de priores de dominio:** Portales internacionales exclusivamente en inglés no se aprovechaban como heurística previa.
4. **Desfase en filas históricas:** Las 381 filas existentes carecían de la columna 8 (`Idioma`) y se evaluaban al vuelo con la función defectuosa.

#### Cambios Implementados
* **Added:** Clasificador determinista multi-capa en `TextSanitizer.gs` (`detectLanguage(title, link, rawDesc)`):
  - *Capa 1 (Priores de dominio):* `isEnglishDomain()` identifica fuentes nativas en inglés (`jobicy.com`, `remoteok.com`, `weworkremotely.com`, `nodesk.co`, `himalayas.app`, `remotive.com`, `arbeitnow.com`, `jobs.wordpress.net`, `freelancer.com`, `lemon.io`).
  - *Capa 2 (Marcadores de título ES):* `hasSpanishTitleMarkers()` detecta términos inequívocamente en español (`desarrollador`, `asistente`, `ejecutivo`, `analista`, `servicio al cliente`, `atencion al cliente`, `ventas`, `facturacion`, `cobranza`, `contable`, `disenador`, etc.).
  - *Capa 3 (Vocabulario de título EN):* `hasEnglishTitleMarkers()` detecta cargos en inglés (`engineer`, `developer`, `designer`, `manager`, `lead`, `specialist`, `analyst`, `coordinator`, etc.).
  - *Capa 4 (Densidad de conectores):* Análisis comparativo de stopwords en el texto crudo previo a la IA.
* **Changed:** Ingesta desacoplada: `FeedsService.gs` y `GmailService.gs` detectan y congelan el idioma en el momento de la extracción cruda (`data.desc`), evitando que la síntesis de Gemini altere la clasificación.
* **Added:** Escudo defensivo en el frontend (`WebController.gs`): `buildPortalRow` valida y corrige en memoria cualquier inconsistencia en la columna 8 antes de renderizar la tarjeta en el portal.
* **Added:** Función de migración en lote en `DatabaseService.gs` y `Main.gs`: `reclasificarIdiomasBaseDeDatos()` / `ejecutarReclasificacionDeIdiomas()` actualiza en bloque las 381 filas de Google Sheets en ~2 segundos.
* **Changed:** Inclusión integral de nichos tecnológicos en `Config.gs` y `GeminiService.gs`: habilitadas palabras clave para desarrollo de software, IA, datos, Cloud, DevOps, ciberseguridad y SDR, limitando `ROLES_EXCLUIDOS` exclusivamente a esquemas fraudulentos o no remunerados.

---

## [2.3.1] - 2026-11-20
### 🛡️ Preservación Total de Vacantes Existentes y Clasificación Universal
#### Planeación y Motivación
Garantizar que ninguna vacante válida preexistente en la base de datos sea eliminada durante la consolidación de columnas. Aquellas vacantes históricas de desarrollo de software, DevOps, cloud y arquitectura de sistemas recibidas previamente por correo se reparan (restaurando la URL y formateando el resumen) y se clasifican activamente dentro del catálogo de nichos para que los usuarios puedan filtrarlas en el portal.

#### Cambios Implementados
* **Fixed:** `sanitizeExistingRow` en `DatabaseService.gs` ahora preserva el 100% de las vacantes históricas, eliminando cualquier regla de descarte por título y enfocándose en la normalización y auto-reparación de columnas invertidas.
* **Changed:** Mapeo exhaustivo de categorías en `detectCategory` (`TextSanitizer.gs`) para asignar con precisión nichos como `Desarrollo de Software` y `DevOps y Cloud` a títulos como *Software Engineer, Site Reliability Engineer, Oracle WebLogic, Azure Virtual Desktop, Solutions Architect, React Full-stack*, etc.

---

## [2.2.0] - 2026-11-20
### 🏗️ Refactorización Modular según Estándares de Ingeniería Senior
#### Planeación y Motivación
El archivo monolítico `codigo.gs` superaba las 1,170 líneas, aglutinando configuración, lógica de red, parsers XML/JSON, acceso a Gmail, prompts de IA, persistencia en Google Sheets y plantillas HTML con CSS y JavaScript. Esto dificultaba la depuración, aumentaba el acoplamiento y hacía propensa la introducción de errores por colisión de variables.

#### Cambios Implementados
* **Added:** Directorio modular `src/` con 9 archivos desacoplados por principio de responsabilidad única (SRP):
  - `Config.gs`: Constantes, parámetros globales, listas de nichos y lectura segura de credenciales.
  - `TextSanitizer.gs`: Funciones puras para normalización de texto, saneamiento XML, validación de fechas y detección de idioma.
  - `FeedsService.gs`: Descargas concurrentes con `UrlFetchApp.fetchAll` y parsers para RSS/Atom y JSON.
  - `GmailService.gs`: Extracción estructurada desde hilos de correo de la etiqueta de ofertas.
  - `GeminiService.gs`: Construcción de prompt, llamada HTTP y deserialización segura de Gemini.
  - `DatabaseService.gs`: Persistencia de 9 columnas, auto-curación de datos, saneamiento y contador atómico.
  - `WebController.gs`: Controlador HTTP `doGet` y preparación de datos para la vista.
  - `PortalHtml.gs`: Renderizado de plantilla web con pestañas de idioma y filtros estilo Indeed.
  - `Main.gs`: Orquestador principal (`importarVacantesDiarias`) y utilidades ejecutables.
* **Changed:** Todas las funciones fueron refactorizadas para tener **menos de 30 líneas**, utilizar **cláusulas de guarda (guard clauses)** evitando más de 2 niveles de anidación, e incorporar manejo explícito con `try/catch` en operaciones externas.
* **Changed:** Compilación automática de los módulos hacia el archivo unificado `codigo.gs` para mantener soporte tanto de despliegue modular como de archivo único en Apps Script.

---

## [2.1.0] - 2026-11-20
### 🌐 Segmentación Bilingüe LATAM y Filtros estilo Indeed
#### Planeación y Motivación
Los usuarios hispanohablantes y residentes en América Latina requieren acceder a vacantes en inglés de alcance global (*Worldwide / LATAM accepted* o bilingües) sin que estas se mezclen caóticamente con las ofertas locales 100% en español. Asimismo, se requería una experiencia de filtrado avanzada inspirada en Indeed para filtrar por empresa, nicho y ubicación.

#### Cambios Implementados
* **Added:** Pestañas interactivas en el frontend web:
  - `[ 🇪🇸 En Español ]`: Muestra exclusivamente ofertas redactadas en español.
  - `[ 🌐 In English - Acepta LATAM ]`: Muestra vacantes en inglés abiertas a talento de LATAM/globales con requisitos resumidos en español.
  - `[ 📋 Todas ]`: Vista global consolidada.
* **Added:** Filtros combinables estilo Indeed:
  - Selector desplegable por **Empresa / Quién ofrece la vacante**.
  - Selector desplegable por **Categoría / Nicho** (8 especialidades de teletrabajo).
  - Selector desplegable por **Ubicación** (*México, LATAM, Global*).
  - Buscador reactivo en memoria que filtra en milisegundos sin recargar.
* **Added:** Extensión de la base de datos de Google Sheets de 7 a **9 columnas**:
  - Columna 8: `Idioma` (`Español` / `Inglés`).
  - Columna 9: `Categoría` (`Asistencia Virtual`, `Atención al Cliente`, `Diseño / Multimedia`, `Marketing Digital`, `Ventas`, `Educación`, `Finanzas`, `Traducción`).
* **Changed:** Ajuste en el prompt de Gemini para admitir vacantes en inglés siempre que no exijan residencia o visa en EE.UU./Europa, exigiendo que el resumen de tareas en español indique el nivel de inglés requerido (*ej. B2 conversacional*).

---

## [2.0.0] - 2026-11-20
### 🐛 Corrección de Desfase de Columnas en Himalayas y Auto-Curación Defensiva
#### Planeación y Causa Raíz
Al procesar boletines de empleo de Himalayas vía correo electrónico, Gemini invirtió las columnas del esquema JSON: colocó la URL en la columna `Requisitos`, el texto `"Himalayas (Correo)"` en la columna `Enlace`, y la frase del asunto del correo en la columna `Ubicación`. Como resultado, las tarjetas mostraban la URL como texto plano y el botón "Postularme" quedaba inoperativo.

#### Cambios Implementados
* **Fixed:** Implementación de auto-curación defensiva en el backend (`sanitizeJobRow`): si la URL queda en requisitos y el enlace en texto plano, el sistema los intercambia automáticamente antes de guardar en Google Sheets.
* **Fixed:** Auto-recuperación en el frontend (`buildPortalRow`): si existen filas históricas desfasadas, el renderizador las corrige en memoria asegurando que la tarjeta y el botón de postulación siempre funcionen.
* **Added:** Función de mantenimiento `cleanCorruptedRows()` / `ejecutarLimpiezaDeDatos()` para depurar filas desfasadas y eliminar vacantes de ingeniería de software/DevOps no deseadas con un solo clic.
* **Changed:** El extractor de Gmail ahora obtiene fragmentos contextuales que rodean a cada enlace específico en vez de pasar la cabecera completa del correo.

---

## [1.4.0] - 2026-11-19
### 📬 Ingesta Nativa desde Gmail
#### Planeación y Motivación
Aprovechar la integración de Google Workspace para leer alertas de empleo que llegan al correo del usuario desde plataformas como Indeed, LinkedIn o boletines especializados.

#### Cambios Implementados
* **Added:** Módulo `GmailService` que busca mensajes bajo la etiqueta `ofertas de empleo` de los últimos 15 días (`newer_than:15d`).
* **Added:** Extractor dual de enlaces: parser HTML para alertas estructuradas y parser de texto plano con generación de enlaces `mailto:` para correos directos de reclutadores.

---

## [1.3.0] - 2026-11-18
### ⚡ Optimización de Rendimiento y Seguridad
#### Planeación y Causa Raíz
La ejecución secuencial de más de 19 peticiones HTTP superaba los 60-90 segundos, rozando el límite de tiempo de ejecución de Apps Script. Además, la clave de API de Gemini se encontraba en texto plano en el código.

#### Cambios Implementados
* **Changed:** Reemplazo de peticiones secuenciales por descargas paralelas masivas mediante `UrlFetchApp.fetchAll()`, reduciendo el tiempo de descarga en más del 85% (~4-6 segundos).
* **Security:** Migración de `GEMINI_API_KEY` hacia `PropertiesService.getScriptProperties()` con validación previa defensiva.

---

## [1.2.0] - 2026-11-17
### 📅 Normalización de Fechas y Paginación Web
#### Cambios Implementados
* **Added:** Función `normalizeDate()` compatible con RFC 822 (RSS), ISO-8601 y objetos Date, estandarizando todo a `YYYY-MM-DD` en zona horaria GMT-6.
* **Added:** Paginación dinámica en cliente (12 tarjetas por página) con navegación `← Anterior` / `Siguiente →` y scroll suave.
* **Added:** Filtro semántico para los 8 nichos específicos de teletrabajo.

---

## [1.1.0] - 2026-11-16
### 🛡️ Protección contra Errores SAX en XML
#### Cambios Implementados
* **Added:** Función `sanitizeXml()` para resolver entidades HTML no estándar (`&rsquo;`, `&nbsp;`, `&mdash;`) y remover encabezados BOM que causaban caídas con `SAXParseException`.
* **Changed:** Migración de Arbeitnow de feed RSS a su API REST oficial en JSON (`https://www.arbeitnow.com/api/job-board-api`).

---

## [1.0.0] - 2026-11-15
### 🚀 Lanzamiento Inicial
* Creación de la base de datos en Google Sheets.
* Configuración de ingesta inicial con RSS Feeds y modelo Gemini para extracción estructurada.
* Despliegue de la primera versión web responsiva incrustada en Google Sites.
