const loadedParsers = {};
const inFlightParserLoads = {};

function normalizeDialectKey(dialect = "spark") {
  const d = String(dialect || "spark").toLowerCase();
  if (d === "spark") return "spark";
  if (d === "hive") return "hive";
  if (d === "doris" || d === "mysql") return "mysql";
  if (d === "duckdb" || d === "postgresql" || d === "postgres") return "postgres";
  return "generic";
}

export function preloadSqlParser(dialect = "spark") {
  const key = normalizeDialectKey(dialect);
  if (loadedParsers[key]) return Promise.resolve(loadedParsers[key]);
  if (inFlightParserLoads[key]) return inFlightParserLoads[key];

  const load = (async () => {
    try {
      if (key === "spark") {
        const { SparkSQL } = await import("dt-sql-parser/dist/parser/spark/index.js");
        loadedParsers.spark = new SparkSQL();
      } else if (key === "hive") {
        const { HiveSQL } = await import("dt-sql-parser/dist/parser/hive/index.js");
        loadedParsers.hive = new HiveSQL();
      } else if (key === "mysql") {
        const { MySQL } = await import("dt-sql-parser/dist/parser/mysql/index.js");
        loadedParsers.mysql = new MySQL();
      } else if (key === "postgres") {
        const { PostgreSQL } = await import("dt-sql-parser/dist/parser/postgresql/index.js");
        loadedParsers.postgres = new PostgreSQL();
      } else {
        const { GenericSQL } = await import("dt-sql-parser/dist/parser/generic/index.js");
        loadedParsers.generic = new GenericSQL();
      }
      return loadedParsers[key];
    } finally {
      delete inFlightParserLoads[key];
    }
  })();

  inFlightParserLoads[key] = load;
  return load;
}

function getParser(dialect = "spark") {
  const key = normalizeDialectKey(dialect);
  if (loadedParsers[key]) return loadedParsers[key];
  // Lazy-load the dialect chunk on demand; return null on the first frame so UI stays instant
  preloadSqlParser(key).catch(() => {});
  return null;
}

// Multi-entry LRU validation cache so switching to Lineage or across tabs is instant
const VALIDATION_CACHE_MAX = 200;
const validationCache = new Map();

/**
 * Masks query template placeholders ($var, ${var}, {{var}}, :var, @var) outside strings/comments
 * with equal-length dummy identifiers so the parser does not produce false-positive syntax errors,
 * while preserving identical line and column offsets for any real errors.
 *
 * @param {string} sql
 * @returns {string}
 */
export function maskPlaceholdersForValidation(sql) {
  if (!sql) return "";
  // Fast-path guard: if no placeholder characters exist, skip expensive regex pass
  if (!/[\${}:@]/.test(sql)) {
    return sql;
  }

  const pattern = /('(?:''|[^'])*'|"(?:""|[^"])*"|`(?:``|[^`])*`|--[^\r\n]*|\/\*[\s\S]*?\*\/|::[a-zA-Z_][a-zA-Z0-9_]*)|(\{\{\s*__(?:timeFilter|unixEpochFilter|unixEpochMillisFilter|dateFilter)\([^)]*\)\s*\}\}|\$__(?:timeFilter|unixEpochFilter|unixEpochMillisFilter|dateFilter)\([^)]*\))|(\$\{[\w.-]+\}|\{\{[\s\S]*?\}\}|\$[a-zA-Z0-9_]+|:[a-zA-Z0-9_]+|@[a-zA-Z0-9_]+)/g;

  return sql.replace(pattern, (match, literal, timeMacro, placeholder) => {
    if (literal) return match;
    if (timeMacro) {
      const dummy = "1=1";
      return dummy + " ".repeat(Math.max(0, timeMacro.length - dummy.length));
    }
    if (!placeholder) return match;
    return "_" + "x".repeat(Math.max(0, placeholder.length - 1));
  });
}

/**
 * Masks DuckDB-specific SQL syntax (TRY_CAST, DOUBLE, STRING, HUGEINT, etc.)
 * into PostgreSQL-compatible equivalents of identical length so PostgreSQL grammar
 * does not report false-positive syntax errors on valid DuckDB queries.
 */
