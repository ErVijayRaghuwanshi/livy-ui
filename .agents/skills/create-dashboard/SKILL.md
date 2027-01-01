---
name: create-dashboard
description: Create, edit, and validate declarative Livy UI .dashboard.json dashboards with all 38 built-in widget types, SQL/REST/file data sources, dynamic parameters, cross-filtering, pagination, and compute settings.
---

# Creating Declarative Livy UI Dashboards (`.dashboard.json`)

Use this skill whenever creating, reviewing, or updating a Livy UI dashboard JSON file under `dashboards/`.

## 1. File Naming & Top-Level Schema

- Save dashboard files as `dashboards/<slug>.dashboard.json`.
- Use valid JSON (no comments or trailing commas).
- Include `version: 1`, `title`, `description`, `layoutMode: "grid"`, `timeRange`, `parameters`, `compute`, and `widgets`.

```json
{
  "version": 1,
  "title": "My Analytics Dashboard",
  "description": "Concise summary of data sources and insights.",
  "refreshIntervalSec": 0,
  "layoutMode": "grid",
  "timeRange": { "preset": "all", "from": null, "to": null },
  "parameters": { "limit": "100" },
  "compute": {
    "engine": "duckdb",
    "hostId": null,
    "database": "",
    "overrideWidgets": false
  },
  "widgets": []
}
```

## 2. Grid Layout Rules (12-Column Grid)

Each widget defines `layout: { x, y, w, h, colSpan, rowSpan }`:
- **KPI / Stat / Gauge / Clock / Countdown**: `w: 3, h: 3` (or `h: 4`), `colSpan: 1, rowSpan: 1`
- **Standard Chart / Card**: `w: 6, h: 5` (or `h: 6`), `colSpan: 2, rowSpan: 1`
- **3-Column Row Card**: `w: 4, h: 5`, `colSpan: 1, rowSpan: 1`
- **Wide Table / Map / Banner**: `w: 12, h: 6–8`, `colSpan: 4, rowSpan: 1–2`
- Keep `x + w <= 12` and assign globally unique widget `id` values.

## 3. Compute & Instance Precedence

Matches `src/utils/dashboardRunner.js`:
- Supported `engine` values: `"auto"`, `"duckdb"`, `"doris"`, `"spark"`.
- When the dashboard toolbar selects a non-`"auto"` engine or instance, `overrideWidgets: true` is saved and overrides widget-level `engine`, `hostId`, and `database`.
- For **Doris**, `database` resolves: dashboard override → widget → dashboard default → host default.
- For **Spark (Livy)**, if `targetHost.id !== activeHost.id`, execution throws a clear mismatch error instead of silently running on the wrong cluster.
- For **DuckDB-WASM**, inline `VALUES` SQL and `read_json_auto(...)` run in-browser with zero backend server required.

## 4. All 38 Registered Widget Types

Source of truth: `WIDGET_TYPES` in `src/utils/dashboardSchema.js`.

### Metrics & Gauges
| `type` | Label | Key `mapping` fields |
|---|---|---|
| `kpi` | KPI Card | `valueField`, `deltaField`, `format` (`"number"`) |
| `stat` | Stat / KPI (Thresholds) | `valueField`, `deltaField`, `suffix`, `colorMode`, `thresholds[]` |
| `countdown` | Countdown & Alert | `remainingSecondsField`, `activeMessage`, `completedMessage`, `enableNotification`, `enableSound` |
| `gauge` | Radial Gauge | `valueField`, `min`, `max`, `suffix` |
| `ring_gauge` | Ring Gauge (Multi-Metric) | `xField`, `yFields[]` |
| `grade_gauge` | Grade / Stage Gauge | `valueField`, `min`, `max`, `suffix` |
| `gauge_clock` | Analog Clock (Gauge) | `timezone` (zero SQL) |

### Charts
| `type` | Label | Key `mapping` fields |
|---|---|---|
| `bar` | Bar Chart | `xField`, `yFields[]` |
| `stacked_bar` | Stacked Bar | `xField`, `yFields[]` |
| `horizontal_bar` | Horizontal Bar | `xField`, `yFields[]` |
| `line` | Line Chart | `xField`, `yFields[]` |
| `area` | Area Chart | `xField`, `yFields[]` |
| `pie` | Donut / Pie | `xField`, `yFields[]` |
| `treemap` | Treemap | `xField`, `yFields[]` |
| `radar` | Radar Chart | `xField`, `yFields[]` |
| `heatmap` | Matrix Heatmap | `xField`, `yField`, `valueField` |
| `calendar` | Calendar Heatmap | `xField` (`YYYY-MM-DD`), `valueField` |
| `scatter` | Scatter Plot | `xField`, `yField` |
| `bubble` | Bubble Scatter | `xField`, `yField`, `sizeField`, `labelField` |
| `funnel` | Funnel | `xField`, `yFields[]` |

### Topology, Hierarchy & Maps
| `type` | Label | Key `mapping` fields |
|---|---|---|
| `graph` | Network Graph | `xField` (source), `yField` (target), `valueField`, optional: `edgeLabelField`, `sourceImageField`, `targetImageField`, `sourceCategoryField`, `targetCategoryField`, `showEdgeLabels` (auto-capped at 40 edges; images accept `http(s)://` or `data:image/` with automatic circle fallback) |
| `sankey` | Sankey Flow | `xField` (source), `yField` (target), `valueField` |
| `tree` | Tree Hierarchy | `xField` (parent), `yField` (child), `valueField` |
| `radial_tree` | Radial Tree | `xField` (parent), `yField` (child), `valueField` |
| `geo_map` | Geo / Map | `xField` (lon), `yField` (lat), `valueField`, `labelField` (Vector, Satellite, and Dark modes share one unified Leaflet map) |

