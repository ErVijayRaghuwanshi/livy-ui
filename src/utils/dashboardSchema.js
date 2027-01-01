import { v4 as uuidv4 } from "uuid";
import { getGlobalDashboardSettings } from "./dashboardSettings";

export const DASHBOARD_FILE_EXT = ".dashboard.json";

export const TIME_RANGE_PRESETS = [
  { id: "all", label: "All time", ms: null },
  { id: "15m", label: "Last 15 minutes", ms: 15 * 60 * 1000 },
  { id: "1h", label: "Last 1 hour", ms: 60 * 60 * 1000 },
  { id: "6h", label: "Last 6 hours", ms: 6 * 60 * 60 * 1000 },
  { id: "24h", label: "Last 24 hours", ms: 24 * 60 * 60 * 1000 },
  { id: "7d", label: "Last 7 days", ms: 7 * 24 * 60 * 60 * 1000 },
  { id: "30d", label: "Last 30 days", ms: 30 * 24 * 60 * 60 * 1000 },
  { id: "90d", label: "Last 90 days", ms: 90 * 24 * 60 * 60 * 1000 },
  { id: "1y", label: "Last 1 year", ms: 365 * 24 * 60 * 60 * 1000 },
];

function toSqlTimestamp(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/**
 * Resolves a dashboard timeRange object into concrete SQL timestamps and display label.
 * @param {object} [timeRange]
 */
export function resolveTimeRangeBounds(timeRange = {}) {
  const preset = timeRange?.preset || "all";
  if (preset === "custom" && (timeRange.from || timeRange.to)) {
    const fromDate = timeRange.from ? new Date(timeRange.from) : new Date(0);
    const toDate = timeRange.to ? new Date(timeRange.to) : new Date();
    const rawFrom = Number.isNaN(fromDate.getTime()) ? new Date(0) : fromDate;
    const rawTo = Number.isNaN(toDate.getTime()) ? new Date() : toDate;
    // Ensure chronological order so BETWEEN A AND B never receives reversed bounds
    const [safeFrom, safeTo] =
      rawFrom.getTime() <= rawTo.getTime() ? [rawFrom, rawTo] : [rawTo, rawFrom];
    const shortFrom = toSqlTimestamp(safeFrom).slice(0, 16);
    const shortTo = toSqlTimestamp(safeTo).slice(0, 16);
    const sameDay = shortFrom.slice(0, 10) === shortTo.slice(0, 10);
    const isFullDay =
      sameDay &&
      shortFrom.endsWith("00:00") &&
      shortTo.endsWith("23:59");
    return {
      isAll: false,
      preset: "custom",
      fromSql: toSqlTimestamp(safeFrom),
      toSql: toSqlTimestamp(safeTo),
      fromDate: toSqlTimestamp(safeFrom).slice(0, 10),
      toDate: toSqlTimestamp(safeTo).slice(0, 10),
      fromEpochSec: Math.floor(safeFrom.getTime() / 1000),
      toEpochSec: Math.floor(safeTo.getTime() / 1000),
      fromEpochMs: safeFrom.getTime(),
      toEpochMs: safeTo.getTime(),
      fromIso: safeFrom.toISOString(),
      toIso: safeTo.toISOString(),
      label: isFullDay
        ? `${shortFrom.slice(0, 10)} (Day)`
        : `${shortFrom} → ${shortTo}`,
    };
  }

  const found = TIME_RANGE_PRESETS.find((p) => p.id === preset);
  if (!found || !found.ms) {
    const now = new Date();
    return {
      isAll: true,
      preset: "all",
      fromSql: "1970-01-01 00:00:00",
      toSql: toSqlTimestamp(now),
      fromDate: "1970-01-01",
      toDate: toSqlTimestamp(now).slice(0, 10),
      fromEpochSec: 0,
      toEpochSec: Math.floor(now.getTime() / 1000),
      fromEpochMs: 0,
      toEpochMs: now.getTime(),
      fromIso: null,
      toIso: null,
      label: "All time",
    };
  }

  const now = new Date();
  const fromDate = new Date(now.getTime() - found.ms);
  return {
    isAll: false,
    preset: found.id,
    fromSql: toSqlTimestamp(fromDate),
    toSql: toSqlTimestamp(now),
    fromDate: toSqlTimestamp(fromDate).slice(0, 10),
    toDate: toSqlTimestamp(now).slice(0, 10),
    fromEpochSec: Math.floor(fromDate.getTime() / 1000),
    toEpochSec: Math.floor(now.getTime() / 1000),
    fromEpochMs: fromDate.getTime(),
    toEpochMs: now.getTime(),
    fromIso: fromDate.toISOString(),
    toIso: now.toISOString(),
    label: found.label,
  };
}

export const WIDGET_TYPES = [
  { id: "kpi", label: "KPI Card" },
  { id: "stat", label: "Stat / KPI (Thresholds)" },
  { id: "countdown", label: "Countdown & Alert" },
  { id: "bar", label: "Bar Chart" },
  { id: "stacked_bar", label: "Stacked Bar" },
  { id: "horizontal_bar", label: "Horizontal Bar" },
  { id: "line", label: "Line Chart" },
  { id: "area", label: "Area Chart" },
  { id: "pie", label: "Donut / Pie" },
  { id: "treemap", label: "Treemap" },
  { id: "gauge", label: "Radial Gauge" },
  { id: "ring_gauge", label: "Ring Gauge (Multi-Metric)" },
  { id: "grade_gauge", label: "Grade / Stage Gauge" },
  { id: "gauge_clock", label: "Analog Clock (Gauge)" },
  { id: "radar", label: "Radar Chart" },
  { id: "heatmap", label: "Matrix Heatmap" },
  { id: "calendar", label: "Calendar Heatmap" },
  { id: "scatter", label: "Scatter Plot" },
  { id: "bubble", label: "Bubble Scatter" },
  { id: "funnel", label: "Funnel" },
  { id: "graph", label: "Network Graph" },
  { id: "sankey", label: "Sankey Flow" },
  { id: "tree", label: "Tree Hierarchy" },
  { id: "radial_tree", label: "Radial Tree" },
  { id: "geo_map", label: "Geo / Map" },
  { id: "table", label: "Data Table" },
  { id: "profile_card", label: "Profile / Entity Card" },
  { id: "media_gallery", label: "Media / Image Gallery" },
  { id: "reel_player", label: "Reel / Video Player" },
  { id: "timeline", label: "Event Timeline" },
  { id: "json_inspector", label: "JSON / Struct Inspector" },
  { id: "text_marquee", label: "Animated Text / Ticker" },
  { id: "digital_display", label: "Digital / 7-Segment Display" },
  { id: "markdown", label: "Markdown Note" },
  { id: "form", label: "Custom Form" },
  { id: "quiz", label: "Interactive Quiz" },
  { id: "debounce_search", label: "Debounced Search & Picker" },
  { id: "file_upload", label: "File Upload (DuckDB)" },
  { id: "httpfs", label: "HTTPFS Data Source (DuckDB)" },
  { id: "data_inspector", label: "Data Inspector (Parquet / Tables)" },
  { id: "data_source", label: "Data Source (Upload / URL / Inspect)" },
];

export const LEGACY_HIDDEN_WIDGET_TYPES = new Set([
  "file_upload",
  "httpfs",
  "data_inspector",
]);

export const NON_SQL_WIDGET_TYPES = new Set([
  "markdown",
  "form",
  "debounce_search",
  "file_upload",
  "gauge_clock",
  "httpfs",
  "data_inspector",
  "data_source",
]);

/**
 * Returns true if a widget or widget type does not execute a passive SQL query on refresh.
 * @param {object|string|null} widgetOrType
 * @returns {boolean}
 */
export function isNonSqlWidget(widgetOrType) {
  if (!widgetOrType) return false;
  const t = typeof widgetOrType === "string" ? widgetOrType : widgetOrType.type;
  if (NON_SQL_WIDGET_TYPES.has(t)) return true;
  if (
    typeof widgetOrType === "object" &&
    (t === "text_marquee" || t === "digital_display" || t === "quiz") &&
    !String(widgetOrType.sql || "").trim()
  ) {
    return true;
  }
  return false;
}

/**
 * Checks whether a file object or filename represents a livy-ui dashboard file.
 * @param {object|string|null} fileOrName
 * @returns {boolean}
 */
export function isDashboardFile(fileOrName) {
  if (!fileOrName) return false;
  if (typeof fileOrName === "object") {
    if (fileOrName.fileType === "dashboard") return true;
    const name = String(fileOrName.name || "").toLowerCase();
    return name.endsWith(DASHBOARD_FILE_EXT);
  }
  return String(fileOrName).toLowerCase().endsWith(DASHBOARD_FILE_EXT);
}

/**
 * Creates a truly blank dashboard model with zero sample widgets or default parameters.
 * Used for Draft-First creation on `New Dashboard`.
 */
export function createBlankDashboard(title = "Untitled Dashboard", computeEngine = "auto") {
  const cleanTitle = String(title || "Untitled Dashboard")
    .replace(/\.dashboard\.json$/i, "")
    .trim() || "Untitled Dashboard";
  const globalCfg = getGlobalDashboardSettings();

  return {
    version: 1,
    title: cleanTitle,
    description: "",
    refreshIntervalSec: 0,
    layoutMode: globalCfg.defaultLayoutMode === "auto" ? "auto" : "grid",
    compute: {
      engine: computeEngine || "auto",
      overrideWidgets: Boolean(computeEngine && computeEngine !== "auto"),
      hostId: null,
      database: "",
    },
    timeRange: { preset: globalCfg.defaultTimeRangePreset || "all", from: null, to: null },
    parameters: {},
    widgets: [],
  };
}

/**
 * Creates a starter dashboard JSON model with sample widgets so new dashboards are immediately useful.
 * @param {string} [title]
 * @returns {object}
 */
export function createDefaultDashboard(title = "Analytics Dashboard") {
  const cleanTitle = String(title || "Analytics Dashboard")
    .replace(/\.dashboard\.json$/i, "")
    .trim() || "Analytics Dashboard";
  const globalCfg = getGlobalDashboardSettings();

  return {
    version: 1,
    title: cleanTitle,
    description: "Interactive SQL BI Dashboard with Spark & Doris lineage tracking",
    refreshIntervalSec: 0,
    layoutMode: globalCfg.defaultLayoutMode === "auto" ? "auto" : "grid",
    timeRange: { preset: globalCfg.defaultTimeRangePreset || "all", from: null, to: null },
    parameters: {
      limit: String(globalCfg.defaultLimit || "50"),
    },
    widgets: [
      {
        id: uuidv4(),
        title: "Sample Metric",
        type: "kpi",
        sql: "SELECT 1482910 AS total_revenue, '+14.2% vs prior 30d' AS delta",
        compute: { engine: "auto", hostId: null, database: "" },
        mapping: {
          valueField: "total_revenue",
          deltaField: "delta",
          format: "number",
        },
        layout: { colSpan: 1, rowSpan: 1 },
        cachedResult: {
          fields: [
            { name: "total_revenue", type: "bigint" },
            { name: "delta", type: "string" },
          ],
          rows: [{ total_revenue: 1482910, delta: "+14.2% vs prior 30d" }],
          rowCount: 1,
          executionTimeMs: 0,
          updatedAt: null,
        },
      },
      {
        id: uuidv4(),
        title: "Revenue by Channel (Demo)",
        type: "bar",
        sql: "WITH channel_sales AS (\n  SELECT 'Direct' AS channel, 420 AS revenue\n  UNION ALL SELECT 'Organic' AS channel, 310 AS revenue\n  UNION ALL SELECT 'Partner' AS channel, 195 AS revenue\n  UNION ALL SELECT 'Paid' AS channel, 260 AS revenue\n)\nSELECT channel, revenue FROM channel_sales LIMIT {{limit}}",
        compute: { engine: "auto", hostId: null, database: "" },
        mapping: {
          xField: "channel",
          yFields: ["revenue"],
        },
        layout: { colSpan: 2, rowSpan: 1 },
        cachedResult: {
          fields: [
            { name: "channel", type: "string" },
            { name: "revenue", type: "int" },
          ],
          rows: [
            { channel: "Direct", revenue: 420 },
            { channel: "Organic", revenue: 310 },
            { channel: "Partner", revenue: 195 },
            { channel: "Paid", revenue: 260 },
          ],
          rowCount: 4,
          executionTimeMs: 0,
          updatedAt: null,
        },
      },
      {
        id: uuidv4(),
        title: "Notes",
        type: "markdown",
        sql: "",
        markdown:
          "### Getting Started\n- Edit any widget or click **+ Add Widget** to run Spark / Doris SQL.\n- Use `{{limit}}` or `{{param}}` in SQL to bind to the global parameter bar.\n- Switch to **Data Lineage** to trace source tables, CTEs, and column projections.",
        compute: { engine: "auto", hostId: null, database: "" },
        mapping: {},
        layout: { colSpan: 1, rowSpan: 1 },
      },
    ],
  };
}

/**
 * Safely parses dashboard JSON content, returning { model, error }.
 * @param {string} raw
 * @returns {{ model: object, error: string|null }}
 */
export function parseDashboardContent(raw) {
  if (!raw || !String(raw).trim()) {
    return { model: createDefaultDashboard(), error: null };
  }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { model: createDefaultDashboard(), error: "Dashboard JSON must be an object." };
    }
    const model = {
      version: parsed.version || 1,
      title: typeof parsed.title === "string" ? parsed.title : "Untitled Dashboard",
      description: typeof parsed.description === "string" ? parsed.description : "",
      refreshIntervalSec: Number(parsed.refreshIntervalSec) || 0,
      layoutMode: parsed.layoutMode === "auto" ? "auto" : "grid",
      compute:
        parsed.compute && typeof parsed.compute === "object"
          ? {
              engine: parsed.compute.engine || "auto",
              overrideWidgets: Boolean(parsed.compute.overrideWidgets),
              hostId: parsed.compute.hostId || null,
              database: parsed.compute.database || "",
            }
          : { engine: "auto", overrideWidgets: false, hostId: null, database: "" },
      timeRange:
        parsed.timeRange && typeof parsed.timeRange === "object"
          ? {
              preset: parsed.timeRange.preset || "all",
              from: parsed.timeRange.from || null,
              to: parsed.timeRange.to || null,
            }
          : { preset: "all", from: null, to: null },
      parameters:
        parsed.parameters && typeof parsed.parameters === "object" && !Array.isArray(parsed.parameters)
          ? { ...parsed.parameters }
          : {},
      widgets: Array.isArray(parsed.widgets) ? parsed.widgets : [],
    };
    return { model, error: null };
  } catch (err) {
    return {
      model: createDefaultDashboard("Invalid Dashboard"),
      error: err?.message || "Invalid JSON in dashboard file.",
    };
  }
}

