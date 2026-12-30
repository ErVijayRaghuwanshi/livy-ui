# Changelog

All notable changes to the Livy SQL Editor project will be documented in this file.

## [Unreleased]

## [v6.5.1] - 2026-12-30
### Fixed
* **SQL Query Editor Restored for Intelligence Widgets (`WidgetEditorModal.jsx`)**: Moved `timeline`, `profile_card`, `media_gallery`, `reel_player`, and `json_inspector` out of the non-SQL branch into the SQL branch so all five widgets expose the Monaco SQL Editor and `Run Preview`.
* **Consistent Monaco SQL Editor & Auto-Format (`WidgetEditorModal.jsx`)**: Enabled automatic `sql-formatter` formatting on open across every SQL widget (no extra button) and upgraded `text_marquee` and `digital_display` from plain `<textarea>` inputs to Monaco SQL `<Editor />` with `Run Preview`.

### Changed
* **Compact Collapsible `geo_map` Layer Chip (`SvgCharts.jsx`)**: Collapsed the 6-pill layer bar into a single compact `‹ <Active Layer>` chip that expands on click and collapses on selection (marked `data-no-capture="true"`).
* **Theme-Matched Leaflet Controls (`index.css`)**: Styled `+` / `−` zoom buttons and attribution pill using Livy UI Dark/Light CSS tokens.

[Details in Release Notes](release-notes/v6.5.1.md)

---

## [v6.5.0] - 2026-12-30
### Added
* **Global ECharts Theme Designer (`chartThemes.js`, `ChartThemeDesignerModal.jsx`, `GlobalDashboardSettingsSection.jsx`, `EChartBox.jsx`)**: 6 built-in presets (*Livy Default*, *Vintage*, *Macarons*, *Walden*, *Chalk*, *Infographic*), two-pane visual builder with live 2×2 preview, official Apache ECharts JSON import/export, `localStorage` persistence, and live re-theming across all dashboards.
* **Widget Document Picture-in-Picture & Auto-PiP (`useDocumentPiP.js`, `WidgetCard.jsx`)**: Pop any dashboard widget out into an always-on-top floating window on Chromium desktop browsers via right-click menu, with stylesheet/theme mirroring, live refresh, Dock controls, and optional **Auto-PiP** (auto-dock on return & best-effort reopen).
* **Unified `Export ▾` Menu & Multi-Sheet Excel Export (`ResultTable.jsx`)**: Single portal-rendered dropdown (auto flip-up/down) with **Copy & Download** buttons per row (`CSV`, `TSV`, `Markdown`, `JSON`), lazy-loaded **Excel Workbook (`.xlsx`)**, and **All History Runs (`.xlsx`)** multi-sheet export using exact Run History tab names.

### Fixed
* **SQL Editor & Explorer UX (`StatusBar.jsx`, `TabBar.jsx`, `WelcomeScreen.jsx`, `FileExplorer.jsx`)**: Fixed duplicate `No Session · No Session`, hid dead `▷` / `✨` buttons when no SQL tab is open, gated the `100ms` TabBar timer, hid redundant `.dashboard.json` / `Dash` pill from SQL Explorer, fixed `DATA FILES` double-truncation, widened tab caps, and updated Welcome copy for Spark, Doris, and DuckDB.
* **DuckDB Arrow `TIME` Formatting (`duckdbApi.js`, `ResultTable.jsx`)**: Added `"time"` type detection, unit-aware `formatArrowTime()` (`HH:MM:SS`, optional `.mmm`), and a dedicated Clock column icon.
* **Tree Chart Line Visibility (`SvgCharts.jsx`)**: Improved contrast/thickness (`2px`), hover branch highlighting, theme-aware node dots, wider `LR` margins, and removed a duplicate `emphasis` key.

[Details in Release Notes](release-notes/v6.5.0.md)

---

