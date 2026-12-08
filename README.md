# 🚀 Sistema Automatizado de Curaduría y Bolsa de Empleo Remoto (Job Board as a Service)

> Plataforma *serverless* de agregación, filtrado inteligente con Inteligencia Artificial (Gemini) y publicación automatizada de vacantes remotas para comunidades y portales web.

---

## 📌 1. Visión y Contexto del Proyecto

El proyecto nació inicialmente como una **bolsa de trabajo privada** para gestionar y consultar vacantes de empleo seleccionadas manualmente. Con el tiempo, evolucionó hacia un sistema autónomo de alto valor:

* **Público y Comunitario:** Actualmente alimenta a una comunidad activa en **Skool** y se expone al público a través de un portal web responsive incrustado en **Google Sites**.
* **Ejecución Automatizada:** Opera 100% en la nube mediante **Google Apps Script** con disparadores automáticos cada 6 horas.
* **Cero Costos de Infraestructura (Serverless):** Utiliza **Google Sheets** como base de datos relacional, **Gemini 3.1 Flash-Lite** para la curaduría inteligente y **Google Apps Script Web Apps** para servir la interfaz web.
* **Modelo Replicable ("Job Board as a Service"):** La arquitectura está diseñada modularmente para poder clonarse y venderse como servicio a creadores de contenido, comunidades de nicho, academias online o empresas de reclutamiento.

---

## 🏗️ 2. Diagrama de Arquitectura del Sistema

```mermaid
flowchart TD
    subgraph Fuentes["🌐 1. Fuentes Externas de Empleo"]
        RSS["Feeds RSS 2.0<br/>(Jobicy, Findjobit, Freelancer, WordPress)"]
        ATOM["Feeds Atom XML<br/>(NoDesk index.xml)"]
        JSON["APIs REST JSON<br/>(Remotive, RemoteOK, GetOnBoard, Arbeitnow)"]
    end

    subgraph Pipeline["⚙️ 2. Motor de Ingesta y Limpieza (Apps Script)"]
        FETCH["UrlFetchApp (fetchAll paralelo)"]
        SANIT["sanitizeXml() & extractRssRegionTags()<br/>• Limpieza BOM y entidades HTML<br/>• Detección HTML y lectura de tags con namespace"]
        PARSER["Parser Dual RSS / Atom + Deep Fetch HTML<br/>(XmlService + JSON-LD JobPosting)"]
        DEDUP["Deduplicador por URL y Fecha Fresca (≤ 7 días)"]
        GEO["isConfirmedRemote() & isRestrictedRegion()<br/>• Exige modalidad 100% remota y acceso mundial<br/>• Bloquea restricciones por país (US-only, UK, BR, PH)"]
    end

    subgraph IA["🧠 3. Curaduría y Extracción con IA"]
        GEMINI["Google Gemini 3.1 Flash-Lite<br/>(Temperature: 0.1 | responseSchema)"]
        PROMPT["Filtros Estrictos:<br/>1. 18 Nichos permitidos<br/>2. 100% Remoto Global (Worldwide)<br/>3. Preferencia Español (multi-idioma permitido)"]
    end

    subgraph Storage["📊 4. Capa de Datos (Google Sheets)"]
        SHEET[("Google Sheets<br/>Base de Datos (9 columnas)")]
    end

    subgraph Frontend["💻 5. Capa de Presentación y Frontend"]
        WEBAPP["doGet() en Google Apps Script<br/>(ALLOWALL X-Frame-Options)"]
        COUNTER["Contador de Visitas Persistente<br/>(PropertiesService)"]
        UI["Portal Web Reactivo<br/>• Pestañas Español / Otros / Global<br/>• Paginación (12 x página)<br/>• Diseño móvil / desktop"]
        SITES["Google Sites / Iframe"]
        SKOOL["Comunidad en Skool"]
    end

    Fuentes --> FETCH
    FETCH --> SANIT
    SANIT --> PARSER
    JSON --> DEDUP
    PARSER --> DEDUP
    DEDUP --> GEO
    GEO -->|Hasta 75 vacantes priorizadas| GEMINI
    PROMPT -.-> GEMINI
    GEMINI -->|JSON Estructurado| SHEET
    SHEET --> WEBAPP
    COUNTER --> WEBAPP
    WEBAPP --> UI
    UI --> SITES
    UI --> SKOOL
```