/**
 * Serializes a dashboard model to formatted JSON.
 * @param {object} model
 * @returns {string}
 */
export function serializeDashboardContent(model) {
  return JSON.stringify(model, null, 2) + "\n";
}

/**
 * Normalizes a ResultTable payload into a compact cachedResult for a dashboard widget.
 * @param {object} result - ResultTable result prop
 * @returns {{ fields: Array, rows: Array, rowCount: number }|null}
 */
export function normalizeResultSnapshot(result) {
  const payload = result?.data?.["application/json"];
  if (!payload || !Array.isArray(payload.data)) return null;
  const fields = Array.isArray(payload.schema?.fields)
    ? payload.schema.fields.map((f) => ({
        name: typeof f === "string" ? f : f.name || String(f),
        type: typeof f === "object" && f.type ? String(f.type) : "string",
      }))
    : [];

  const rows = payload.data.slice(0, 200).map((row) => {
    if (Array.isArray(row)) {
      const obj = {};
      fields.forEach((f, idx) => {
        obj[f.name] = row[idx];
      });
      return obj;
    }
    return row && typeof row === "object" ? { ...row } : { value: row };
  });

  return {
    fields,
    rows,
    rowCount: payload.data.length,
    executionTimeMs: Math.round(result?.executionTime || 0),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Infers sensible default chart field mappings from a result's fields.
 * @param {Array<{name: string, type: string}>} fields
 * @param {string} type
 * @returns {object}
 */
export function inferWidgetMapping(fields = [], type = "table") {
  if (!Array.isArray(fields) || fields.length === 0) return {};
  const numericFields = fields.filter((f) =>
    /int|long|bigint|double|float|decimal|number|short|byte/i.test(f.type || "")
  );
  const labelFields = fields.filter((f) => !numericFields.includes(f));

  const xField = labelFields[0]?.name || fields[0]?.name || "";
  const yFields =
    numericFields.length > 0
      ? numericFields.slice(0, 3).map((f) => f.name)
      : fields.length > 1
      ? [fields[1].name]
      : [fields[0].name];

  if (type === "kpi" || type === "stat") {
    return {
      valueField: numericFields[0]?.name || fields[0]?.name || "",
      deltaField: fields[1]?.name || "",
      format: "number",
      ...(type === "stat" ? { valueSize: "xl", colorMode: "value", baseColor: "default" } : {}),
    };
  }
  if (type === "gauge" || type === "grade_gauge") {
    return {
      valueField: numericFields[0]?.name || fields[0]?.name || "",
      min: 0,
      max: 100,
      suffix: "%",
    };
  }
  if (type === "heatmap" || type === "graph" || type === "sankey" || type === "tree" || type === "radial_tree") {
    return {
      xField: labelFields[0]?.name || fields[0]?.name || "",
      yField: labelFields[1]?.name || fields[1]?.name || "",
      valueField: numericFields[0]?.name || fields[2]?.name || fields[1]?.name || "",
    };
  }
  if (type === "calendar") {
    return {
      xField: labelFields[0]?.name || fields[0]?.name || "",
      valueField: numericFields[0]?.name || fields[1]?.name || fields[0]?.name || "",
    };
  }
  if (type === "geo_map") {
    const latCol = fields.find((f) => /lat/i.test(f.name))?.name || numericFields[0]?.name || "";
    const lonCol = fields.find((f) => /lon|lng/i.test(f.name))?.name || numericFields[1]?.name || "";
    const valCol =
      numericFields.find((f) => f.name !== latCol && f.name !== lonCol)?.name || "";
    return {
      xField: lonCol,
      yField: latCol,
      valueField: valCol,
      labelField: labelFields[0]?.name || "",
    };
  }
  if (
    type === "bar" ||
    type === "stacked_bar" ||
    type === "horizontal_bar" ||
    type === "line" ||
    type === "area" ||
    type === "pie" ||
    type === "treemap" ||
    type === "ring_gauge" ||
    type === "radar" ||
    type === "funnel"
  ) {
    return {
      xField,
      yFields:
        type === "pie" || type === "treemap" || type === "ring_gauge" || type === "horizontal_bar" || type === "funnel"
          ? [yFields[0]]
          : yFields,
    };
  }
  if (type === "scatter" || type === "bubble") {
    return {
      xField: numericFields[0]?.name || fields[0]?.name || "",
      yFields: [numericFields[1]?.name || numericFields[0]?.name || fields[1]?.name || ""],
      valueField: numericFields[2]?.name || numericFields[0]?.name || "",
      labelField: labelFields[0]?.name || "",
    };
  }
  return {};
}

/**
 * Normalizes legacy { colSpan: 1..4, rowSpan: 1..2 } into 12-column grid { w: 2..12, h: 3..16 }
 * while preserving backwards compatibility.
 * @param {object} widget
 * @returns {{ w: number, h: number, colSpan: number, rowSpan: number }}
 */
export function normalizeWidgetLayout(widget) {
  const layout = widget?.layout || {};
  const legacyCol = Math.min(4, Math.max(1, Number(layout.colSpan) || 1));
  const legacyRow = Math.min(2, Math.max(1, Number(layout.rowSpan) || 1));
  const defaultH =
    widget?.type === "kpi" || widget?.type === "stat" || widget?.type === "countdown"
      ? 3
      : widget?.type === "gauge" ||
        widget?.type === "grade_gauge" ||
        widget?.type === "ring_gauge" ||
        widget?.type === "gauge_clock"
      ? 3
      : widget?.type === "table"
      ? 7
      : widget?.type === "data_source" || widget?.type === "data_inspector"
      ? 8
      : 5;

  const w = layout.w ? Math.min(12, Math.max(2, Number(layout.w))) : legacyCol * 3;
  const h = layout.h ? Math.min(16, Math.max(2, Number(layout.h))) : legacyRow * defaultH;
  const hasX = Number.isFinite(Number(layout.x)) && layout.x !== null && layout.x !== "";
  const hasY = Number.isFinite(Number(layout.y)) && layout.y !== null && layout.y !== "";
  const x = hasX ? Math.min(12 - w, Math.max(0, Math.round(Number(layout.x)))) : undefined;
  const y = hasY ? Math.max(0, Math.round(Number(layout.y))) : undefined;
  return {
    x,
    y,
    w,
    h,
    colSpan: Math.min(4, Math.max(1, Math.round(w / 3))),
    rowSpan: h >= 9 ? 2 : 1,
  };
}

function rectsCollide(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/**
 * Resolves explicit 12-column (x, y, w, h) coordinates for all widgets,
 * auto-packing legacy widgets without (x, y) and pushing colliding widgets down.
 * @param {Array<object>} widgets
 * @param {string|null} [pinnedId]
 * @returns {Array<object>}
 */
export function resolveGridLayout(widgets = [], pinnedId = null) {
  const entries = (widgets || []).map((widget, idx) => ({
    widget,
    idx,
    norm: normalizeWidgetLayout(widget),
  }));

  const placed = [];
  const findBlocker = (rect) => placed.find((p) => rectsCollide(rect, p));

  const placeAt = (entry, startX, startY) => {
    const rect = {
      id: entry.widget.id,
      x: Math.min(12 - entry.norm.w, Math.max(0, startX)),
      y: Math.max(0, startY),
      w: entry.norm.w,
      h: entry.norm.h,
    };
    let blocker = findBlocker(rect);
    while (blocker) {
      rect.y = blocker.y + blocker.h;
      blocker = findBlocker(rect);
    }
    placed.push(rect);
    return rect;
  };

  const pinned = pinnedId ? entries.find((e) => e.widget.id === pinnedId) : null;
  if (pinned) {
    placeAt(pinned, pinned.norm.x ?? 0, pinned.norm.y ?? 0);
  }

  const withCoords = entries
    .filter((e) => e !== pinned && e.norm.x !== undefined && e.norm.y !== undefined)
    .sort((a, b) => a.norm.y - b.norm.y || a.norm.x - b.norm.x || a.idx - b.idx);

  withCoords.forEach((e) => {
    placeAt(e, e.norm.x, e.norm.y);
  });

  // Auto-pack legacy widgets without explicit (x, y) left-to-right, top-to-bottom
  const legacy = entries.filter(
    (e) => e !== pinned && (e.norm.x === undefined || e.norm.y === undefined)
  );
  legacy.forEach((e) => {
    let found = null;
    for (let y = 0; y < 500 && !found; y++) {
      for (let x = 0; x <= 12 - e.norm.w; x++) {
        const candidate = { x, y, w: e.norm.w, h: e.norm.h };
        if (!findBlocker(candidate)) {
          found = candidate;
          break;
        }
      }
    }
    placeAt(e, found ? found.x : 0, found ? found.y : 0);
  });

  const rectById = new Map(placed.map((r) => [r.id, r]));
  return entries
    .map((e) => {
      const r = rectById.get(e.widget.id);
      return {
        ...e.widget,
        layout: {
          ...(e.widget.layout || {}),
          x: r.x,
          y: r.y,
          w: r.w,
          h: r.h,
          colSpan: e.norm.colSpan,
          rowSpan: e.norm.rowSpan,
        },
      };
    })
    .sort((a, b) => a.layout.y - b.layout.y || a.layout.x - b.layout.x);
}

/**
 * Moves a widget to explicit (targetX, targetY) in the 12-column grid and resolves collisions.
 * @param {Array<object>} widgets
 * @param {string} widgetId
 * @param {number} targetX
 * @param {number} targetY
 * @returns {Array<object>}
 */
export function moveWidgetToGridPos(widgets = [], widgetId, targetX, targetY) {
  const updated = (widgets || []).map((w) => {
    if (w.id !== widgetId) return w;
    const norm = normalizeWidgetLayout(w);
    return {
      ...w,
      layout: {
        ...(w.layout || {}),
        x: Math.min(12 - norm.w, Math.max(0, Math.round(targetX))),
        y: Math.max(0, Math.round(targetY)),
        w: norm.w,
        h: norm.h,
      },
    };
  });
  return resolveGridLayout(updated, widgetId);
}

/**
 * Vertically compacts 12-column grid widgets by sliding each widget upward
 * into the lowest non-colliding row while preserving x, w, and h.
 * @param {Array<object>} widgets
 * @returns {Array<object>}
 */
export function compactGridLayout(widgets = []) {
  const resolved = resolveGridLayout(widgets || []);
  const placed = [];

  return resolved.map((widget) => {
    const { x, w, h } = widget.layout;
    let nextY = 0;
    while (
      placed.some(
        (p) => x < p.x + p.w && x + w > p.x && nextY < p.y + p.h && nextY + h > p.y
      )
    ) {
      nextY += 1;
    }
    const rect = { x, y: nextY, w, h };
    placed.push(rect);
    return {
      ...widget,
      layout: {
        ...widget.layout,
        x,
        y: nextY,
        w,
        h,
      },
    };
  });
}

/**
 * Detects whether vertical empty space exists in the current 12-column grid layout.
 * @param {Array<object>} widgets
 * @returns {{ hasGaps: boolean, gapRows: number }}
 */
export function hasGridGaps(widgets = []) {
  const resolved = resolveGridLayout(widgets || []);
  const compacted = compactGridLayout(resolved);
  const compById = new Map(compacted.map((w) => [w.id, w.layout.y]));
  let gapRows = 0;
  for (const w of resolved) {
    const diff = w.layout.y - (compById.get(w.id) ?? w.layout.y);
    if (diff > 0) gapRows += diff;
  }
  return { hasGaps: gapRows > 0, gapRows };
}

/**
 * Merges incoming dashboard widgets into an existing dashboard model.
 * Keeps existing widgets untouched and appends incoming widgets that are missing
 * (matched by widget id or normalized title), placing them cleanly below existing panels.
 * @param {object} existingModel
 * @param {object} incomingModel
 * @returns {{ model: object, addedCount: number, addedTitles: Array<string> }}
 */
export function mergeDashboardWidgets(existingModel, incomingModel) {
  const existingWidgets = Array.isArray(existingModel?.widgets) ? existingModel.widgets : [];
  const incomingWidgets = Array.isArray(incomingModel?.widgets) ? incomingModel.widgets : [];

  const existingIds = new Set(existingWidgets.map((w) => w?.id).filter(Boolean));
  const existingTitles = new Set(
    existingWidgets.map((w) => String(w?.title || "").trim().toLowerCase()).filter(Boolean)
  );

  const isGrid = existingModel?.layoutMode !== "auto";
  const resolvedExisting = isGrid ? resolveGridLayout(existingWidgets) : existingWidgets;
  let maxBottomY = resolvedExisting.reduce(
    (max, w) => Math.max(max, (Number(w?.layout?.y) || 0) + (Number(w?.layout?.h) || 0)),
    0
  );

  const toAdd = [];
  for (const w of incomingWidgets) {
    if (!w || typeof w !== "object") continue;
    const wTitle = String(w.title || "").trim().toLowerCase();
    if ((w.id && existingIds.has(w.id)) || (wTitle && existingTitles.has(wTitle))) {
      continue;
    }
    const norm = normalizeWidgetLayout(w);
    const cloned = {
      ...w,
      id: w.id || uuidv4(),
      layout: isGrid
        ? {
            ...(w.layout || {}),
            x: 0,
            y: maxBottomY,
            w: norm.w,
            h: norm.h,
            colSpan: norm.colSpan,
            rowSpan: norm.rowSpan,
          }
        : { ...(w.layout || {}) },
    };
    maxBottomY += norm.h;
    toAdd.push(cloned);
  }

  const nextWidgets = isGrid
    ? resolveGridLayout([...existingWidgets, ...toAdd])
    : [...existingWidgets, ...toAdd];

  return {
    model: {
      ...(existingModel || {}),
      widgets: nextWidgets,
    },
    addedCount: toAdd.length,
    addedTitles: toAdd.map((w) => w.title || w.id || "Untitled widget"),
  };
}

/**
 * Returns SQL widgets whose SQL or pagination config depends on any parameter key in `changedKeys`.
 * @param {Array<object>} widgets
 * @param {Array<string>} changedKeys
 * @returns {Array<object>}
 */
export function getDependentWidgets(widgets = [], changedKeys = []) {
  const keys = (changedKeys || []).map((k) => String(k || "").trim()).filter(Boolean);
  if (keys.length === 0) return [];
  const patterns = keys.map(
    (k) => new RegExp(`\\{\\{\\s*${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\}\\}`)
  );
  return (widgets || []).filter((w) => {
    if (!w || isNonSqlWidget(w)) return false;
    const sql = String(w.sql || "");
    if (patterns.some((re) => re.test(sql))) return true;
    const p = w.pagination;
    if (p && typeof p === "object") {
      if (p.param && keys.includes(String(p.param))) return true;
      if (p.limitParam && keys.includes(String(p.limitParam))) return true;
    }
    return false;
  });
}

/**
 * Extracts parameter updates from a widget's query result according to `widget.exportParams`.
 * Supports shorthand `"paramName": "colName"` or `{ field: "colName", mode: "always" | "if_empty" }`.
 * @param {object} widget
 * @param {object} result
 * @param {object} currentParams
 * @returns {object|null} Partial parameter updates, or null if nothing changed.
 */
export function extractExportedParams(widget, result, currentParams = {}) {
  const spec = widget?.exportParams;
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) return null;
  const rows = Array.isArray(result?.rows) ? result.rows : [];
  const firstRow = rows[0] || null;

  const updates = {};
  let changed = false;

  for (const [paramKey, rule] of Object.entries(spec)) {
    if (!paramKey) continue;
    const cfg =
      typeof rule === "string"
        ? { field: rule, mode: "always" }
        : rule && typeof rule === "object"
        ? { field: rule.field || rule.column || paramKey, mode: rule.mode || "always" }
        : null;
    if (!cfg || !cfg.field) continue;

    const currentVal = currentParams?.[paramKey];
    if (cfg.mode === "if_empty" && currentVal !== undefined && currentVal !== null && String(currentVal).trim() !== "") {
      continue;
    }

    const rawVal = firstRow && Object.prototype.hasOwnProperty.call(firstRow, cfg.field)
      ? firstRow[cfg.field]
      : undefined;
    const nextVal = rawVal === null || rawVal === undefined ? "" : String(rawVal);

    // For cursor/always updates, clear to "" when no row/value exists so stale Next/Prev tokens don't stay enabled.
    if (cfg.mode === "if_empty" && !nextVal) continue;
    if (String(currentVal ?? "") !== nextVal) {
      updates[paramKey] = nextVal;
      changed = true;
    }
  }

  return changed ? updates : null;
}

/**
 * Resolves `onRowClick.setParams` templates (e.g. `{{row.video_id}}`) against a clicked row object.
 * @param {object} onRowClick
 * @param {object} row
 * @returns {object|null}
 */
export function resolveRowClickParams(onRowClick, row) {
  const setParams = onRowClick?.setParams;
  if (!setParams || typeof setParams !== "object" || !row || typeof row !== "object") {
    return null;
  }
  const updates = {};
  let hasAny = false;
  for (const [paramKey, expr] of Object.entries(setParams)) {
    if (!paramKey) continue;
    if (typeof expr === "string") {
      const resolved = expr.replace(/\{\{\s*row\.([a-zA-Z0-9_.-]+)\s*\}\}/g, (_, col) => {
        const val = row[col];
        return val === null || val === undefined ? "" : String(val);
      });
      updates[paramKey] = resolved;
      hasAny = true;
    } else if (expr !== undefined && expr !== null) {
      updates[paramKey] = String(expr);
      hasAny = true;
    }
  }
  return hasAny ? updates : null;
}

/**
 * Extracts lightweight search metadata from a `.dashboard.json` file object.
 * Parses JSON once so TitleBar, sidebar, and home screen share consistent widget matching.
 * @param {object} file
 */
export function getDashboardSearchMeta(file) {
  let title = String(file?.name || "Dashboard").replace(/\.dashboard\.json$/i, "");
  let description = "";
  let engine = "auto";
  let widgets = [];
  try {
    const parsed = JSON.parse(file?.content || "{}");
    if (parsed.title) title = String(parsed.title);
    if (parsed.description) description = String(parsed.description);
    if (parsed.compute?.engine) engine = String(parsed.compute.engine);
    if (Array.isArray(parsed.widgets)) {
      widgets = parsed.widgets.map((w) => ({
        id: w?.id || "",
        title: String(w?.title || "").trim(),
        type: String(w?.type || "").trim(),
        description: String(w?.description || "").trim(),
      }));
    }
  } catch {
    // ignore malformed dashboard JSON
  }
  return {
    id: file?.id,
    name: String(file?.name || ""),
    title,
    description,
    engine,
    widgetCount: widgets.length,
    widgets,
    file,
  };
}

/**
 * Filters dashboard metadata objects by title, filename, description, or widget title/type/description.
 * Returns matching items enriched with `matchedWidgets` (array of matched widget titles/types).
 * @param {Array<object>} metas
 * @param {string} query
 */
export function filterDashboardsByQuery(metas, query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) {
    return (metas || []).map((m) => ({ ...m, matchedWidgets: [] }));
  }
  return (metas || [])
    .map((m) => {
      const metaMatch =
        m.title.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q);
      const matchedWidgets = (m.widgets || [])
        .filter(
          (w) =>
            w.title.toLowerCase().includes(q) ||
            w.type.toLowerCase().includes(q) ||
            w.description.toLowerCase().includes(q)
        )
        .map((w) => w.title || w.type)
        .filter(Boolean);
      if (!metaMatch && matchedWidgets.length === 0) return null;
      return { ...m, matchedWidgets };
    })
    .filter(Boolean);
}