## [v6.4.0] - 2026-12-29
### Added
* **Universal Data Inspector (`DataInspectorWidget.jsx`, `dataInspectorQueries.js`)**: Inspect remote Parquet / CSV / JSON URLs in DuckDB (zero full download) plus local DuckDB, Apache Doris, and Apache Spark tables across `Schema`, `Sample`, `Profile`, `Metadata`, and Monaco `SQL` tabs with active table discovery, pre-flight URL probes, and smart identifier quoting.
* **Unified `Data Source` Widget & Draft-First New Dashboard (`DataSourceWidget.jsx`, `DashboardsWorkspace.jsx`, `DashboardView.jsx`)**: Combined `Upload File`, `Remote URL / API`, and `Inspect / SQL` into a single `data_source` widget; `New Dashboard` now opens an in-memory draft canvas with `Save Dashboard` / `Discard`.
* **Compact Categorized Widget Type Picker (`WidgetTypePicker.jsx`)**: Replaced the full-height native `<select>` with a searchable categorized popover (`max-h-[340px]`).
* **Copy Widget & Full Dashboard as Image (`widgetImageExport.js`, `WidgetCard.jsx`, `DashboardView.jsx`)**: Added `html-to-image` export with zero extra header/toolbar icons via right-click context menu on widgets, empty canvas space, and dashboard title bar — including **Copy as Image**, **Download PNG**, Safari-safe `ClipboardItem`, dynamic DPR capping, and a clean report header strip (`Title • Time Range • Timestamp • Livy UI`).
* **OpenStreetMap Layers for Geo Map (`TileGeoMap.jsx`, `SvgCharts.jsx`)**: Migrated default tile layer from CARTO Dark to OpenStreetMap (`osm`), added `Topo` (OpenTopoMap) and `HOT` (Humanitarian OSM) layers alongside `Vector` and `Satellite`, and enabled `crossOrigin: "anonymous"` for clean PNG exports.
* **Maximize / Minimize State Sync (`useWidgetSharedState.js`)**: Persisted interactive widget state across maximize/minimize transitions (map style, overlays, viewport zoom/center, table filter/sort/pagination, active tabs, reel/JSON inspector, countdown alerts).
* **Enhanced BI Dashboard Versioning & Import Conflict Handling (`dashboardVersioning.js`, `DashboardVersionModal.jsx`, `DashboardsWorkspace.jsx`)**: Raised snapshot limit to 30, added single-widget restore/re-add, delete snapshot, auto-checkpoint on edit `Done`, compact gaps action, undo-delete toast, and 5-option import conflict modal.
* **Inline Target Table Name in File Upload (`FileUploadWidget.jsx`)**: Optional custom table name input with safe filename fallback.

### Fixed
* **AI Copilot Hardening & Dashboard Bugfixes**: Added `DOMPurify` sanitization, shared `getComputeStatus`, chunk-safe `<think>` tag parser, batch `add_dashboard_widgets`, per-turn `dashboardState` preventing lost updates, pre-Copilot backup snapshots, `ai.customModel` setting, and fixed welcome-screen context leakage.
* **DuckDB `targetTable` Resolution (`duckdbApi.js`)**: Fixed `sanitizeDuckDBIdentifier` stripping `.custom_upload` into `dashboard.dashboard`.
* **URL Encoding/Decoding in Form Widgets (`dashboardRunner.js`, `FormWidget.jsx`)**: Added `{{param|urlencode}}` / `{{param|urldecode}}` and per-field encoding selector.

[Details in Release Notes](release-notes/v6.4.0.md)

---

## [v6.1.0] - 2026-12-19
### Added
* **PCAP Network Traffic Analytics & `wireduck` Support (`pcapParser.js`, `tlsDecryptor.js`, `pcap-analytics.dashboard.json`)**: Drag-and-drop `.pcap` / `.pcapng` ingestion via DuckDB `wireduck` (`read_pcap`) with a built-in pure-JS browser fallback parser, multi-file `append` mode, `Clear` (truncate) button, HTTP/chunked media reassembly (`image/*`, `audio/*`, `video/*`, `application/pdf`, `application/json`, `text/*`), and client-side TLS 1.2 / TLS 1.3 (`AES-GCM`) decryption via `SSLKEYLOGFILE` in a dedicated modal.
* **Declarative `parser` + `parserOptions` Upload Config (`FileUploadWidget.jsx`, `WidgetEditorModal.jsx`)**: Pluggable parser capability registry for `file_upload` widgets and configurable `max_media_mb` / `MAX_MEDIA_BYTES`.
* **Platform-Agnostic Intelligence Widgets (`IntelligenceWidgets.jsx`, `DebounceSearchWidget.jsx`, `jaco-social-osint.dashboard.json`)**: Added `debounce_search`, `profile_card`, `media_gallery`, `reel_player`, `timeline`, and `json_inspector` SQL-driven widgets.
* **DuckDB Extensions Settings (`DuckDBExtensionsSection.jsx`)**: Opt-in DuckDB-WASM extensions manager (`httpfs`, `icu`, `spatial`, `inet`, `wireduck`) with persistent startup auto-load.
* **Dashboard Welcome UX, Safe Delete, Duplicate Import Guard & Version Control (`dashboardVersioning.js`, `DashboardVersionModal.jsx`, `DashboardsWorkspace.jsx`, `DashboardView.jsx`)**: Fixed welcome header layout, added confirmation modal on delete, Replace/Copy/Cancel modal on duplicate JSON import, and local dashboard version snapshots with widget diff summaries and restore.
* **Data Table Hover Inspector (`SvgCharts.jsx`)**: Smart floating cell popover for truncated/multi-line payloads with inline image/audio/video/PDF previews, Copy, Download, and Pin controls.