---

## 🧩 3. Características Principales del Sistema

### A. Ingesta Multi-Protocolo Robusta
* **Feeds RSS 2.0:** Extracción tradicional mediante nodos `<channel><item>`. Respaldo inteligente: si la etiqueta `<link>` no contiene texto, extrae la URL del `<guid>`.
* **Feeds Atom:** Compatible con feeds modernos con namespaces XML (`<feed xmlns="...">` y nodos `<entry>`), extrayendo el enlace mediante atributos `href`.
* **APIs JSON:** Conexión nativa con portales líderes como **GetOnBoard** (especializado en LATAM), **Remotive**, **RemoteOK** y **Arbeitnow**.

### B. Sanitizador de XML y Protección contra Fallos SAX
* **Resolución de entidades HTML:** Reemplaza entidades no declaradas que rompen el motor SAX de Google Apps Script (`&rsquo;`, `&lsquo;`, `&rdquo;`, `&ldquo;`, `&nbsp;`, `&mdash;`, `&ndash;`, etc.).
* **Eliminación de scripts y estilos inyectados:** Purgado automático de etiquetas `<script>`, `<style>` y `<noscript>` (evitando el error de atributos booleanos de HTML como `<script async>` que rompen la sintaxis de XML).
* **Eliminación de comentarios y caracteres ilegales:** Purgado de bloques `<!-- ... -->` para prevenir el error `The string "--" is not permitted within comments` (W3C XML 1.0) y eliminación de caracteres de control ASCII (`[\x00-\x08\x0B\x0C\x0E-\x1F]`).
* **Detección de páginas web falsas (`isHtmlDocument`):** Si una URL devuelve un documento HTML (`<!DOCTYPE html>` o `<html>`) en lugar de XML, el script lo detecta y lo omite limpiamente sin interrumpir el proceso.
* **Limpieza de BOM y caracteres ocultos:** Remueve bytes UTF-8 BOM (`\uFEFF`) antes del primer carácter `<`.

### C. Filtro Estricto 100% Remoto Global y Preferencia de Idioma
1. **Acceso Mundial Sin Restricción de País (`isConfirmedRemote` & `isRestrictedRegion`):** Exige confirmación explícita de teletrabajo y descarta vacantes presenciales, híbridas o limitadas a un solo país/región cerrada (`United States only`, `UK`, `Brasil`, `Filipinas`, Europa/`EMEA`, Canadá, etc.), validando tanto títulos y descripciones como etiquetas XML con namespace y páginas `JSON-LD`.
2. **Clasificación Multi-Capa con Preferencia por Español (`detectLanguage`):** Prioriza las vacantes en Español en el ordenamiento y la interfaz del portal, admitiendo Inglés u otros idiomas siempre que cumplan acceso remoto mundial.
3. **Curaduría Estructurada con Gemini:** Resume requisitos útiles en español mediante `responseSchema` estricto y descarta fraudes o empleos no teletrabajables.

