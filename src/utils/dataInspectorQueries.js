/**
 * Engine-aware SQL query builders and helpers for the Universal Data Inspector widget.
 * Supports:
 * - DuckDB (In-Browser WASM): remote Parquet/CSV/JSON URLs (single or multi-URL) & local tables/views
 * - Apache Doris: catalog/database tables (DESCRIBE, sample, bounded profile, DDL, partitions)
 * - Apache Spark (Livy): Hive/Iceberg/Delta/Parquet tables (DESCRIBE, sample, bounded profile, metadata)
 */

function escapeSqlString(str = "") {
  return String(str).replace(/'/g, "''");
}

const RESERVED_KEYWORDS = new Set([
  "default", "order", "group", "select", "from", "where", "table", "view",
  "index", "user", "date", "time", "timestamp", "limit", "offset", "all",
  "check", "primary", "key", "values", "union", "join", "left", "right",
  "inner", "outer", "full", "cross", "on", "as", "case", "when", "then",
  "else", "end", "null", "true", "false", "in", "is", "not", "and", "or",
  "by", "desc", "asc", "create", "drop", "alter", "having", "distinct",
]);

function quoteSegment(part = "", engine = "duckdb") {
  const isPlain = /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(part);
  const isReserved = RESERVED_KEYWORDS.has(part.toLowerCase());
  if (isPlain && !isReserved) return part;
  if (engine === "duckdb") {
    return `"${part.replace(/"/g, '""')}"`;
  }
  return `\`${part.replace(/`/g, "``")}\``;
}

function quoteIdent(ident = "", engine = "duckdb") {
  const clean = String(ident || "").trim();
  if (!clean) return "";
  return clean
    .split(".")
    .map((part) => quoteSegment(part, engine))
    .join(".");
}

export function isRemoteUrl(str = "") {
  return /^https?:\/\//i.test(String(str || "").trim());
}

export function detectFormatFromSources(sources = [], configuredFormat = "auto") {
  const fmt = String(configuredFormat || "auto").toLowerCase();
  if (["parquet", "csv", "json", "table"].includes(fmt)) return fmt;
  if (!Array.isArray(sources) || sources.length === 0) return "table";
  const first = String(sources[0] || "").trim();
  if (!isRemoteUrl(first)) return "table";
  const cleanUrl = first.split("?")[0].split("#")[0].toLowerCase();
  if (cleanUrl.endsWith(".parquet") || cleanUrl.endsWith(".parq")) return "parquet";
  if (cleanUrl.endsWith(".csv") || cleanUrl.endsWith(".tsv")) return "csv";
  if (cleanUrl.endsWith(".json") || cleanUrl.endsWith(".ndjson") || cleanUrl.endsWith(".jsonl")) {
    return "json";
  }
  return "parquet";
}

/**
 * Parses a raw URL list or table identifier string into normalized sources + detected format.
 */