[Details in Release Notes](release-notes/v6.1.0.md)

---

## [v5.0.0] - 2026-12-13
### Added
* **Interactive SQL BI Dashboards (`*.dashboard.json`)**: Initial Dashboard milestone with a 12-column responsive grid (`w: 2..12`, `h: 3..16`), auto/grid layout modes, drag/resize controls, auto-refresh intervals, and JSON/GUI editing.
* **20 Widget Visualizations (`SvgCharts.jsx` & `EChartBox.jsx`)**: KPI Card (with sparkline), Radial Gauge, Bar, Stacked Bar, Horizontal Bar, Line, Area, Donut/Pie, Treemap, Radar, Matrix Heatmap, Calendar Heatmap, Scatter, Bubble, Funnel, Network Graph, Sankey Flow, Geo/Map (`world-atlas` / custom GeoJSON/TopoJSON via `GeoMapManagerModal`), Data Table, and Markdown Notes.
* **Global Parameters & Time Range Macros (`dashboardRunner.js`)**: Supports `{{param}}`, `${param}`, `$param`, and Grafana-style time macros (`$__timeFilter(col)`, `$__unixEpochFilter(col)`, `$__unixEpochMillisFilter(col)`, `$__dateFilter(col)`, `{{__from}}`, `{{__to}}`) across Apache Spark and Apache Doris.
* **Pin to Dashboard & Cross-Filtering**: Pin any query result directly from `ResultTable` to a dashboard (`PinToDashboardButton.jsx`), click chart elements to cross-filter sibling widgets, and export/inspect widget SQL.
* **SQL Data Lineage View (`DataLineageView.jsx` & `lineageParser.js`)**: Visualizes source tables, CTEs, joins, and column projections across all dashboard SQL widgets.
* **Dashboard Settings & Operational Overview**: Dedicated dashboard preferences (`DashboardSettingsView.jsx`) and cluster/workspace overview (`OperationalOverview.jsx`, `DashboardsWorkspace.jsx`).

### Changed
* **Calendar Heatmap Chart**: Upgraded `CalendarHeatmapChart` with quantile-clamped (`min` → `p95`) color contrast, adaptive 1–4 month side-by-side panels with full-month day-of-month numbers, and stacked multi-year horizontal strips for >4 month ranges.

[Details in Release Notes](release-notes/v5.0.0.md)

---

## [v4.0.0] - 2026-11-26
### Added
* **Client-Side Browser Vector Memory (`vectorStore.js`)**: IndexedDB-backed conversation memory (`livy-ui-vector-memory`) with zero-download BM25 keyword retrieval by default, Turn 1 positional anchor, and recent turn buffer.
* **Opt-In Lazy-Loaded Semantic Embeddings**: Optional Web Worker (`Xenova/all-MiniLM-L6-v2`, ~23 MB) controlled via `ai.semanticEmbeddings` (disabled by default) for unified 384-dim cosine similarity across Ollama, Google Gemini, and OpenAI.
* **Native Ollama Thinking Control**: Added `ai.ollamaThinking` (`disabled` | `enabled` | `auto`) using Ollama's native `/api/chat` endpoint (`think: false`) to suppress unwanted thinking tokens.
* **Query Feedback Alerts**: Added Web Audio API success/error chimes (`workbench.soundFeedback`), mobile/PWA vibration (`workbench.hapticFeedback`), and out-of-focus success toasts (`workbench.queryToasts`).
* **About & History in Settings**: Dedicated **About & History** section displaying author metadata and release timeline.