### D. Nichos de Empleo Cubiertos (18 Especialidades)
1. Tecnología, Desarrollo e IA (Software Engineer, Frontend, Backend, Fullstack, IA/Data).
2. Infraestructura, Cloud y DevOps (DevOps, SRE, AWS, Azure, GCP, SysAdmin, Soporte TI).
3. Ventas, Prospección y Comercial (SDR, BDR, Closers de ventas, Account Executives).
4. Asistencia Remota y Administración Virtual (Virtual Assistant, Data Entry, Agenda, Back Office).
5. Soporte Técnico y Atención al Cliente (Customer Support, Help Desk, Call Center, Customer Success).
6. Edición de Video, Diseño y Multimedia (Video Editor, Reels, Diseño Gráfico, UI/UX, Multimedia).
7. Marketing Digital y Redes Sociales (Community Manager, Ads, Copywriting, SEO, E-commerce).
8. Educación y Capacitación (Tutores virtuales, profesores online, diseñadores instruccionales).
9. Finanzas y Contabilidad (Auxiliares contables, facturación, cobranza, Bookkeeper).
10. Traducción y Transcripción (Traductores, transcriptores e intérpretes bilingües).
11. Gestión de Proyectos, Producto y Operaciones (Project Manager, Scrum Master, Product Owner, RevOps).
12. Recursos Humanos y Reclutamiento IT (Talent Acquisition, Reclutador bilingüe, People Operations, HRBP).
13. Salud, Telemedicina y Bienestar (Medical Billing, Health Coaches, Psicólogos, Coordinadores de pacientes).
14. Legal, Cumplimiento y Propiedad Intelectual (Paralegales remotos, Contract Managers, Compliance, Data Privacy).
15. Entrenamiento de IA y Calidad de Datos (AI Trainers, Data Annotators, RLHF Evaluators, QA Testers).
16. Logística, Cadena de Suministro y Compras (Supply Chain Analyst, Dispatchers, Procurement, Freight Brokers).
17. Ciberseguridad y Auditoría (SOC Analyst, Pentester, Information Security, Auditoría TI).
18. Bienes Raíces y Seguros (Real Estate Virtual Assistant, Transaction Coordinator, Claims Adjusters).

### E. Portal Web Integrado (Google Apps Script Web App)
* **Paginación dinámica:** Muestra lotes de 12 ofertas por página para máxima velocidad de carga.
* **Buscador instantáneo:** Búsqueda en cliente por título, empresa, ubicación o requisitos sin recargar la página.
* **Contador de visitas atómico:** Utiliza `LockService` y `PropertiesService` para contar visitas reales evitando condiciones de carrera.
* **Integrable vía Iframe:** Configurado con `HtmlService.XFrameOptionsMode.ALLOWALL` para incrustarse sin restricciones en Google Sites, Skool, Notion o sitios WordPress.

---

## 📈 4. Histórico y Evolución del Proyecto

| Fase | Hito / Cambio Realizado | Impacto |
| :---: | :--- | :--- |
| **Fase 1** | Creación inicial de hoja de cálculo privada y carga manual de vacantes. | Validación del modelo y selección de nichos iniciales. |
| **Fase 2** | Automatización con Google Apps Script y primera integración con Gemini API. | Eliminación del trabajo manual de carga y normalización. |
| **Fase 3** | Desarrollo del frontend HTML responsivo y publicación en Google Sites para la comunidad de Skool. | Apertura de la plataforma a los miembros de la comunidad con acceso 24/7. |
| **Fase 4** | Configuración de disparadores temporales cada 6 horas y contador de visitas persistente. | Sistema 100% autónomo y medición de tracción de usuarios. |
| **Fase 5** | Soporte para feeds Atom (NoDesk) y APIs JSON ampliadas (GetOnBoard soporte y contenido). | Mayor variedad de ofertas sin duplicar enlaces existentes. |
| **Fase 6** | Creación de `sanitizarXml()` para solucionar errores SAX (`&rsquo;`, HTML 200). | Cero caídas por feeds con XML malformado o bloqueos. |
| **Fase 7** | Implementación del filtro estricto de idioma (Pre-filtro + Prompt Gemini). | Garantía de que el 100% de las vacantes mostradas sean en español o para hispanohablantes. |
| **Fase 8** | Segmentación Bilingüe LATAM, filtros estilo Indeed y Refactorización Modular Senior. | Ingesta de ofertas en inglés abiertas a LATAM, pestañas interactivas, base de datos de 9 columnas y código desacoplado en 9 módulos (< 30 líneas). |
| **Fase 9** | Motor Heurístico Multi-Capa de Detección de Idioma y Desacoplamiento de Gemini. | Clasificación determinista (dominio + título + stopwords previas a IA), escudo reactivo en el frontend, soporte de nichos Tech/DevOps/SDR y script de reclasificación en lote para las 381 filas existentes. |
| **Fase 10** | Prevención de Desbordes JAXP y Validación Estructural. | Verificación estática de sintaxis y validación estricta de modularidad en los módulos de `src/`. |
| **Fase 11** | Enriquecimiento Profundo (`JSON-LD JobPosting`), Extractor Inteligente de Gmail y Gemini `responseSchema`. | Nuevo módulo `EnrichmentService.gs` (visita URLs en paralelo buscando `TELECOMMUTE`), lectura IA de boletines completos en Gmail sin ruido de botones UI, whitelist estricta en fuentes mixtas y curaduría en lotes de 15 vacantes con `responseSchema`. |
| **Fase 12** | Acceso Mundial 100% Remoto, 18 Nichos y Migración de Credenciales/IDs a `PropertiesService`. | Cero tolerancia a vacantes locales o con restricción de país (`United States only`, `UK`, `Brasil`, `Filipinas`), preferencia de Español multi-idioma en el portal, 18 nichos sincronizados de extremo a extremo, retiro de fuentes RSS sin metadatos geográficos y lectura segura de `SPREADSHEET_ID`/`SHEET_NAME` desde `PropertiesService`. |