export function parseInspectorSources(rawInput = "", configuredFormat = "auto") {
  const sources = String(rawInput || "")
    .split(/[\r\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const format = detectFormatFromSources(sources, configuredFormat);
  const hasUrls = sources.some((s) => isRemoteUrl(s));
  return {
    sources,
    format,
    hasUrls,
    isMultiUrl: hasUrls && sources.length > 1,
    primaryTarget: sources[0] || "",
  };
}

/**
 * Builds the DuckDB FROM expression for remote URLs or local tables/views.
 */
export function buildDuckDBSourceExpr({ sources = [], format = "auto", unionByName = false } = {}) {
  const detected = detectFormatFromSources(sources, format);
  if (!sources.length) return "";
  if (detected === "table" || !isRemoteUrl(sources[0])) {
    return quoteIdent(sources[0], "duckdb");
  }
  const urlList =
    sources.length === 1
      ? `'${escapeSqlString(sources[0])}'`
      : `[${sources.map((u) => `'${escapeSqlString(u)}'`).join(", ")}]`;
  const reader =
    detected === "csv"
      ? "read_csv_auto"
      : detected === "json"
      ? "read_json_auto"
      : "read_parquet";
  if (unionByName && sources.length > 1 && (reader === "read_parquet" || reader === "read_csv_auto")) {
    return `${reader}(${urlList}, union_by_name=true)`;
  }
  return `${reader}(${urlList})`;
}

export function buildSourceExpr({ engine = "duckdb", sources = [], format = "auto", unionByName = false }) {
  if (engine === "duckdb") {
    return buildDuckDBSourceExpr({ sources, format, unionByName });
  }
  return quoteIdent(sources[0] || "", engine);
}

/**
 * Returns the Schema inspection SQL (plus optional httpfs preamble for DuckDB URLs).
 */
export function buildSchemaQuery({ engine = "duckdb", sources = [], format = "auto", unionByName = false }) {
  const srcExpr = buildSourceExpr({ engine, sources, format, unionByName });
  if (!srcExpr) return "";
  if (engine === "duckdb") {
    const hasUrls = sources.some((s) => isRemoteUrl(s));
    const prefix = hasUrls ? "INSTALL httpfs; LOAD httpfs;\n" : "";
    return `${prefix}DESCRIBE SELECT * FROM ${srcExpr};`;
  }
  return `DESCRIBE ${srcExpr}`;
}

/**
 * Returns a bounded sample preview SQL query.
 */
export function buildSampleQuery({
  engine = "duckdb",
  sources = [],
  format = "auto",
  unionByName = false,
  limit = 50,
}) {
  const safeLimit = Math.min(500, Math.max(1, Number(limit) || 50));
  const srcExpr = buildSourceExpr({ engine, sources, format, unionByName });
  if (!srcExpr) return "";
  if (engine === "duckdb") {
    const hasUrls = sources.some((s) => isRemoteUrl(s));
    const prefix = hasUrls ? "INSTALL httpfs; LOAD httpfs;\n" : "";
    return `${prefix}SELECT * FROM ${srcExpr} LIMIT ${safeLimit};`;
  }
  return `SELECT * FROM ${srcExpr} LIMIT ${safeLimit}`;
}

/**
 * Returns a dialect-safe column profiling SQL query.
 * Bounded to `sampleLimit` rows by default to prevent accidental full scans.
 */
export function buildProfileQuery({
  engine = "duckdb",
  sources = [],
  format = "auto",
  unionByName = false,
  columns = [],
  sampleLimit = 10000,
  fullScan = false,
  maxCols = 25,
}) {
  const srcExpr = buildSourceExpr({ engine, sources, format, unionByName });
  if (!srcExpr) return "";
  const limitClause = fullScan ? "" : ` LIMIT ${Math.max(100, Number(sampleLimit) || 10000)}`;

  if (engine === "duckdb") {
    const hasUrls = sources.some((s) => isRemoteUrl(s));
    const prefix = hasUrls ? "INSTALL httpfs; LOAD httpfs;\n" : "";
    return `${prefix}SUMMARIZE SELECT * FROM ${srcExpr}${limitClause};`;
  }

  // For Doris & Spark, build a single-pass UNION ALL profile over a bounded subquery
  const targetCols = (columns || [])
    .map((c) => (typeof c === "string" ? c : c?.name))
    .filter(Boolean)
    .slice(0, maxCols);
  if (targetCols.length === 0) return "";

  const distinctFn = engine === "spark" ? "approx_count_distinct" : "COUNT(DISTINCT ";
  const queries = targetCols.map((col) => {
    const qCol = quoteIdent(col, engine);
    const safeLabel = escapeSqlString(col);
    const distinctExpr =
      engine === "spark"
        ? `${distinctFn}(${qCol})`
        : `${distinctFn}${qCol})`;
    return (
      `SELECT '${safeLabel}' AS column_name, ` +
      `COUNT(*) AS total_rows, ` +
      `SUM(CASE WHEN ${qCol} IS NULL THEN 1 ELSE 0 END) AS null_count, ` +
      `${distinctExpr} AS approx_unique, ` +
      `CAST(MIN(${qCol}) AS ${engine === "spark" ? "STRING" : "CHAR"}) AS min_val, ` +
      `CAST(MAX(${qCol}) AS ${engine === "spark" ? "STRING" : "CHAR"}) AS max_val ` +
      `FROM (SELECT ${qCol} FROM ${srcExpr}${limitClause}) _s`
    );
  });

  return queries.join("\nUNION ALL\n");
}

/**
 * Returns engine-specific metadata queries (Parquet metadata, Doris DDL/partitions, Spark FORMATTED).
 */
export function buildMetadataQueries({ engine = "duckdb", sources = [], format = "auto" }) {
  const detected = detectFormatFromSources(sources, format);
  if (!sources.length) return [];

  if (engine === "duckdb") {
    const hasUrls = sources.some((s) => isRemoteUrl(s));
    if (detected === "parquet" && hasUrls) {
      const prefix = "INSTALL httpfs; LOAD httpfs;\n";
      const urlList =
        sources.length === 1
          ? `'${escapeSqlString(sources[0])}'`
          : `[${sources.map((u) => `'${escapeSqlString(u)}'`).join(", ")}]`;
      return [
        {
          id: "file_meta",
          label: "Parquet File Metadata",
          sql: `${prefix}SELECT * FROM parquet_file_metadata(${urlList});`,
        },
        {
          id: "row_groups",
          label: "Row Group & Codec Stats",
          sql: `${prefix}SELECT file_name, row_group_id, row_group_num_rows, total_compressed_size, total_uncompressed_size, compression FROM parquet_metadata(${urlList}) LIMIT 50;`,
        },
      ];
    }
    const srcExpr = quoteIdent(sources[0], "duckdb");
    return [
      {
        id: "count",
        label: "Row Count",
        sql: `SELECT COUNT(*) AS row_count FROM ${srcExpr};`,
      },
    ];
  }

  const tbl = quoteIdent(sources[0], engine);
  if (engine === "doris") {
    return [
      {
        id: "ddl",
        label: "Table DDL & Storage Model",
        sql: `SHOW CREATE TABLE ${tbl}`,
      },
      {
        id: "partitions",
        label: "Partitions",
        sql: `SHOW PARTITIONS FROM ${tbl}`,
      },
    ];
  }

  // Apache Spark
  return [
    {
      id: "formatted",
      label: "Table Properties & Location",
      sql: `DESCRIBE FORMATTED ${tbl}`,
    },
    {
      id: "partitions",
      label: "Partitions",
      sql: `SHOW PARTITIONS ${tbl}`,
    },
  ];
}

/**
 * Lightweight browser pre-flight probe for remote URLs (HEAD with Range: bytes=0-0 fallback).
 * Never throws; returns structured diagnostics for HTTP status, size, Range support, and CORS.
 */
export async function probeRemoteUrl(url, { timeoutMs = 6000 } = {}) {
  const cleanUrl = String(url || "").trim();
  if (!isRemoteUrl(cleanUrl)) return null;

  const tryFetch = async (method, headers = {}) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(cleanUrl, {
        method,
        headers,
        signal: controller.signal,
      });
      return { res, error: null };
    } catch (err) {
      return { res: null, error: err };
    } finally {
      clearTimeout(timer);
    }
  };

  let { res, error } = await tryFetch("HEAD");
  if (res && (res.status === 405 || res.status === 501)) {
    ({ res, error } = await tryFetch("GET", { Range: "bytes=0-0" }));
  }

  if (!res) {
    const msg = String(error?.message || "Network request failed");
    const isAbort = error?.name === "AbortError";
    return {
      ok: false,
      status: 0,
      statusText: isAbort ? "Timeout" : "Network / CORS Error",
      contentLength: null,
      acceptRanges: false,
      contentType: "",
      corsLikelyBlocked: !isAbort,
      redirected: false,
      finalUrl: cleanUrl,
      error: msg,
    };
  }

  const contentRange = res.headers.get("content-range") || "";
  const totalMatch = contentRange.match(/\/(\d+)$/);
  const clHeader = res.headers.get("content-length");
  const contentLength = totalMatch
    ? Number(totalMatch[1])
    : clHeader
    ? Number(clHeader)
    : null;
  const acceptRangesHeader = (res.headers.get("accept-ranges") || "").toLowerCase();
  const acceptRanges = acceptRangesHeader.includes("bytes") || res.status === 206;

  return {
    ok: res.ok || res.status === 206,
    status: res.status,
    statusText: res.statusText || "",
    contentLength: Number.isFinite(contentLength) && contentLength > 0 ? contentLength : null,
    acceptRanges,
    contentType: res.headers.get("content-type") || "",
    corsLikelyBlocked: false,
    redirected: Boolean(res.redirected),
    finalUrl: res.url || cleanUrl,
    error: res.ok || res.status === 206 ? null : `HTTP ${res.status} ${res.statusText || ""}`.trim(),
  };
}

