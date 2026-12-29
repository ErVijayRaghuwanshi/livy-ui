import { DATA_SOURCE_TYPES, SESSION_STATES } from "./constants.js";
import { detectSqlDialectIntent } from "./computeResolver.js";
import { resolveHostForEngine } from "./tableCompute.js";
import { resolveTimeRangeBounds } from "./dashboardSchema.js";
import * as livyApi from "../services/livyApi.js";
import * as dorisApi from "../services/dorisApi.js";
import * as duckdbApi from "../services/duckdbApi.js";

/**
 * Safely URL-encodes a template parameter value for API URLs / query strings.
 */
export function safeUrlEncode(value = "") {
  return encodeURIComponent(String(value ?? ""));
}

/**
 * Safely URL-decodes a percent-encoded value without throwing on malformed sequences.
 */
export function safeUrlDecode(value = "") {
  const s = String(value ?? "");
  try {
    return decodeURIComponent(s.replace(/\+/g, " "));
  } catch {
    return s;
  }
}

function formatTimeFilterExpr(col, formatArg, bounds) {
  if (!col || bounds.isAll) return "1=1";
  const fmt = String(formatArg || "datetime")
    .replace(/['"`]/g, "")
    .trim()
    .toLowerCase();

  switch (fmt) {
    case "epoch":
    case "epoch_s":
    case "unix":
    case "sec":
    case "seconds":
      return `${col} BETWEEN ${bounds.fromEpochSec} AND ${bounds.toEpochSec}`;
    case "epoch_ms":
    case "ms":
    case "millis":
    case "milliseconds":
      return `${col} BETWEEN ${bounds.fromEpochMs} AND ${bounds.toEpochMs}`;
    case "date":
      return `${col} BETWEEN '${bounds.fromDate}' AND '${bounds.toDate}'`;
    case "iso":
    case "utc":
      return `${col} BETWEEN '${bounds.fromIso || "1970-01-01T00:00:00.000Z"}' AND '${bounds.toIso || new Date().toISOString()}'`;
    case "datetime":
    default:
      return `${col} BETWEEN '${bounds.fromSql}' AND '${bounds.toSql}'`;
  }
}

/**
 * Substitutes {{param}}, $param, and Grafana-style time macros
 * ($__timeFilter(col[, fmt]), $__unixEpochFilter(col), $__unixEpochMillisFilter(col),
 * $__dateFilter(col), {{__from}}, {{__to}}, {{__from_epoch}}, {{__from_ms}}, {{__from_date}}, {{__from_iso}})
 * into widget SQL.
 * @param {string} sql
 * @param {Record<string, string>} parameters
 * @param {object} [timeRange]
 * @returns {string}
 */
export function interpolateDashboardSql(sql = "", parameters = {}, timeRange = null) {
  let result = String(sql || "");
  const bounds = resolveTimeRangeBounds(timeRange);

  // Expand $__timeFilter(col[, fmt]) and {{__timeFilter(col[, fmt])}}
  result = result.replace(
    /(?:\{\{\s*__timeFilter\(\s*([^)]+?)\s*\)\s*\}\}|\$__timeFilter\(\s*([^)]+?)\s*\))/g,
    (_, g1, g2) => {
      const raw = (g1 || g2 || "").trim();
      const [col, fmt] = raw.split(",").map((s) => s.trim());
      return formatTimeFilterExpr(col, fmt, bounds);
    }
  );

  // Expand $__unixEpochFilter(col) -> epoch seconds
  result = result.replace(
    /(?:\{\{\s*__unixEpochFilter\(\s*([^)]+?)\s*\)\s*\}\}|\$__unixEpochFilter\(\s*([^)]+?)\s*\))/g,
    (_, g1, g2) => formatTimeFilterExpr((g1 || g2 || "").trim(), "epoch_s", bounds)
  );

  // Expand $__unixEpochMillisFilter(col) -> epoch milliseconds
  result = result.replace(
    /(?:\{\{\s*__unixEpochMillisFilter\(\s*([^)]+?)\s*\)\s*\}\}|\$__unixEpochMillisFilter\(\s*([^)]+?)\s*\))/g,
    (_, g1, g2) => formatTimeFilterExpr((g1 || g2 || "").trim(), "epoch_ms", bounds)
  );

  // Expand $__dateFilter(col) -> YYYY-MM-DD
  result = result.replace(
    /(?:\{\{\s*__dateFilter\(\s*([^)]+?)\s*\)\s*\}\}|\$__dateFilter\(\s*([^)]+?)\s*\))/g,
    (_, g1, g2) => formatTimeFilterExpr((g1 || g2 || "").trim(), "date", bounds)
  );

  // Built-in __from / __to variables across formats
  const builtInParams = {
    __from: bounds.fromSql,
    __to: bounds.toSql,
    __from_date: bounds.fromDate,
    __to_date: bounds.toDate,
    __from_epoch: String(bounds.fromEpochSec),
    __to_epoch: String(bounds.toEpochSec),
    __from_ms: String(bounds.fromEpochMs),
    __to_ms: String(bounds.toEpochMs),
    __from_iso: bounds.fromIso || "1970-01-01T00:00:00.000Z",
    __to_iso: bounds.toIso || new Date().toISOString(),
  };

  const mergedParams = { ...builtInParams, ...(parameters && typeof parameters === "object" ? parameters : {}) };
  Object.entries(mergedParams).forEach(([key, val]) => {
    const safeKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const varRe = `(?:\\{\\{\\s*${safeKey}\\s*\\}\\}|\\$\\{${safeKey}\\}|\\$${safeKey}\\b)`;

    if (Array.isArray(val)) {
      const items = val.map((v) => String(v ?? "").trim()).filter(Boolean);
      if (items.length === 0) {
        result = result.replace(new RegExp(varRe, "g"), "ALL");
        return;
      }
      if (items.length === 1) {
        result = result.replace(new RegExp(varRe, "g"), items[0]);
        return;
      }
      const sqlList = items.map((v) => `'${v.replace(/'/g, "''")}'`).join(", ");
      // Rewrite `IN ('{{key}}')` or `IN ({{key}})` -> `IN ('a', 'b')`
      result = result.replace(
        new RegExp(`\\bIN\\s*\\(\\s*['"]?${varRe}['"]?\\s*\\)`, "gi"),
        `IN (${sqlList})`
      );
      // Rewrite `col = '{{key}}'` (not `'{{key}}' = 'ALL'`) -> `col IN ('a', 'b')`
      result = result.replace(
        new RegExp(`([a-zA-Z0-9_."\`]+)\\s*=\\s*['"]${varRe}['"]`, "g"),
        (m, lhs) => `${lhs} IN (${sqlList})`
      );
      // Rewrite remaining `'{{key}}'` or `{{key}}`
      result = result.replace(new RegExp(`['"]${varRe}['"]`, "g"), `'__MULTI__'`);
      result = result.replace(new RegExp(varRe, "g"), sqlList);
      return;
    }

    const strVal = val === undefined || val === null ? "" : String(val);
    const encodedVal = safeUrlEncode(strVal);
    const decodedVal = safeUrlDecode(strVal);
    // Support explicit inline URL encoding/decoding modifiers
    result = result.replace(
      new RegExp(`\\{\\{\\s*(?:${safeKey}\\s*\\|\\s*urlencode|urlencode\\s*:\\s*${safeKey})\\s*\\}\\}`, "gi"),
      () => encodedVal
    );
    result = result.replace(
      new RegExp(`\\{\\{\\s*(?:${safeKey}\\s*\\|\\s*urldecode|urldecode\\s*:\\s*${safeKey})\\s*\\}\\}`, "gi"),
      () => decodedVal
    );
    // Use callback replacers so literal '$' sequences ($&, $1, etc.) in URLs/params are never interpreted
    result = result.replace(new RegExp(`\\{\\{\\s*${safeKey}\\s*\\}\\}`, "g"), () => strVal);
    result = result.replace(new RegExp(`\\$\\{${safeKey}\\}`, "g"), () => strVal);
    result = result.replace(new RegExp(`\\$${safeKey}\\b`, "g"), () => strVal);
  });

  return result;
}