---

## 📂 5. Estructura de los Archivos del Repositorio

* **`src/`**: Módulos independientes desacoplados según el principio de responsabilidad única (SRP):
  * `Config.gs`: Constantes, parámetros globales, nichos y lectura segura desde `PropertiesService` (`getGeminiApiKey`, `getTargetSheet`).
  * `TextSanitizer.gs`: Normalización, saneamiento de XML y clasificación de fechas, idiomas, categorías y restricciones geográficas.
  * `FeedsService.gs`: Descargas concurrentes con `UrlFetchApp.fetchAll` y parsers RSS/Atom/JSON (incluyendo metadatos con namespace).
  * `JobApisService.gs`: Conectores para **JSearch (RapidAPI)** y **Jooble API** con control persistente de cooldown y cuota diaria/mensual.
  * `EnrichmentService.gs`: Deep Fetch paralelo, parser `schema.org/JobPosting` (`JSON-LD`) y validación remota previa a IA.
  * `GeminiService.gs`: Curaduría en lotes paralelos (`responseSchema` estricto) y síntesis en español con alcance remoto global.
  * `DatabaseService.gs`: Persistencia de 11 columnas (`Vistas` y `Fecha Reporte`), auto-curación y lock atómico.
  * `WebController.gs`: Controlador HTTP `doGet`, endpoints de vistas/reportes y preparación de datos para la vista.
  * `PortalHtml.gs`: Plantilla web interactiva con pestañas de idioma, vistas, reporte (`👎`) y filtros estilo Indeed.
  * `Main.gs`: Orquestador diario (`importarVacantesDiarias`) y utilidades ejecutables.
* **`CHANGELOG.md`**: Registro histórico cronológico de cambios, causas raíz y soluciones técnicas aplicadas.
* **`README.md`**: Esta documentación técnica y guía de replicación comercial.

---

## 💼 6. Playbook de Replicación ("Job Board as a Service")

Si deseas clonar esta solución para ofrecerla como un servicio llave en mano a clientes o comunidades, sigue esta guía:

### Paso 1: Configurar la Base de Datos (Google Sheets)
1. Crea una nueva hoja de cálculo en Google Drive.
2. En la fila 1, define las siguientes **11 columnas**:
   * **A:** `Fecha`
   * **B:** `Puesto`
   * **C:** `Empresa`
   * **D:** `Modalidad`
   * **E:** `Ubicación`
   * **F:** `Requisitos / Resumen`
   * **G:** `Enlace de Postulación`
   * **H:** `Idioma` (*Español / Inglés / Otro*)
   * **I:** `Categoría` (*Desarrollo de Software, Asistencia Virtual, etc.*)
   * **J:** `Vistas` (*contador entero*)
   * **K:** `Fecha Reporte` (*timestamp ISO si fue marcada*)
3. Copia el **ID de la hoja de cálculo** de la URL (ejemplo: `https://docs.google.com/spreadsheets/d/TU_ID_AQUI/edit`).