### Changed
* **First-Time Welcome Workspace**: New users start cleanly with the Welcome Screen in the editor and the left sidebar, right AI Copilot, and Result Table collapsed.
* **Real-Time Interactive Streaming Markdown**: Streaming responses render markdown live and allow clicking **Run Query** / **Copy** on rendered SQL blocks while streaming, without locking scroll when reading above.
* **Simplified Direct AI Tools**: Exposed flat catalog tools (`list_databases`, `list_tables`, `describe_table`, `list_sessions`) directly to the supervisor for small local models and removed automatic table injection from the base system prompt.

### Fixed
* Copilot welcome message on initial load and after clearing chat.
* Auto-reveal of the Result Table when running queries from the Editor, Sidebar, or AI Copilot.
* Removed trailing `?` appended to clicked chat suggestion chips.

[Details in Release Notes](release-notes/v4.0.0.md)

---

## [v3.1.0] - 2026-11-18
### Added
* **Multi-Provider AI Copilot (`⌘⇧A` / `Ctrl+Shift+A`)**: Autonomous AI Copilot supporting local **Ollama** models (Gemma 2, Llama 3, Qwen 2.5, DeepSeek) with zero telemetry, **Google GenAI** (Gemini 2.5 Flash, Gemini 1.5 Pro, Flash-Lite), and **OpenAI** (GPT-4o, GPT-4o-mini, o1).
* **DeepAgents Multi-Subagent Architecture with Context Quarantine**: Supervisor agent delegating to isolated subagents (`schema_analyst`, `sql_specialist`, `cluster_operator`) that run private loops and return distilled summaries, achieving a 75%–85% token reduction per turn.
* **Interactive 1-Click SQL Action Cards**: Dedicated in-chat action buttons (`[▶ Run Query]`, `[+ Open in Tab]`, `[Insert]`, `[Copy]`) for every SQL block generated by the AI Copilot.
* **Single-Click Protection & Tab Deduplication**: Action Card `Open in Tab` disables itself on click with `<Check /> Opened in Tab` and automatically focuses existing tabs if the query is already open.
* **Local Workspaces via Native File System Access API**: Direct disk and Git repository access via `showDirectoryPicker`, project scaffolding templates, nested file tree explorer, and persistent IndexedDB directory handles.
* **Native Markdown Document Editing & Live Preview (`⌘⌥M`)**: Full Monaco Markdown editor with Mermaid diagram rendering, KaTeX LaTeX math support, and split-view preview.
* **Headless Query Execution on Welcome Screen**: Autonomous and Action Card queries execute and render live results in the Result Table even when no files are open in the editor.
* **Ollama Warm-Up Detector**: Non-blocking status banner indicating when local models take >3.5s to load weights into GPU VRAM.
* **Universal Markdown Code Block Copy**: Language-tagged copy buttons on every `<pre><code>` block and 1-click header message copy.

### Changed
* **Streamlined Compute & Session Manager**: Strict isolation between Apache Spark Livy endpoints and Apache Doris FE clusters, eliminating cross-engine pollution.
* **Unified Single-Card Architecture**: Active connection parameters integrated directly into the Endpoints section, eliminating duplicate host names, duplicate latencies, and redundant multiple `Attached` badges.
* **Smart Editor Tab Reuse**: AI write operations and query executions default to updating the active editor tab, preventing tab clutter.
* **Modern Two-Row Chat Input UI**: Redesigned auto-expanding card container (`min-h-[46px]`, up to 130px) eliminating text clipping and scrollbar collisions with the Send button.

### Fixed
* **`open_file` Workbench Tool**: Fixed bug where `open_file` failed to dismiss the Welcome Screen by ensuring files are added to `openFiles` state.
* **Autonomous Self-Healing on Runtime SQL Errors**: Corrected `handleRunSql` return contract so execution errors (e.g. `Unknown column`) trigger the AI agent's self-healing recovery loop instead of reporting false success.
* **Welcome Screen Result Tab Suppression**: Fixed Result Table and resize sash visibility when queries run without open editor files.

[Details in Release Notes](release-notes/v3.1.0.md)

---

