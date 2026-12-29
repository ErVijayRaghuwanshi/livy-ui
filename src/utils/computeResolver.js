import { DATA_SOURCE_TYPES } from "./constants.js";
import {
  extractTableReferences,
  resolveHostForEngine,
  resolveTableCompute,
} from "./tableCompute.js";

const DORIS_DIALECT_PATTERNS = [
  /\bDISTRIBUTED\s+BY\s+(?:HASH|RANDOM)\b/i,
  /\b(?:DUPLICATE|AGGREGATE|UNIQUE)\s+KEY\s*\(/i,
  /\bSHOW\s+(?:FRONTENDS|BACKENDS|PROC|ROUTINE\s+LOAD|LOAD\s+WARNINGS|ALTER\s+TABLE)\b/i,
  /\bCREATE\s+ROUTINE\s+LOAD\b/i,
  /\bADMIN\s+SHOW\b/i,
  /\b(?:BITMAP_UNION|HLL_UNION|PERCENTILE_APPROX|GROUP_CONCAT)\s*\(/i,
];

const SPARK_DIALECT_PATTERNS = [
  /\bUSING\s+(?:DELTA|PARQUET|ORC|ICEBERG|HUDI|HIVE)\b/i,
  /\b(?:CACHE|UNCACHE|REFRESH)\s+TABLE\b/i,
  /\bMSCK\s+REPAIR\s+TABLE\b/i,
  /\bLATERAL\s+VIEW\s+(?:OUTER\s+)?EXPLODE\b/i,
  /\bCREATE\s+(?:OR\s+REPLACE\s+)?TEMPORARY\s+VIEW\b/i,
  /\bSET\s+spark\.[a-zA-Z0-9_.]+\s*=/i,
  /\bSHOW\s+TABLES\s+IN\b/i,
];

const DUCKDB_DIALECT_PATTERNS = [
  /\b(?:READ_PARQUET|READ_CSV|READ_CSV_AUTO|READ_JSON|READ_JSON_AUTO)\s*\(/i,
  /\bSUMMARIZE\s+/i,
  /\b(?:PIVOT|UNPIVOT)\s+/i,
  /\bCOPY\s+.+\s+TO\s+['"][^'"]+['"]/i,
  /\bPRAGMA\s+/i,
  /\bFROM\s+['"][^'"]+\.(?:parquet|csv|tsv|json|ndjson|jsonl)['"]/i,
];

/**
 * Stable lookup key for an open SQL file/tab.
 * Prefers relativePath for local disk files so attachments survive reloads.
 */
export function getTabComputeKey(file) {
  if (!file) return "";
  if (file.isLocalDisk && file.relativePath) {
    return `disk:${String(file.relativePath).toLowerCase()}`;
  }
  return String(file.id || file.name || "");
}

/**
 * Detect compute engine intent from file extension and SQL dialect syntax.
 * Returns { engine, confidence, reason } or null.
 */
export function detectSqlDialectIntent(sql = "", fileName = "") {
  const lowerName = String(fileName || "").toLowerCase();
  if (lowerName.endsWith(".dorisql")) {
    return {
      engine: DATA_SOURCE_TYPES.DORIS,
      confidence: 0.95,
      reason: "File extension (.dorisql)",
    };
  }
  if (lowerName.endsWith(".sparksql") || lowerName.endsWith(".hql")) {
    return {
      engine: DATA_SOURCE_TYPES.SPARK,
      confidence: 0.95,
      reason: `File extension (${lowerName.endsWith(".hql") ? ".hql" : ".sparksql"})`,
    };
  }
  if (lowerName.endsWith(".duckdb.sql") || lowerName.endsWith(".ddb")) {
    return {
      engine: DATA_SOURCE_TYPES.DUCKDB,
      confidence: 0.95,
      reason: `File extension (${lowerName.endsWith(".ddb") ? ".ddb" : ".duckdb.sql"})`,
    };
  }

  const text = String(sql || "");
  if (!text.trim()) return null;

  let dorisHits = 0;
  let sparkHits = 0;
  let duckdbHits = 0;

  for (const re of DORIS_DIALECT_PATTERNS) {
    if (re.test(text)) dorisHits += 1;
  }
  for (const re of SPARK_DIALECT_PATTERNS) {
    if (re.test(text)) sparkHits += 1;
  }
  for (const re of DUCKDB_DIALECT_PATTERNS) {
    if (re.test(text)) duckdbHits += 1;
  }

  if (duckdbHits > 0 && dorisHits === 0 && sparkHits === 0) {
    return {
      engine: DATA_SOURCE_TYPES.DUCKDB,
      confidence: Math.min(0.95, 0.75 + duckdbHits * 0.1),
      reason: "DuckDB SQL syntax",
    };
  }
  if (dorisHits > 0 && sparkHits === 0 && duckdbHits === 0) {
    return {
      engine: DATA_SOURCE_TYPES.DORIS,
      confidence: Math.min(0.95, 0.7 + dorisHits * 0.1),
      reason: "Doris SQL syntax",
    };
  }
  if (sparkHits > 0 && dorisHits === 0 && duckdbHits === 0) {
    return {
      engine: DATA_SOURCE_TYPES.SPARK,
      confidence: Math.min(0.95, 0.7 + sparkHits * 0.1),
      reason: "Spark SQL syntax",
    };
  }

  return null;
}

const MAX_AFFINITY_SCORE = 12;

function bumpScore(bucket = {}, key, engine, delta) {
  if (!key) return bucket;
  const prev = bucket[key] || { spark: 0, doris: 0, duckdb: 0, updatedAt: 0 };
  const nextSpark = Math.max(0, Math.min(MAX_AFFINITY_SCORE, (prev.spark || 0) + (engine === DATA_SOURCE_TYPES.SPARK ? delta : 0)));
  const nextDoris = Math.max(0, Math.min(MAX_AFFINITY_SCORE, (prev.doris || 0) + (engine === DATA_SOURCE_TYPES.DORIS ? delta : 0)));
  const nextDuckdb = Math.max(0, Math.min(MAX_AFFINITY_SCORE, (prev.duckdb || 0) + (engine === DATA_SOURCE_TYPES.DUCKDB ? delta : 0)));
  return {
    ...bucket,
    [key]: {
      spark: nextSpark,
      doris: nextDoris,
      duckdb: nextDuckdb,
      updatedAt: Date.now(),
    },
  };
}

/**
 * Update intent memory when a query succeeds, fails, or is manually overridden.
 */
export function learnComputeIntent(memory = {}, event = {}) {
  const { fileKey, sql, engine, outcome, previousErrorEngine } = event;
  if (!engine) return memory;

  const next = {
    tabs: { ...(memory.tabs || {}) },
    tables: { ...(memory.tables || {}) },
    dbs: { ...(memory.dbs || {}) },
  };

  if (outcome === "ok") {
    const isCorrection = previousErrorEngine && previousErrorEngine !== engine;
    const weight = isCorrection ? 3 : 1;

    if (fileKey) {
      next.tabs = bumpScore(next.tabs, fileKey, engine, weight);
      if (isCorrection) {
        // Penalize the engine that just failed on this tab
        next.tabs = bumpScore(next.tabs, fileKey, previousErrorEngine, -2);
      }
    }

    const refs = extractTableReferences(sql || "");
    for (const ref of refs) {
      next.tables = bumpScore(next.tables, ref, engine, weight);
      if (isCorrection) {
        next.tables = bumpScore(next.tables, ref, previousErrorEngine, -2);
      }
      if (ref.includes(".")) {
        const db = ref.split(".")[0];
        next.dbs = bumpScore(next.dbs, db, engine, weight * 0.5);
      }
    }
  } else if (outcome === "manual_pin") {
    if (fileKey) {
      next.tabs = bumpScore(next.tabs, fileKey, engine, 3);
    }
  }

  return next;
}

function pickFromScore(entry) {
  if (!entry) return null;
  const scores = [
    { engine: DATA_SOURCE_TYPES.SPARK, val: entry.spark || 0 },
    { engine: DATA_SOURCE_TYPES.DORIS, val: entry.doris || 0 },
    { engine: DATA_SOURCE_TYPES.DUCKDB, val: entry.duckdb || 0 },
  ].sort((a, b) => b.val - a.val);

  const top = scores[0];
  const second = scores[1];
  const diff = top.val - second.val;
  const total = scores.reduce((acc, s) => acc + s.val, 0);
  if (total < 1.5 || diff < 1.5) return null;

  const confidence = Math.min(0.95, 0.55 + diff / (total + 2));
  return { engine: top.engine, confidence };
}

/**
 * Resolve learned intent from intentMemory for a tab and its referenced tables.
 */
export function inferLearnedIntent({ fileKey, sql, intentMemory = {}, defaultDorisDb = "" }) {
  const refs = extractTableReferences(sql || "");

  // 1. Check table-level learned affinity
  let sparkScore = 0;
  let dorisScore = 0;
  let duckdbScore = 0;
  const matchedTables = [];

  for (const ref of refs) {
    let entry = intentMemory.tables?.[ref];
    if (!entry && !ref.includes(".") && defaultDorisDb) {
      entry = intentMemory.tables?.[`${defaultDorisDb.toLowerCase()}.${ref}`];
    }
    if (entry) {
      sparkScore += entry.spark || 0;
      dorisScore += entry.doris || 0;
      duckdbScore += entry.duckdb || 0;
      matchedTables.push(ref);
    } else if (ref.includes(".")) {
      const db = ref.split(".")[0];
      const dbEntry = intentMemory.dbs?.[db];
      if (dbEntry) {
        sparkScore += (dbEntry.spark || 0) * 0.6;
        dorisScore += (dbEntry.doris || 0) * 0.6;
        duckdbScore += (dbEntry.duckdb || 0) * 0.6;
      }
    }
  }

  if (sparkScore > 0 || dorisScore > 0 || duckdbScore > 0) {
    const picked = pickFromScore({ spark: sparkScore, doris: dorisScore, duckdb: duckdbScore });
    if (picked) {
      return {
        ...picked,
        reason: matchedTables.length > 0 ? `Learned from ${matchedTables.join(", ")}` : "Learned from schema history",
      };
    }
  }

  // 2. Check tab-level learned affinity
  if (fileKey && intentMemory.tabs?.[fileKey]) {
    const picked = pickFromScore(intentMemory.tabs[fileKey]);
    if (picked) {
      return {
        ...picked,
        reason: "Learned from tab run history",
      };
    }
  }

  return null;
}

/**
 * Unified compute resolution:
 * 1. Explicit Tab Pin (manual)
 * 2. Table-Wise Attachment (tableComputeMap)
 * 3. Smart Intent (SQL dialect + learned affinity)
 * 4. Global Active Compute (activeHost)
 */
export function resolveTabEffectiveCompute({
  file,
  sql = "",
  tabComputeMap = {},
  tableComputeMap = {},
  intentMemory = {},
  hosts = [],
  activeHost = null,
  defaultDorisDb = "",
}) {
  const fileKey = getTabComputeKey(file);
  const globalEngine =
    activeHost && (activeHost.type === DATA_SOURCE_TYPES.DUCKDB || activeHost.engine === "duckdb")
      ? DATA_SOURCE_TYPES.DUCKDB
      : activeHost && (activeHost.type === DATA_SOURCE_TYPES.DORIS || activeHost.engine === "doris")
      ? DATA_SOURCE_TYPES.DORIS
      : DATA_SOURCE_TYPES.SPARK;

  // 1. Explicit Tab Pin
  const tabPin = fileKey ? tabComputeMap[fileKey] : null;
  if (tabPin && tabPin.engine) {
    const host = resolveHostForEngine(tabPin.engine, hosts, tabPin.hostId) || activeHost;
    return {
      engine: tabPin.engine,
      host,
      source: "manual",
      confidence: 1,
      reason: "Pinned to tab",
      conflict: false,
      tableKeys: [],
    };
  }

  // 2. Table-Wise Attachment
  const effectiveSql = sql || file?.content || "";
  const tableRoute = resolveTableCompute(effectiveSql, tableComputeMap, hosts, defaultDorisDb);
  if (tableRoute && !tableRoute.conflict && tableRoute.engine) {
    return {
      engine: tableRoute.engine,
      host: tableRoute.host || activeHost,
      source: "table",
      confidence: 1,
      reason: `Attached to ${tableRoute.tableKeys.join(", ")}`,
      conflict: false,
      tableKeys: tableRoute.tableKeys,
    };
  }

  // 3a. SQL Dialect / Extension Intent
  const dialectIntent = detectSqlDialectIntent(effectiveSql, file?.name || "");
  if (dialectIntent && dialectIntent.confidence >= 0.7) {
    const host = resolveHostForEngine(dialectIntent.engine, hosts) || activeHost;
    return {
      engine: dialectIntent.engine,
      host,
      source: "dialect",
      confidence: dialectIntent.confidence,
      reason: dialectIntent.reason,
      conflict: Boolean(tableRoute?.conflict),
      tableKeys: tableRoute?.tableKeys || [],
    };
  }

  // 3b. Learned Behavioral Intent
  const learnedIntent = inferLearnedIntent({
    fileKey,
    sql: effectiveSql,
    intentMemory,
    defaultDorisDb,
  });
  if (learnedIntent && learnedIntent.confidence >= 0.65) {
    const host = resolveHostForEngine(learnedIntent.engine, hosts) || activeHost;
    return {
      engine: learnedIntent.engine,
      host,
      source: "learned",
      confidence: learnedIntent.confidence,
      reason: learnedIntent.reason,
      conflict: Boolean(tableRoute?.conflict),
      tableKeys: tableRoute?.tableKeys || [],
    };
  }

  // 4. Global Active Compute
  return {
    engine: globalEngine,
    host: activeHost,
    source: "global",
    confidence: 1,
    reason: "Global active compute",
    conflict: Boolean(tableRoute?.conflict),
    tableKeys: tableRoute?.tableKeys || [],
  };
}