/**
 * Classifies raw query errors (optionally enriched with a pre-flight probe) into actionable hints.
 */
export function classifyInspectorError(err, engine = "duckdb", probe = null) {
  const msg = String(err?.message || err || "Inspection failed");
  const lower = msg.toLowerCase();

  if (probe?.corsLikelyBlocked) {
    return {
      message: msg,
      kind: "cors",
      hint: "Browser CORS blocked direct access to this host. Download the file and upload via a File Upload widget, or inspect server-side with Spark / Doris.",
    };
  }
  if (probe && probe.status === 404) {
    return {
      message: msg,
      kind: "not_found",
      hint: "Server confirmed HTTP 404 Not Found. Double-check the URL path or try a verified sample Parquet URL.",
    };
  }
  if (probe && probe.status === 403) {
    return {
      message: msg,
      kind: "forbidden",
      hint: "Server returned HTTP 403 Forbidden. Presigned S3/GCS URLs expire quickly — refresh the URL or check permissions.",
    };
  }

  if (
    lower.includes("cors") ||
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("xmlhttprequest")
  ) {
    return {
      message: msg,
      kind: "cors",
      hint:
        engine === "duckdb"
          ? "Likely a browser CORS or network error. Ensure the remote host sends Access-Control-Allow-Origin headers (and Accept-Ranges: bytes for fast Parquet inspection), or download and upload the file via a File Upload widget."
          : "Network error reaching the compute cluster. Verify the host URL and connectivity.",
    };
  }
  if (lower.includes("403") || lower.includes("forbidden") || lower.includes("expired")) {
    return {
      message: msg,
      kind: "forbidden",
      hint: "Access denied (HTTP 403). If this is a presigned S3/GCS URL, it may have expired or lacks read permissions.",
    };
  }
  if (lower.includes("404") || lower.includes("not found") || lower.includes("does not exist")) {
    return {
      message: msg,
      kind: "not_found",
      hint: "Resource or table not found. Double-check the URL or schema-qualified table name (e.g. db.table).",
    };
  }
  if (lower.includes("no active") && lower.includes("session")) {
    return {
      message: msg,
      kind: "no_session",
      hint: "Start or attach an active Apache Spark Livy session first, then click Inspect again.",
    };
  }
  if (lower.includes("union_by_name") || lower.includes("mismatch") || lower.includes("different schema")) {
    return {
      message: msg,
      kind: "schema_mismatch",
      hint: "Multiple files appear to have differing schemas. Enable the 'union_by_name' toggle and retry.",
    };
  }
  return { message: msg, kind: "generic", hint: "" };
}