## [v3.0.0] - 2026-11-07
### Added
* **Dual-Engine Architecture (Apache Spark SQL ⇋ Apache Doris)**: Universal big-data SQL workbench supporting both Apache Spark SQL (via Livy REST sessions) and Apache Doris (via stateless FE HTTP Query API).
* **Compute & Session Manager (`Cpu` / `⌘⇧M`)**: Dedicated left sidebar panel featuring 1-click engine switcher pills (`⚡ Spark` / `🐬 Doris`), active connection health & latency ping, inline target database selector, and saved endpoints catalog.
* **Stateless Doris FE HTTP Query Execution**: Instant SQL query dispatch against Apache Doris frontends (`/api/query/<cluster>/<database>`) with zero session startup latency.
* **Doris Quick Cluster Tools**: 1-click cluster inspection shortcuts with inline `▶ Run` and click-to-insert for `SHOW PROC '/backends'`, `SHOW PROC '/frontends'`, `SHOW DATABASES`, `SHOW TABLES`, `SHOW RESOURCES`, `SHOW WORKLOAD GROUPS`, and `SHOW PROCESSLIST`.
* **Engine-Aware Autocomplete & Hover Docs**: Dynamic Monaco completion catalog that switches based on active compute—offering 112+ Doris functions, 32 Doris data types (`LARGEINT`, `BITMAP`, `JSONB`, `VARIANT`), 178 keywords, and 13 DDL snippets, while preserving Spark's 600+ functions when Spark is selected.
* **Native Doris AI & LLM Integration**: Pre-configured autocomplete and snippets for Ollama & OpenAI model resources (`CREATE RESOURCE "ollama_gemma2"`, `SET default_ai_resource`, `AI_TRANSLATE`, `AI_GENERATE`, `AI_SUMMARIZE`, `AI_MASK`).
* **Engine-Aware Static SQL Syntax Validation**: Intelligent parser switching (`MySQL` dialect for Doris, `SparkSQL` for Spark) with syntax masking for Doris-specific DDL and `SHOW` commands (`SHOW RESOURCES`, `SHOW PROC`, `DUPLICATE KEY`, etc.) to eliminate false-positive red squigglies while accurately catching real syntax errors.
* **Modernized Title Bar & Status Bar**: Header compute pill indicating engine, cluster, and status; status bar engine badge (`🐬 Doris · demo_db · Ready`) and latency diagnostics.
* **Universal SQL Scratchpads**: Scratchpad buffers (`Untitled-*`) automatically default to SQL syntax and execution mode.
* **Decoupled Backend Sidecar**: Spark container sidecar with built-in `livy-next` native CORS (`--cors-allowed-origins "*"`).

### Fixed
* Extensionless files and scratchpads misidentified as plain text preventing SQL execution.
* Validation false positives on Doris SHOW statements and custom resource properties.
* Ollama local AI resource connection endpoint routing for Docker containers.

[Details in Release Notes](release-notes/v3.0.0.md)

---

## [v2.0.0] - 2026-09-06
### Added
* **VS Code Settings Overlay**: Centered floating settings overlay (`⌘,` / `Ctrl+,`) with unboxed configuration rows, category sidebar navigation, modified indicators, and reset confirmation dialog.
* **Dual Settings Mode**: Live two-way synchronized graphical UI and Monaco JSON editor (`settings.json`).
* **Spark Conf Manager**: Visual key-value property editor with autocomplete datalist (`spark.sql.shuffle.partitions`, etc.) and 4 one-click presets (*Standard Local*, *Medium Performance*, *Delta Lake*, *Hive Warehouse*).
* **Session Lifecycle Manager**: Create compute sessions with custom memory/cores/JARs, attach/switch sessions, refresh state, and terminate sessions from the Settings UI.
* **Static Config Resilience**: Multi-pass configuration stripping for static Spark configs rejected by Livy with "Retry without custom configs" fallback.
* **Livy Host Manager**: Add, edit, test reachability (ping), and switch Livy servers with click-to-select host cards.
* **Authentic VS Code Dark Theme**: Color-matched editor palette (`#121314`), elevated active tab (`#2c2d2e`), and pink cylinder `Database` icon (`#ff7b72`).
* **Custom Monaco SQL Theme (`vscode-dark-custom`)**: Red-coral keywords (`#ff7b72`), golden yellow functions (`#dcdcaa`), ice-blue strings and backticks (`#a5d6ff`), and sky-blue identifiers/numbers (`#79c0ff`).
* **Spark SQL Backtick Support**: Extended Monaco SQL tokenizer to natively recognize backticked table and path identifiers.
* **Real-Time Static SQL Validation**: Instant SQL syntax parsing and inline error squigglies powered by `dt-sql-parser`.
* **Editor Minimap Preview**: Restored file preview minimap on the right margin with settings toggle.
* **Persistent 3-Dot Sash Grip**: Interactive vertical 3-dot sash resize handle between sidebar and editor that remains active even when the sidebar is collapsed.
* **Raw Livy Result Values & Inferred Types**: Preserved unformatted cell values from Spark Livy and integrated native Spark schema types into column headers and tooltips.
* **Eliminated Schema Explorer Storm**: Converted background pre-loader loops into strict on-demand loading with in-flight deduplication guards and query timeouts.
* **Decoupled Backend Architecture**: Decoupled Spark 4.1.2 sidecar with built-in `livy-next` native CORS and ultra-lightweight Caddy production web server.