/**
 * Strips a removed template variable ({{key}}, ${key}, $key) from a widget's SQL
 * so deleting a variable from the top bar leaves valid executable SQL.
 * @param {string} sql
 * @param {string} key
 * @returns {string}
 */
export function removeParameterFromSql(sql = "", key = "") {
  const raw = String(sql || "");
  if (!raw || !key) return raw;
  const safeKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const varRe = `(?:\\{\\{\\s*${safeKey}\\s*\\}\\}|\\$\\{${safeKey}\\}|\\$${safeKey}\\b)`;
  const quotedVarRe = `['"]?${varRe}['"]?`;

  let out = raw;
  // 1. Remove LIMIT {{key}}
  out = out.replace(new RegExp(`\\s+LIMIT\\s+${quotedVarRe}`, "gi"), "");

  // 2. Replace <col> [NOT] IN ({{key}}) with 1=1
  out = out.replace(
    new RegExp(`[a-zA-Z0-9_.]+\\s+(?:NOT\\s+)?IN\\s*\\(\\s*${quotedVarRe}\\s*\\)`, "gi"),
    "1=1"
  );

  // 3. Replace <col> <op> '{{key}}' (or unquoted {{key}}) with 1=1
  out = out.replace(
    new RegExp(`[a-zA-Z0-9_.]+\\s+(?:NOT\\s+LIKE|ILIKE|LIKE|=|!=|<>|>=|<=|>|<)\\s*${quotedVarRe}`, "gi"),
    "1=1"
  );

  // 4. Simplify redundant 1=1 expressions (parenthesized OR/AND groups and chained ANDs)
  let prev;
  do {
    prev = out;
    out = out.replace(/\(\s*1=1(?:\s+(?:OR|AND)\s+1=1)*\s*\)/gi, "1=1");
    out = out.replace(/\s+AND\s+1=1\b/gi, "");
    out = out.replace(/\b1=1\s+AND\s+/gi, "");
  } while (out !== prev);

  // 5. Fallback: strip any remaining raw placeholder occurrences
  out = out.replace(new RegExp(varRe, "g"), "");
  return out;
}

