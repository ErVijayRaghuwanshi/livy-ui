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
      label: `${shortFrom} → ${shortTo}`,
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
  { id: "markdown", label: "Markdown Note" },
];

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

  if (type === "kpi") {
    return {
      valueField: numericFields[0]?.name || fields[0]?.name || "",
      deltaField: fields[1]?.name || "",
      format: "number",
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
    widget?.type === "kpi" || widget?.type === "gauge"
      ? 3
      : widget?.type === "table"
      ? 7
      : 5;

  const w = layout.w ? Math.min(12, Math.max(2, Number(layout.w))) : legacyCol * 3;
  const h = layout.h ? Math.min(16, Math.max(3, Number(layout.h))) : legacyRow * defaultH;
  return {
    w,
    h,
    colSpan: Math.min(4, Math.max(1, Math.round(w / 3))),
    rowSpan: h >= 9 ? 2 : 1,
  };
}