### Paso 2: Configurar Google Apps Script
1. Dentro de la hoja, ve a **Extensiones > Apps Script**.
2. Crea los 10 archivos de la carpeta `src/` en el panel de Apps Script y ajusta `PALABRAS_CLAVE` en `Config.gs` según los nichos de tu proyecto.
3. En **Configuración del proyecto (⚙️) > Propiedades de la secuencia de comandos**, agrega las propiedades privadas de tu entorno:
   * `GEMINI_API_KEY`: Tu clave de Gemini AI Studio.
   * `GEMINI_MODEL`: Modelo principal opcional (por defecto `gemini-4-hydrogen` con fallback automático a `gemini-3.8-flash` y `gemini-3.1-flash-lite`).
   * `JSEARCH_RAPIDAPI_KEY`: Clave opcional de RapidAPI para **JSearch** (con cooldown de `12h` y tope de `140` req/mes por defecto para no agotar el plan gratuito).
   * `JOOBLE_API_KEY`: Clave opcional de **Jooble API** (`24` req/día máximo por defecto frente a su límite gratuito de 100/día; opcionalmente puedes fijar `JOOBLE_HOST`, ej. `mx.jooble.org`).
   * `SPREADSHEET_ID`: El ID de tu hoja de cálculo (opcional si el script vive vinculado dentro de la misma hoja).
   * `SHEET_NAME`: El nombre exacto de la pestaña destino (opcional; si se omite usa la primera pestaña).

### Paso 3: Configurar el Disparador Automático (Trigger)
1. En el panel izquierdo de Apps Script, haz clic en el ícono de reloj (**Activadores** / **Triggers**).
2. Haz clic en **Añadir activador**:
   * **Función que se ejecutará:** `importarVacantesDiarias`
   * **Fuente del evento:** Según tiempo
   * **Tipo de temporizador:** Temporizador por horas
   * **Intervalo de horas:** Cada 6 horas (o cada 12 horas).
3. Guarda y autoriza los permisos de Google.

### Paso 4: Desplegar la Aplicación Web
1. En la esquina superior derecha de Apps Script, haz clic en **Implementar > Nueva implementación**.
2. Selecciona tipo: **Aplicación web**.
3. **Ejecutar como:** *Yo (tu cuenta)*.
4. **Quién tiene acceso:** *Cualquier usuario (Anyone)*.
5. Copia la **URL de la aplicación web** generada.

### Paso 5: Incrustar en Google Sites o Skool
* **En Google Sites:**
  1. En el editor de Google Sites, haz clic en **Insertar > Insertar código** (o mediante URL).
  2. Pega la URL de tu Web App o usa un iframe:
     ```html
     <iframe src="TU_URL_DE_WEB_APP" width="100%" height="900" frameborder="0"></iframe>
     ```
* **En Skool:**
  1. Puedes agregarlo como un enlace en la barra de navegación de recursos o en un módulo de clase / pestaña personalizada.

### Paso 6: Reclasificación en Lote de Idiomas (Base de Datos Histórica)
Si cuentas con registros históricos en la hoja de cálculo y deseas actualizar masivamente la columna 8 (`Idioma`):
1. En el editor de Apps Script, selecciona la función `ejecutarReclasificacionDeIdiomas` en el menú desplegable superior.
2. Haz clic en **Ejecutar**.
3. El clasificador evaluará en bloque todas las filas mediante sus enlaces y títulos, asignando `Español` o `Inglés` en una sola operación de escritura (`setValues()`), tomando menos de 2 segundos sin consumir llamadas a Gemini.

---

## 💰 7. Oportunidades de Monetización

1. **Setup Fee a Comunidades (Skool / Circle / Discord):** Venta de la configuración e integración inicial del portal de empleo exclusivo para sus miembros ($300 - $800 USD pago único).
2. **Mantenimiento Mensual:** Mantenimiento de fuentes, monitoreo de cuotas y actualización de palabras clave ($50 - $150 USD/mes).
3. **Plataforma de Vacantes Patrocinadas:** Permitir a empresas de la comunidad pagar por destacar sus vacantes en los primeros lugares de la lista.
4. **Newsletter Automatizada de Empleo:** Conectar la misma hoja de cálculo para enviar un resumen semanal por email a los suscriptores.
