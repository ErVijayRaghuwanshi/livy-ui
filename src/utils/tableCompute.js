import { DATA_SOURCE_TYPES } from "./constants.js";
import { getItem } from "./localStorage.js";

const IGNORED_KEYWORDS = new Set([
  "select",
  "where",
  "set",
  "values",
  "lateral",
  "unnest",
  "table",
  "dual",
]);

/**
 * Normalize a database + table pair (or "db.table" string) into a lowercase lookup key.
 */
export function normalizeTableKey(dbOrFull, table) {
  if (table !== undefined && table !== null && String(table).trim() !== "") {
    const cleanDb = String(dbOrFull || "").replace(/[`"]/g, "").trim().toLowerCase();
    const cleanTbl = String(table).replace(/[`"]/g, "").trim().toLowerCase();
    return cleanDb ? `${cleanDb}.${cleanTbl}` : cleanTbl;
  }
  return String(dbOrFull || "")
    .replace(/[`"]/g, "")
    .replace(/\s*\.\s*/g, ".")
    .trim()
    .toLowerCase();
}

/**
 * Strip comments and string literals from SQL so table regexes don't match inside text.
 */
function stripCommentsAndStrings(sql) {
  return String(sql || "")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\n]*/g, " ")
    .replace(/'(?:\\'|[^'])*'/g, "''");
}

/**
 * Extract referenced table identifiers (both "db.table" and "table") from a SQL string.
 */
export function extractTableReferences(sql) {
  const cleaned = stripCommentsAndStrings(sql);
  const refs = [];
  const seen = new Set();

  const pattern =
    /\b(?:FROM|JOIN|INTO|UPDATE|TABLE|DESCRIBE|DESC)\s+([`"]?[a-zA-Z0-9_]+[`"]?(?:\s*\.\s*[`"]?[a-zA-Z0-9_]+[`"]?)?)/gi;

  let match;
  while ((match = pattern.exec(cleaned)) !== null) {
    const raw = match[1];
    if (!raw) continue;
    // Skip table-valued function calls such as read_json_auto(...), read_pcap(...), unnest(...)
    if (/^\s*\(/.test(cleaned.slice(match.index + match[0].length))) continue;
    const normalized = normalizeTableKey(raw);
    if (!normalized || IGNORED_KEYWORDS.has(normalized)) continue;
    if (!seen.has(normalized)) {
      seen.add(normalized);
      refs.push(normalized);
    }
  }

  return refs;
}

/**
 * Find the best matching host object for a given engine ("spark" | "doris" | "duckdb") and optional hostId.
 */
export function resolveHostForEngine(engine, hosts = [], preferredHostId = null) {
  const targetEngine =
    engine === DATA_SOURCE_TYPES.DUCKDB
      ? DATA_SOURCE_TYPES.DUCKDB
      : engine === DATA_SOURCE_TYPES.DORIS
      ? DATA_SOURCE_TYPES.DORIS
      : DATA_SOURCE_TYPES.SPARK;

  const getHostEngine = (h) => {
    if (!h) return DATA_SOURCE_TYPES.SPARK;
    if (h.type === DATA_SOURCE_TYPES.DUCKDB || h.engine === "duckdb") return DATA_SOURCE_TYPES.DUCKDB;
    if (h.type === DATA_SOURCE_TYPES.DORIS || h.engine === "doris") return DATA_SOURCE_TYPES.DORIS;
    return DATA_SOURCE_TYPES.SPARK;
  };

  const matchesEngine = (h) => Boolean(h) && getHostEngine(h) === targetEngine;

  if (preferredHostId) {
    const exact = hosts.find((h) => h.id === preferredHostId && matchesEngine(h));
    if (exact) return exact;
  }

  const lastHostKey =
    targetEngine === DATA_SOURCE_TYPES.DUCKDB
      ? "livy-last-duckdb-host"
      : targetEngine === DATA_SOURCE_TYPES.DORIS
      ? "livy-last-doris-host"
      : "livy-last-spark-host";
  const lastHostId = getItem(lastHostKey, null);
  if (lastHostId) {
    const lastHost = hosts.find((h) => h.id === lastHostId && matchesEngine(h));
    if (lastHost) return lastHost;
  }

  return hosts.find(matchesEngine) || null;
}

/**
 * Resolve attached compute engine/host for a SQL statement using tableComputeMap.
 * Returns null if no referenced table has an attachment.
 */
export function resolveTableCompute(sql, tableComputeMap = {}, hosts = [], defaultDorisDb = "") {
  if (!sql || !tableComputeMap || Object.keys(tableComputeMap).length === 0) {
    return null;
  }

  const refs = extractTableReferences(sql);
  if (refs.length === 0) return null;

  const matched = [];
  const seenKeys = new Set();

  for (const ref of refs) {
    if (tableComputeMap[ref]) {
      if (!seenKeys.has(ref)) {
        seenKeys.add(ref);
        matched.push({ tableKey: ref, ...tableComputeMap[ref] });
      }
      continue;
    }

    // Fallback for unqualified table names (e.g. "SELECT * FROM orders")
    if (!ref.includes(".")) {
      if (defaultDorisDb) {
        const dbQualified = `${defaultDorisDb.toLowerCase()}.${ref}`;
        if (tableComputeMap[dbQualified]) {
          if (!seenKeys.has(dbQualified)) {
            seenKeys.add(dbQualified);
            matched.push({ tableKey: dbQualified, ...tableComputeMap[dbQualified] });
          }
          continue;
        }
      }

      const suffix = `.${ref}`;
      const candidates = Object.keys(tableComputeMap).filter((k) => k.endsWith(suffix));
      if (candidates.length === 1) {
        const key = candidates[0];
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          matched.push({ tableKey: key, ...tableComputeMap[key] });
        }
      }
    }
  }

  if (matched.length === 0) return null;

  const engines = [...new Set(matched.map((m) => m.engine).filter(Boolean))];
  if (engines.length > 1) {
    return {
      conflict: true,
      engines,
      engine: null,
      host: null,
      matched,
      tableKeys: matched.map((m) => m.tableKey),
    };
  }

  const targetEngine = engines[0];
  const preferredHostId = matched.find((m) => m.hostId)?.hostId || null;
  const host = resolveHostForEngine(targetEngine, hosts, preferredHostId);

  return {
    conflict: false,
    engines,
    engine: targetEngine,
    host,
    matched,
    tableKeys: matched.map((m) => m.tableKey),
  };
}