### Fixed
* TitleBar Command Center pill centering to prevent horizontal shift on host switch.
* Removed legacy `(...)` menu button from the editor tab bar.
* Swallowed autocomplete popups occurring immediately after commas, spaces, and open parentheses.
* Infinite re-render loop between `LivyContext` host updates and `SettingsContext`.

[Details in Release Notes](release-notes/v2.0.0.md)

---

## [v1.4.7] - 2026-07-30
### Added
* Progressive Web App (PWA) support with service worker asset caching, PWA manifests, and offline loopback execution capability.
* Live connection health indicators on Navbar and Status Bar with server reachability checks and online/offline network listeners.
* Embedded Nginx reverse proxy setup inside `DockerfileLivy` for native cross-origin resource sharing (CORS) header injection on port 8998.
* Redesigned Compute Resource UI in Connection Manager modal supporting cluster presets, driver/executor memory, CPU cores, and Spark submit configurations.
* SQL comment-based run history item naming (e.g. `-- Query Name`).
* Direct Monaco Editor command palette mapping (`Cmd+Shift+P` / `Ctrl+Shift+P`).
* VS Code-style sidebar snap-to-collapse when dragging below 80px and dual-border corner resizers.
* Extended Spark SQL autocomplete catalog with 100+ new Spark SQL functions and keywords.
* Privacy policy and security documentation (`PRIVACY.md`).

### Fixed
* Welcome Screen default state when all open editor tabs are closed.
* Keybinding conflicts between Monaco built-in palette shortcuts and browser commands.

[Details in Release Notes](release-notes/v1.4.7.md)

---

## [v1.4.6] - 2026-06-09
### Added
* Monaco model-based document swapping to preserve undo/redo history stacks, selection ranges, and scroll positions across tab switches.
* Closed tabs model cache holding recently closed files for up to 1 hour, allowing complete edit history restoration when a closed tab is reopened (e.g. via `Cmd+Shift+T` / `Ctrl+Shift+T`).
* Browser-safe tab switching hotkeys (`Alt + [` for previous tab, `Alt + ]` for next tab, `Alt + PageUp`/`PageDown` for navigation, and `Alt + 1...9` to switch directly to tabs 1-9) that bypass browser interceptions on macOS and Windows/Linux.
* Classic Nokia Snake and retro Bounce game easter egg integrations, triggered by running SQL commands (e.g. `play snake`, `play bounce`) or via Command Palette actions.
* Local storage persistence for active sidebar tabs and the search query field across page refreshes.
* Escaped column names containing spaces with backticks inside Schema Explorer actions.

### Fixed
* Swallowed keypresses inside Monaco editor by routing callback triggers through React references (`useRef`), resolving stale closures for all hotkeys.

[Details in Release Notes](release-notes/v1.4.6.md)

---

## [v1.4.5] - 2026-06-04
### Added
* Tabbed navigation switcher inside the Connection Manager modal, dividing settings into **Livy Hosts**, **Spark Config**, and **JARs & Libraries**.
* Dynamic chevron rotation transition classes (`rotate-90`) in collapsible Settings Panel headers.
* Segmented control switcher for Light/Dark color themes in the Appearance sidebar.
* Monospace URLs, glowing pulse active badges, and hover actions inside the Livy Hosts list.
* Session Manager status cards with dynamically mapped colored status pills (e.g. green for `idle`, orange pulse for `starting`, red for `dead`/`killed`).
* Copyable CORS configuration troubleshooting panel inside the Livy connection tab.
* Grid layout displaying Spark properties inside responsive key-value tags.
* JAR dependency managers listing active JAR endpoints with packages icons.
* Monaco editor scroll position, cursor position, selection ranges, and folding editor state persistence across tab switches.
* VS Code-style preview tabs (single click opens a file in italics in preview mode, double click or editing promotes it to permanent tab).
* Integrated project-wide search matches to open file tabs and jump directly to matching line inside Monaco editor.
* Replaced native browser blocking confirm dialogs (for deleting SQL files and dropping database tables) with custom-styled confirmation overlay modals.