### Tables, OSINT & Media
| `type` | Label | Key `mapping` fields |
|---|---|---|
| `table` | Data Table | Optional `showSearch` toggle; supports sorting, column resize, regex filter, and pagination |
| `profile_card` | Profile / Entity Card | `nameField`, `handleField`, `avatarField`, `badgeField`, `bioField`, `tagsField`, metric fields |
| `media_gallery` | Media / Image Gallery | `imageField`, `titleField`, `subtitleField`, `badgeField`, `linkField`, optional: `autoSlideshow`, `slideshowIntervalSec` (large zoomable lightbox with Prev/Next & slideshow) |
| `reel_player` | Reel / Video Player | `videoField`, `posterField`, `titleField`, `subtitleField`, `viewsField`, `likesField`, `commentsField`, `sharesField`, `durationField`, optional: `autoPlay`, `loop`, `autoPlayNext`, `aspectRatio` (`auto` \| `16:9` \| `9:16` \| `4:3` \| `3:4` \| `1:1`), `objectFit` (`contain` \| `cover`) |
| `timeline` | Event Timeline | `timeField`, `titleField`, `descriptionField`, `statusField`, `actorField` |
| `json_inspector` | JSON / Struct Inspector | `jsonField` |

### Display & Notes
| `type` | Label | Key `mapping` / fields |
|---|---|---|
| `text_marquee` | Animated Text / Ticker | `text`, `speed`, `fontStyle`, `color`, `neonGlow`, `autoFit` |
| `digital_display` | Digital / 7-Segment Display | `valueField` or clock mode, `color`, `neonGlow`, `autoFit` |
| `markdown` | Markdown Note | Top-level `markdown` string (zero SQL) |

### Interactive & Data Ingestion
| `type` | Label | Config Object |
|---|---|---|
| `form` | Custom Form | `formConfig: { mode, submitLabel, resetLabel, autoRunDashboard, columns, fields[] }` |
| `quiz` | Interactive Quiz | `quizConfig: { mode, passScore, timerMinutes, shuffleQuestions, shuffleOptions, showExplanationOnSubmit, allowRetry, storageKey, questions[] }` (supports SQL rows OR inline questions; `localStorage` persistence; Study & Exam modes) |
| `debounce_search` | Debounced Search & Picker | `searchConfig: { queryParam, targetParam, titleField, subtitleField, valueField, badgeField, metricField, placeholder, debounceMs, minChars, initialQuery, autoRunDashboard }` |
| `file_upload` | File Upload (DuckDB) | `fileUploadConfig: { targetTable, ... }` |
| `httpfs` | HTTPFS Data Source (DuckDB) | `httpfsConfig: { url, targetTable, format, cacheTtlSec, paginationMode, maxPages }` |

## 5. Parameters, Time Macros & Interactivity

- **Template variables**: `{{param}}`, `${param}`, `$param`.
- **Time macros**: `$__timeFilter(col[, fmt])`, `$__unixEpochFilter(col)`, `$__unixEpochMillisFilter(col)`, `$__dateFilter(col)`, `{{__from}}`, `{{__to}}`.
- **Row-click param passing**: `onRowClick: { setParams: { video_id: "{{row.video_id}}" } }`.
- **Dynamic param export**: use `exportParams` on upstream widgets so downstream widgets automatically react.
- **Instant / offline rendering**: populate `cachedResult: { fields: [{ name, type }], rows: [...], rowCount, executionTimeMs, engine, updatedAt }` so widgets render on first paint even before running SQL.
- **Offline-safe demos**: prefer inline DuckDB `VALUES` SQL and `data:image/svg+xml;utf8,...` assets instead of brittle external image URLs or `localhost` dependencies.
- **DuckDB-WASM decimal gotcha**: always cast floating-point literals (especially `lat` / `lon` coordinates and percentages) with `::DOUBLE` in `VALUES` SQL so DuckDB Arrow serializes them as JS numbers instead of DECIMAL objects (`NaN` in `Number()`).

## 6. Validation Checklist

Run this check from the repo root after creating or editing a dashboard JSON:

```bash
node -e '
const fs = require("fs");
const target = process.argv[1];
const doc = JSON.parse(fs.readFileSync(target, "utf8"));
const schema = fs.readFileSync("./src/utils/dashboardSchema.js", "utf8");
const m = schema.match(/export const WIDGET_TYPES\s*=\s*\[([\s\S]*?)\];/);
const validTypes = new Set([...m[1].matchAll(/id:\s*["'\'']([^"'\'']+)["'\'']/g)].map((x) => x[1]));
const ids = doc.widgets.map((w) => w.id);
const dupIds = ids.filter((id, i) => ids.indexOf(id) !== i);
const unknownTypes = doc.widgets.filter((w) => !validTypes.has(w.type)).map((w) => `${w.id}:${w.type}`);
const badLayout = doc.widgets.filter((w) => w.layout && w.layout.x + w.layout.w > 12).map((w) => w.id);
console.log({ title: doc.title, widgets: doc.widgets.length, dupIds, unknownTypes, badLayout });
if (dupIds.length || unknownTypes.length || badLayout.length) process.exit(1);
' dashboards/<your-file>.dashboard.json
```

When verifying changes in the repo, run `npm run build` and leave commits/pushes until the user explicitly confirms after review.