export function maskDuckDbSqlForValidation(sql) {
  if (!sql) return "";
  if (!/\b(?:TRY_CAST|DOUBLE|STRING|TINYINT|HUGEINT|UTINYINT|USMALLINT|UINTEGER|UBIGINT|BLOB|DATETIME)\b/i.test(sql)) {
    return sql;
  }
  let result = sql.replace(/\bTRY_CAST\s*\(/gi, (m) => "CAST" + " ".repeat(m.length - 5) + "(");
  result = result.replace(
    /(\bAS\s+|::\s*)(DOUBLE|STRING|TINYINT|HUGEINT|UTINYINT|USMALLINT|UINTEGER|UBIGINT|BLOB|DATETIME)\b/gi,
    (m, prefix, typeName) => {
      const upper = typeName.toUpperCase();
      const map = {
        DOUBLE: "FLOAT8",
        STRING: "TEXT",
        TINYINT: "INT2",
        HUGEINT: "INT8",
        UTINYINT: "INT2",
        USMALLINT: "INT4",
        UINTEGER: "INT8",
        UBIGINT: "NUMERIC",
        BLOB: "BYTEA",
        DATETIME: "TIMESTAMP",
      };
      const replacement = map[upper] || typeName;
      if (replacement.length <= typeName.length) {
        return prefix + replacement + " ".repeat(typeName.length - replacement.length);
      }
      return prefix + replacement;
    }
  );
  return result;
}

/**
 * Masks Doris-specific syntax extensions (SHOW PROC, SHOW RESOURCES, CREATE RESOURCE,
 * DATETIMEV2, LARGEINT, DUPLICATE KEY, etc.) into equal-length, valid MySQL tokens/statements
 * so that standard MySQL grammar does not produce false-positive syntax errors, while preserving
 * exact character counts, line numbers, and column offsets.
 *
 * @param {string} sql
 * @returns {string}
 */
export function maskDorisSqlForValidation(sql) {
  if (!sql) return "";
  // Fast-path guard: if no Doris-specific syntax tokens exist, skip heavy regex transforms
  if (!/(?:SHOW|RESOURCE|ROUTINE|PROPERTIES|DUPLICATE|AGGREGATE|DISTRIBUTED|DATETIME|LARGEINT|DATEV2|QUANTILE|AGG_STATE|BITMAP|HLL|JSONB|VARIANT|s3|hdfs|http_stream|MATERIALIZED|\*)/i.test(sql)) {
    return sql;
  }

  // 1. Mask Doris-specific SHOW statements (SHOW RESOURCES, SHOW BACKENDS, SHOW PROC, etc.)
  const dorisShowRegex = /\bSHOW\s+(?:RESOURCES?|BACKENDS?|FRONTENDS?|PROC|WORKLOAD(?:\s+GROUPS?)?|BROKERS?|REPOSITOR(?:Y|IES)|CATALOGS?|LOAD|ROUTINE|STREAM|SYNC|EXPORT|RESTORE|SNAPSHOT|TRASH|TABLE\s+CREATION|PARTITIONS|DATA|ROLLUP|ALTER|CLUSTERS?|WHITE\s*LIST|ENGINES)\b[^;]*(?:;|$)/gi;
  let result = sql.replace(dorisShowRegex, (match) => {
    const dummy = match.trimEnd().endsWith(";") ? "SHOW TABLES;" : "SHOW TABLES";
    if (match.length <= dummy.length) return dummy.slice(0, match.length);
    return dummy + " ".repeat(match.length - dummy.length);
  });

  // 1b. Mask Doris Materialized View statements (CREATE / DROP / REFRESH / PAUSE / RESUME / CANCEL MATERIALIZED VIEW)
  // Administrative MV statements
  result = result.replace(/\b(?:REFRESH|PAUSE|RESUME|CANCEL)\s+MATERIALIZED\s+VIEW\b[^;]*(?:;|$)/gi, (match) => {
    const lines = match.split("\n");
    return lines.map((line, idx) => {
      if (idx === 0) {
        const dummy = "SELECT 1;";
        return dummy + " ".repeat(Math.max(0, line.length - dummy.length));
      }
      return " ".repeat(line.length);
    }).join("\n");
  });

  // DROP MATERIALIZED VIEW [IF EXISTS] [db.]mv_name [ON [db.]tbl];
  result = result.replace(/\bDROP\s+MATERIALIZED\s+VIEW\b([^;]*)(?:;|$)/gi, (match, rest) => {
    const prefix = "DROP             TABLE";
    const maskedRest = rest.replace(/\bON\s+[a-zA-Z0-9_.]+/i, (onMatch) => " ".repeat(onMatch.length));
    const ending = match.trimEnd().endsWith(";") ? ";" : "";
    const rawLen = match.length;
    let res = prefix + maskedRest + ending;
    if (res.length < rawLen) res += " ".repeat(rawLen - res.length);
    return res;
  });

  // CREATE MATERIALIZED VIEW [IF NOT EXISTS] [db.]mv_name [build/refresh/schedule/distributed/properties] AS SELECT ...
  result = result.replace(/\bCREATE\s+MATERIALIZED\s+VIEW\s+((?:(?:IF\s+NOT\s+EXISTS|OR\s+REPLACE)\s+)?(?:`[^`]+`|[a-zA-Z0-9_]+)(?:\.(?:`[^`]+`|[a-zA-Z0-9_]+))?)([\s\S]*?)\bAS\b/gi, (match, nameClause, midClauses) => {
    const dummyPrefix = "CREATE             TABLE ";
    const maskedMid = midClauses.replace(/[^\r\n]/g, " ");
    return dummyPrefix + nameClause + maskedMid + "AS";
  });

  // 2. Mask Doris administrative & custom DDL: (CREATE|DROP|ALTER) (RESOURCE|JOB|ROUTINE LOAD|WORKLOAD|STORAGE POLICY|STAGE|CATALOG) ...;
  const dorisResourceRegex = /\b(?:CREATE|DROP|ALTER)\s+(?:RESOURCE|JOB|ROUTINE\s+LOAD|WORKLOAD\s+(?:GROUP|POLICY)|STORAGE\s+POLICY|STAGE|REPOSITORY|CATALOG)\s+[^;]*(?:;|$)/gi;
  result = result.replace(dorisResourceRegex, (match) => {
    const lines = match.split("\n");
    return lines.map((line, idx) => {
      if (idx === 0) {
        const dummy = "SELECT 1;";
        return dummy + " ".repeat(Math.max(0, line.length - dummy.length));
      }
      return " ".repeat(line.length);
    }).join("\n");
  });

  // 3. Mask Doris specific table DDL options after column list: DUPLICATE KEY, DISTRIBUTED BY, PROPERTIES
  result = result.replace(/\)\s*(?:DUPLICATE\s+KEY|AGGREGATE\s+KEY|UNIQUE\s+KEY|DISTRIBUTED\s+BY|PARTITION\s+BY|PROPERTIES)[\s\S]*?;/gi, (match) => {
    const lines = match.split("\n");
    return lines.map((line, idx) => {
      if (idx === 0) return ");" + " ".repeat(Math.max(0, line.length - 2));
      return " ".repeat(line.length);
    }).join("\n");
  });

  // 4. Mask Doris Table-Valued Functions (TVFs) in FROM / JOIN clauses: FROM s3(...), FROM hdfs(...)
  result = result.replace(/\b(FROM|JOIN)\s+(s3|hdfs|local|http_stream|frontends|backends|catalogs|tables|partitions|workload_groups|active_queries|iceberg_meta|paimon_meta)\s*\([^)]*\)/gi, (match, clause) => {
    const dummy = `${clause} _doris_tvf_table`;
    if (match.length <= dummy.length) return dummy.slice(0, match.length);
    return dummy + " ".repeat(match.length - dummy.length);
  });

  // 5. Mask Doris data types to same-length MySQL data types
  result = result
    .replace(/\bLARGEINT\b/gi, "BIGINT  ")
    .replace(/\bDATETIMEV2\b/gi, "DATETIME  ")
    .replace(/\bDATEV2\b/gi, "DATE  ")
    .replace(/\bQUANTILE_STATE\b/gi, "VARCHAR(64)   ")
    .replace(/\bAGG_STATE\b/gi, "VARCHAR(9)")
    .replace(/\bBITMAP\b/gi, "BLOB  ")
    .replace(/\bHLL\b/gi, "INT")
    .replace(/\bJSONB\b/gi, "JSON ")
    .replace(/\bVARIANT\b/gi, "JSON   ");

  // 6. Mask Doris bare wildcards (* appearing after other projected columns/expressions)
  // Apache Doris natively supports `SELECT expr, * FROM tbl` or `SELECT expr, *, col2 FROM tbl`.
  // Standard MySQL grammar disallows bare * when preceded by an expression (requiring table.* or * first).
  // We mask the lone * with '_' (same 1-char length) so standard MySQL grammar accepts it without throwing false positives on FROM.
  const starPattern = /('(?:''|[^'])*'|"(?:""|[^"])*"|`(?:``|[^`])*`|--[^\r\n]*|\/\*[\s\S]*?\*\/)|(,\s*)(\*)(\s*(?=[,\b]|\bFROM\b))/gi;
  result = result.replace(starPattern, (match, literal, prefix, star, suffix) => {
    if (literal) return match;
    return prefix + "_" + suffix;
  });

  return result;
}