### Fixed
* Swallowed keypresses on Monaco editor, explicitly registering `Ctrl+P`/`Ctrl+Cmd+P` shortcut override actions to open Command Center instead of browser print.
* Host-switching race condition where Session Manager did not refresh by writing updates to `localStorage` synchronously.
* Results tab styling so the scrollbar starts after column headers, and relocated the "Hide History" toggle from the result tab bar to the history header.

[Details in Release Notes](release-notes/v1.4.5.md)

---

## [v1.4.4] - 2026-06-04
### Added
* VS Code-style workspace layout integrating vertical collapsible sidebar activity bars.
* Centered Command Center button inside a slim top Title Bar.
* Floating fuzzy-matching Command Palette with recents memory.
* On-demand per-tab results sessions list allowing users to preserve previous execution outputs.

[Details in Release Notes](release-notes/v1.4.4.md)

---

## [v1.4.3] - 2026-06-02
### Added
* VS Code-style vertical collapsible sidebar layout integrating **Open Editors**, **File Explorer**, and **Schema Explorer**.
* Session-based closed tabs history queue with `⌘+Shift+T` / `⌘+⌥+T` restoration.
* Dynamic Welcome Screen displaying layout guides and actions when all tabs are closed.
* Statement-by-statement SQL formatting and minification using a custom semicolon parser.
* Keycap configurations fallback mapping `e.code` (e.g. `KeyT`) to resolve macOS Option/Alt layout symbol conflicts.
* "Close All" action for open editors with automated sequential prompts for dirty tabs.

### Fixed
* Monaco Editor event swallowing, preventing keyboard shortcuts from failing when the editor has focus.
* Conflict issues on browser standard commands (`Cmd+Shift+N`, `Cmd+Shift+W`) by remapping to alternative shortcut layouts (`Cmd+Option+N`, `Cmd+Option+W`).

[Details in Release Notes](release-notes/v1.4.3.md)

---

## [v1.4.2] - 2026-02-21
### Added
* Query History Panel searchable modal (`Cmd+H`) storing the last 50 queries in localStorage.
* Light / Dark Theme toggle synchronised with Monaco Editor.
* Status bar indicating session state, host name, cursor coordinates, and rows count.
* Glyph Context Menu in editor gutter providing inline statement Run, Format, and Minify.
* Keyboard Shortcuts display helper modal (`Cmd+/`).
* Connection configurations JAR file attachments loader.
* Shared `SchemaContext` for live schema catalog autocomplete.

### Fixed
* Intercepted `Cmd+K` Monaco key swallowing, routing it to Schema Search explorer.

[Details in Release Notes](release-notes/v1.4.2.md)

---

## [v1.3.0] - 2026-02-16
### Added
* Inline SQL query execution from the Monaco gutter using statement play glyphs.
* Production multi-stage Docker builds and `docker-compose.yml` local orchestration stack.
* Session Manager dropdown to attach, create named, or delete sessions.
* Toast Query execution status alerts and native browser background notifications.
* Real-time search filter and drop table support in Schema catalog navigator.
* Structured data copy-to-clipboard CSV, error logs, and execution plan exporters.

[Details in Release Notes](release-notes/v1.3.0.md)

---

## [v1.2.0] - 2026-02-11
### Added
* Per-Tab SQL results and execution outputs state isolation.
* High-performance scroll-virtualized table grid renderer.
* Live timer execution indicators.

[Details in Release Notes](release-notes/v1.2.0.md)

---

## [v1.1.1] - 2026-02-11
### Added
* Spark SQL boilerplate snippets autocomplete templates (CSV, JSON, Parquet) with interactive tab stops.

[Details in Release Notes](release-notes/v1.1.1.md)

---

## [v1.1.0] - 2026-02-10
### Added
* Initial release of the Livy SQL Web UI with session configuration tools.