const DEFAULT_WIDGET_ROW_LIMIT = 500;
const MAX_WIDGET_ROW_LIMIT = 10000;

export function resolveWidgetRowLimit(parameters = {}) {
  const parsed = Number(parameters?.limit);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_WIDGET_ROW_LIMIT;
  }
  return Math.min(Math.max(DEFAULT_WIDGET_ROW_LIMIT, Math.floor(parsed)), MAX_WIDGET_ROW_LIMIT);
}

/**
 * Executes a dashboard widget's SQL query against Spark (Livy) or Apache Doris
 * and returns a normalized { fields, rows, rowCount, executionTimeMs, engine, updatedAt }.
 */
export async function runDashboardWidgetQuery({
  widget,
  parameters = {},
  timeRange = null,
  dashboardCompute = null,
  hosts = [],
  activeHost,
  sessionId,
  sessionState,
  signal,
}) {
  const rawSql = String(widget?.sql || "").trim();
  if (!rawSql) {
    throw new Error("Widget has no SQL query configured.");
  }

  const sql = interpolateDashboardSql(rawSql, parameters, timeRange);
  const requestedEngine = widget?.compute?.engine;
  const dashEngine = dashboardCompute?.engine;
  const dashOverride = Boolean(dashboardCompute?.overrideWidgets && dashEngine && dashEngine !== "auto");
  let targetEngine = dashOverride
    ? dashEngine
    : requestedEngine && requestedEngine !== "auto"
    ? requestedEngine
    : dashEngine && dashEngine !== "auto"
    ? dashEngine
    : null;

  if (!targetEngine) {
    const detected = detectSqlDialectIntent(sql, "");
    if (detected?.engine) {
      targetEngine = detected.engine;
    } else {
      targetEngine =
        activeHost?.type === DATA_SOURCE_TYPES.DUCKDB || activeHost?.engine === "duckdb"
          ? DATA_SOURCE_TYPES.DUCKDB
          : activeHost?.type === DATA_SOURCE_TYPES.DORIS || activeHost?.engine === "doris"
          ? DATA_SOURCE_TYPES.DORIS
          : DATA_SOURCE_TYPES.SPARK;
    }
  }

  const preferredHostId = dashOverride
    ? dashboardCompute?.hostId || widget?.compute?.hostId
    : requestedEngine && requestedEngine !== "auto"
    ? widget?.compute?.hostId || dashboardCompute?.hostId
    : dashboardCompute?.hostId || widget?.compute?.hostId;
  const targetHost =
    resolveHostForEngine(targetEngine, hosts, preferredHostId) || activeHost;

  const start = performance.now();
  const rowLimit = resolveWidgetRowLimit(parameters);

  if (targetEngine === DATA_SOURCE_TYPES.DUCKDB) {
    const res = await duckdbApi.executeDuckDBQuery({
      storageMode: targetHost?.storageMode || "memory",
      dbName: targetHost?.dbName || "livy_local.duckdb",
      database:
        (widget?.compute?.database || "").trim() ||
        (dashboardCompute?.database || "").trim() ||
        "dashboard",
      sql,
      signal,
    });
    const payload = res?.data?.["application/json"] || {};
    const fields = Array.isArray(payload.schema?.fields) ? payload.schema.fields : [];
    const rawRows = Array.isArray(payload.data) ? payload.data : [];
    return {
      fields,
      rows: rawRows.slice(0, rowLimit),
      rowCount: rawRows.length,
      executionTimeMs: Math.round(res?.elapsed || performance.now() - start),
      engine: DATA_SOURCE_TYPES.DUCKDB,
      hostId: targetHost?.id || null,
      hostName: targetHost?.name || "DuckDB",
      updatedAt: new Date().toISOString(),
    };
  }

  if (targetEngine === DATA_SOURCE_TYPES.DORIS) {
    if (!targetHost) {
      throw new Error("No Apache Doris host configured.");
    }
    const execDoris = () =>
      dorisApi.executeDorisQuery({
        url: targetHost.url,
        cluster: targetHost.cluster || "default_cluster",
        database:
          (dashOverride ? (dashboardCompute?.database || "").trim() : "") ||
          (widget?.compute?.database || "").trim() ||
          (dashboardCompute?.database || "").trim() ||
          targetHost.database ||
          "",
        username: targetHost.username || "root",
        password: targetHost.password || "",
        sql,
        signal,
      });

    let res;
    try {
      res = await execDoris();
    } catch (err) {
      // Doris FE HTTP SQL submitter has a small fixed thread pool (pool size = 2);
      // retry once after a short backoff if a concurrent request was rejected.
      if (/rejected from SQL submitter/i.test(err?.message || "") && !signal?.aborted) {
        await new Promise((r) => setTimeout(r, 250));
        res = await execDoris();
      } else {
        throw err;
      }
    }
    const payload = res?.data?.["application/json"] || {};
    const fields = Array.isArray(payload.schema?.fields) ? payload.schema.fields : [];
    const rawRows = Array.isArray(payload.data) ? payload.data : [];
    const rows = rawRows.slice(0, rowLimit).map((row) => {
      if (Array.isArray(row)) {
        const obj = {};
        fields.forEach((f, idx) => {
          obj[f.name] = row[idx];
        });
        return obj;
      }
      return row && typeof row === "object" ? row : { value: row };
    });

    return {
      fields,
      rows,
      rowCount: rawRows.length,
      executionTimeMs: Math.round(res?.elapsed || performance.now() - start),
      engine: DATA_SOURCE_TYPES.DORIS,
      hostId: targetHost?.id || null,
      hostName: targetHost?.name || targetHost?.url || "Doris",
      updatedAt: new Date().toISOString(),
    };
  }

  // Spark (Livy) execution
  if (
    targetHost &&
    activeHost &&
    targetHost.id &&
    activeHost.id &&
    targetHost.id !== activeHost.id
  ) {
    throw new Error(
      `Dashboard targets Spark host "${targetHost.name || targetHost.url}", but active Livy session is on "${activeHost.name || activeHost.url}". Switch active Spark host first.`
    );
  }
  if (sessionId === null || sessionId === undefined || sessionState !== SESSION_STATES.IDLE) {
    throw new Error(
      `Spark Livy session is not ready (current state: ${sessionState || "not_started"}).`
    );
  }

  const rows = await livyApi.runSql(sessionId, sql);
  const firstRow = rows[0];
  const fields = firstRow
    ? Object.keys(firstRow).map((name) => ({
        name,
        type: typeof firstRow[name] === "number" ? "double" : "string",
      }))
    : [];

  return {
    fields,
    rows: rows.slice(0, rowLimit),
    rowCount: rows.length,
    executionTimeMs: Math.round(performance.now() - start),
    engine: DATA_SOURCE_TYPES.SPARK,
    hostId: targetHost?.id || activeHost?.id || null,
    hostName: targetHost?.name || activeHost?.name || "Spark",
    updatedAt: new Date().toISOString(),
  };
}