/**
 * Validates a SQL query string using dt-sql-parser.
 *
 * @param {string} sql - SQL string to validate
 * @param {string} [dialect="spark"] - SQL dialect ('spark', 'hive', 'mysql', 'generic')
 * @returns {{ isValid: boolean, errors: Array<{ message: string, startLine: number, startCol: number, endLine: number, endCol: number }> }}
 */
export function validateSql(sql, dialect = "spark") {
  if (!sql || !sql.trim()) {
    return { isValid: true, errors: [] };
  }

  // Fast cache hit
  const cacheKey = `${dialect}:${sql}`;
  if (validationCache.has(cacheKey)) {
    return validationCache.get(cacheKey);
  }

  try {
    const d = dialect.toLowerCase();
    const isDorisDialect = d === "mysql" || d === "doris";
    const isDuckDBDialect = d === "duckdb";
    const parser = getParser(dialect);
    if (!parser) {
      return { isValid: true, errors: [], loading: true };
    }

    // Apply placeholder masking + Doris / DuckDB extension masking
    let preparedSql = maskPlaceholdersForValidation(sql);
    if (isDorisDialect) {
      preparedSql = maskDorisSqlForValidation(preparedSql);
    } else if (isDuckDBDialect) {
      preparedSql = maskDuckDbSqlForValidation(preparedSql);
    }

    const rawErrors = parser.validate(preparedSql) || [];

    const lines = sql.split("\n");

    // Comprehensive Doris extensions regex for secondary filter protection
    const dorisKeywordsRegex = /\b(RESOURCES?|BACKENDS?|FRONTENDS?|PROC|WORKLOAD(?:\s+GROUPS?)?|ROUTINE|BROKERS?|REPOSITOR(?:Y|IES)|CATALOGS?|DUPLICATE|AGGREGATE|DISTRIBUTED|BUCKETS|PROPERTIES|INVERTED|LARGEINT|DATETIMEV2|DATEV2|QUANTILE_STATE|AGG_STATE|BITMAP|HLL|VARIANT|COMPACT|AI_\w+)\b/i;
    const duckdbKeywordsRegex = /\b(READ_PARQUET|READ_CSV|READ_CSV_AUTO|READ_JSON|READ_JSON_AUTO|SUMMARIZE|PIVOT|UNPIVOT|EXCLUDE|REPLACE|QUALIFY|PRAGMA|ATTACH|DETACH|COPY|INSTALL|LOAD|STRUCT_PACK|LIST_VALUE)\b/i;

    const errors = rawErrors
      .map((err) => {
        const startLine = Number(err.startLine) || 1;
        const startCol = Number(err.startColumn ?? err.startCol) || 1;
        const endLine = Number(err.endLine) || startLine;
        const endCol = Number(err.endColumn ?? err.endCol) || (startCol + 1);

        return {
          message: err.message || "SQL syntax error",
          startLine,
          startCol,
          endLine,
          endCol,
        };
      })
      .filter((err) => {
        if (!isDorisDialect && !isDuckDBDialect) return true;
        const lineContent = lines[err.startLine - 1] || "";
        if (isDuckDBDialect) {
          return !duckdbKeywordsRegex.test(lineContent) && !duckdbKeywordsRegex.test(err.message);
        }
        // Suppress false positives on lines or messages mentioning Doris extensions
        const isDorisLine = dorisKeywordsRegex.test(lineContent);
        const isDorisMsg = dorisKeywordsRegex.test(err.message);
        return !isDorisLine && !isDorisMsg;
      });

    const finalResult = {
      isValid: errors.length === 0,
      errors,
    };

    if (validationCache.size >= VALIDATION_CACHE_MAX) {
      const oldestKey = validationCache.keys().next().value;
      if (oldestKey !== undefined) validationCache.delete(oldestKey);
    }
    validationCache.set(cacheKey, finalResult);

    return finalResult;
  } catch (err) {
    console.warn("SQL static validation internal error:", err);
    return { isValid: true, errors: [] };
  }
}