/**
 * Formats a concise verified context summary suitable for handing to Livy UI Copilot.
 */
export function buildInspectorCopilotContext({
  engine = "duckdb",
  targetLabel = "",
  sources = [],
  format = "table",
  schemaRows = [],
  sampleRows = [],
  profileRows = [],
  materializedName = "",
}) {
  const effectiveRef = materializedName || targetLabel || sources[0] || "";
  const colLines = (schemaRows || [])
    .slice(0, 80)
    .map((r) => {
      const name = r.column_name || r.col_name || r.Field || r.name || Object.values(r)[0];
      const type = r.column_type || r.data_type || r.Type || r.type || Object.values(r)[1] || "unknown";
      return `- \`${name}\` (${type})`;
    })
    .join("\n");

  const lines = [
    `### Inspected Data Source (${engine.toUpperCase()})`,
    `- Target: \`${effectiveRef}\``,
    `- Format: \`${format}\``,
    sources.length > 1 ? `- Source URLs (${sources.length}): ${sources.slice(0, 5).join(", ")}` : null,
    "",
    `#### Verified Columns (${schemaRows.length})`,
    colLines || "(No columns loaded)",
  ].filter((x) => x !== null);

  if (Array.isArray(profileRows) && profileRows.length > 0) {
    lines.push("", `#### Profile Preview (${profileRows.length} columns profiled)`);
  }
  if (Array.isArray(sampleRows) && sampleRows.length > 0) {
    lines.push(
      "",
      "#### Sample Rows (first 3)",
      "```json",
      JSON.stringify(sampleRows.slice(0, 3), null, 2),
      "```"
    );
  }
  return lines.join("\n");
}
