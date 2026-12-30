let duckdbModulePromise = null;
async function loadDuckDB() {
  if (!duckdbModulePromise) {
    duckdbModulePromise = import("@duckdb/duckdb-wasm");
  }
  return duckdbModulePromise;
}
import duckdbWasmEh from "@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url";
import duckdbWorkerEh from "@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url";
import duckdbWasmMvp from "@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url";
import duckdbWorkerMvp from "@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url";
import { parsePcapBuffer } from "../utils/pcapParser";

let dbInstance = null;
let workerInstance = null;
let initPromise = null;
let activeStorageKey = null;
let httpfsQueryQueue = Promise.resolve();
const mountedFiles = new Map(); // virtualPath -> { virtualPath, name, format, size, tableName, registeredTables, registeredAt }
const remoteJsonCache = new Map(); // url -> { text, fetchedAt }
const inFlightRemoteFetches = new Map(); // url -> Promise<string>
const REMOTE_JSON_CACHE_TTL_MS = 10 * 60 * 1000;
const REMOTE_JSON_MAX_MEM_ENTRIES = 30;
const REMOTE_JSON_MAX_LS_ENTRIES = 20;
const REMOTE_JSON_MAX_ENTRY_BYTES = 512 * 1024;
const REMOTE_JSON_LS_PREFIX = "livy-remote-json:";

function pruneRemoteJsonMemCache(now = Date.now()) {
  for (const [k, v] of remoteJsonCache.entries()) {
    if (!v || now - Number(v.fetchedAt || 0) >= REMOTE_JSON_CACHE_TTL_MS) {
      remoteJsonCache.delete(k);
    }
  }
  while (remoteJsonCache.size > REMOTE_JSON_MAX_MEM_ENTRIES) {
    const oldestKey = remoteJsonCache.keys().next().value;
    if (oldestKey === undefined) break;
    remoteJsonCache.delete(oldestKey);
  }
}

function pruneRemoteJsonLocalStorage(now = Date.now()) {
  try {
    if (typeof localStorage === "undefined") return;
    const entries = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(REMOTE_JSON_LS_PREFIX)) continue;
      let fetchedAt = 0;
      try {
        const parsed = JSON.parse(localStorage.getItem(k) || "null");
        fetchedAt = Number(parsed?.fetchedAt || 0);
      } catch {
        localStorage.removeItem(k);
        continue;
      }
      if (!fetchedAt || now - fetchedAt >= REMOTE_JSON_CACHE_TTL_MS) {
        localStorage.removeItem(k);
      } else {
        entries.push({ k, fetchedAt });
      }
    }
    if (entries.length > REMOTE_JSON_MAX_LS_ENTRIES) {
      entries.sort((a, b) => a.fetchedAt - b.fetchedAt);
      const toRemove = entries.length - REMOTE_JSON_MAX_LS_ENTRIES;
      for (let i = 0; i < toRemove; i++) {
        localStorage.removeItem(entries[i].k);
      }
    }
  } catch {
    // ignore storage errors
  }
}

export function clearRemoteJsonCache() {
  remoteJsonCache.clear();
  try {
    if (typeof localStorage === "undefined") return;
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(REMOTE_JSON_LS_PREFIX)) keys.push(k);
    }
    for (const k of keys) localStorage.removeItem(k);
  } catch {
    // ignore storage errors
  }
}

function readPersistedRemoteJson(url) {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(`${REMOTE_JSON_LS_PREFIX}${url}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writePersistedRemoteJson(url, text) {
  try {
    if (typeof localStorage === "undefined") return;
    if (typeof text === "string" && text.length > REMOTE_JSON_MAX_ENTRY_BYTES) return;
    pruneRemoteJsonLocalStorage();
    localStorage.setItem(
      `${REMOTE_JSON_LS_PREFIX}${url}`,
      JSON.stringify({ text, fetchedAt: Date.now() })
    );
  } catch {
    // ignore storage quota errors
  }
}

async function fetchRemoteJsonForDuckDB(url, signal) {
  const now = Date.now();
  const mem = remoteJsonCache.get(url);
  if (mem && now - mem.fetchedAt < REMOTE_JSON_CACHE_TTL_MS) {
    return mem.text;
  }
  const persisted = readPersistedRemoteJson(url);
  if (persisted?.text && now - Number(persisted.fetchedAt || 0) < REMOTE_JSON_CACHE_TTL_MS) {
    remoteJsonCache.set(url, persisted);
    return persisted.text;
  }

  if (inFlightRemoteFetches.has(url)) {
    return inFlightRemoteFetches.get(url);
  }

  const promise = (async () => {
    try {
      const resp = await fetch(url, { signal });
      if (!resp.ok) {
        if ((resp.status === 403 || resp.status === 429) && persisted?.text) {
          return persisted.text;
        }
        const rateHint =
          resp.status === 403 || resp.status === 429
            ? " (API rate limit exceeded — try again later)"
            : "";
        const err = new Error(`HTTP ${resp.status} ${resp.statusText}${rateHint} fetching ${url}`);
        err.isHttpStatus = true;
        throw err;
      }
      const text = await resp.text();
      remoteJsonCache.set(url, { text, fetchedAt: Date.now() });
      pruneRemoteJsonMemCache();
      writePersistedRemoteJson(url, text);
      return text;
    } finally {
      inFlightRemoteFetches.delete(url);
    }
  })();

  inFlightRemoteFetches.set(url, promise);
  return promise;
}

async function resolveRemoteJsonUrlsInSql(db, sql, signal) {
  const regex = /read_json(?:_auto)?\s*\(\s*'(https?:\/\/[^']+)'/gi;
  const matches = [...String(sql || "").matchAll(regex)];
  if (matches.length === 0) return { sql, tempFiles: [] };

  let nextSql = sql;
  const tempFiles = [];
  for (const m of matches) {
    const url = m[1];
    const text = await fetchRemoteJsonForDuckDB(url, signal);
    const tempFile = `__http_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.json`;
    await db.registerFileText(tempFile, text);
    tempFiles.push(tempFile);
    nextSql = nextSql.split(`'${url}'`).join(`'${tempFile}'`);
  }
  return { sql: nextSql, tempFiles };
}

function runSerializedHttpfs(fn) {
  const next = httpfsQueryQueue.then(fn, fn);
  httpfsQueryQueue = next.catch(() => {});
  return next;
}

const FILES_IDB_NAME = "livy-duckdb-files-db";
const FILES_IDB_STORE = "files";
const FILES_IDB_VERSION = 1;
const DUCKDB_EXTENSIONS_STORAGE_KEY = "livy-duckdb-extensions";

export const DEFAULT_DUCKDB_EXTENSION_PREFS = {
  autoLoad: true,
  extensions: [
    { name: "httpfs", source: "core", enabled: true },
    { name: "icu", source: "core", enabled: false },
    { name: "spatial", source: "core", enabled: false },
    { name: "inet", source: "core", enabled: false },
    { name: "wireduck", source: "community", enabled: false },
  ],
};

export function getDuckDBExtensionPrefs() {
  try {
    if (typeof localStorage === "undefined") return DEFAULT_DUCKDB_EXTENSION_PREFS;
    const raw = localStorage.getItem(DUCKDB_EXTENSIONS_STORAGE_KEY);
    if (!raw) return DEFAULT_DUCKDB_EXTENSION_PREFS;
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed?.extensions) ? parsed.extensions : DEFAULT_DUCKDB_EXTENSION_PREFS.extensions;
    return {
      autoLoad: parsed?.autoLoad !== false,
      extensions: list.filter((e) => e && typeof e.name === "string" && e.name.trim()),
    };
  } catch {
    return DEFAULT_DUCKDB_EXTENSION_PREFS;
  }
}

export function saveDuckDBExtensionPrefs(prefs) {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(DUCKDB_EXTENSIONS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

async function runExtensionInstallLoad(conn, name, source = "core") {
  const safeName = String(name || "").trim().replace(/[^a-zA-Z0-9_]/g, "");
  if (!safeName) throw new Error("Invalid DuckDB extension name.");
  const installSql =
    source === "community"
      ? `INSTALL ${safeName} FROM community;`
      : `INSTALL ${safeName};`;
  await conn.query(`${installSql} LOAD ${safeName};`);
}

export async function installAndLoadDuckDBExtension(name, { source = "core", storageMode = "memory", dbName = "livy_local.duckdb" } = {}) {
  const db = await initDuckDB({ storageMode, dbName });
  const conn = await db.connect();
  try {
    await runExtensionInstallLoad(conn, name, source);
    return { ok: true };
  } finally {
    await conn.close();
  }
}

export async function listDuckDBExtensionsStatus(config = {}) {
  const res = await executeDuckDBQuery({
    ...config,
    sql: "SELECT extension_name, loaded, installed, description FROM duckdb_extensions() ORDER BY extension_name",
  });
  return res?.data?.["application/json"]?.data || [];
}

function openFilesIDB() {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      return reject(new Error("IndexedDB is not supported"));
    }
    const req = indexedDB.open(FILES_IDB_NAME, FILES_IDB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(FILES_IDB_STORE)) {
        db.createObjectStore(FILES_IDB_STORE, { keyPath: "virtualPath" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function savePersistedFileToIDB(record) {
  try {
    const db = await openFilesIDB();
    return new Promise((resolve) => {
      const tx = db.transaction(FILES_IDB_STORE, "readwrite");
      tx.objectStore(FILES_IDB_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore IDB errors
  }
}

async function getAllPersistedFilesFromIDB() {
  try {
    const db = await openFilesIDB();
    return new Promise((resolve) => {
      const tx = db.transaction(FILES_IDB_STORE, "readonly");
      const req = tx.objectStore(FILES_IDB_STORE).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

async function deletePersistedFileFromIDB(virtualPath) {
  try {
    const db = await openFilesIDB();
    return new Promise((resolve) => {
      const tx = db.transaction(FILES_IDB_STORE, "readwrite");
      tx.objectStore(FILES_IDB_STORE).delete(virtualPath);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore IDB errors
  }
}

const LOCAL_BUNDLES = {
  mvp: {
    mainModule: duckdbWasmMvp,
    mainWorker: duckdbWorkerMvp,
  },
  eh: {
    mainModule: duckdbWasmEh,
    mainWorker: duckdbWorkerEh,
  },
};

export function sanitizeDuckDBIdentifier(name = "table_data", { stripExtension = true } = {}) {
  const raw = String(name || "table_data");
  const base = stripExtension ? raw.replace(/\.[^/.]+$/, "") : raw;
  const cleaned = base
    .replace(/[^a-zA-Z0-9_]/g, "_")
    .replace(/^_+/, "")
    .toLowerCase();
  if (!cleaned) return "table_data";
  return /^[0-9]/.test(cleaned) ? `t_${cleaned}` : cleaned;
}

/**
 * Splits an optional schema-qualified DuckDB table identifier (e.g. "dashboard.custom_upload")
 * without stripping the table name as if it were a file extension.
 */
export function resolveDuckDBTargetIdentifier(tableName, fileName, fallbackSchema = "default") {
  const cleanFallback = String(fallbackSchema || "").trim();
  let schema = cleanFallback && cleanFallback !== "memory" ? cleanFallback : "default";
  if (tableName && String(tableName).trim()) {
    const raw = String(tableName).trim();
    if (raw.includes(".")) {
      const parts = raw.split(".");
      schema = sanitizeDuckDBIdentifier(parts[0], { stripExtension: false });
      const table = sanitizeDuckDBIdentifier(parts.slice(1).join("_"), { stripExtension: false });
      return { schema, table };
    }
    return { schema, table: sanitizeDuckDBIdentifier(raw, { stripExtension: false }) };
  }
  return { schema, table: sanitizeDuckDBIdentifier(fileName || "table_data", { stripExtension: true }) };
}

function normalizeArrowValue(val) {
  if (val === null || val === undefined) return null;
  if (typeof val === "bigint") {
    const num = Number(val);
    return Number.isSafeInteger(num) ? num : val.toString();
  }
  if (val instanceof Date) {
    return val.toISOString();
  }
  if (ArrayBuffer.isView(val)) {
    return Array.from(val);
  }
  if (typeof val === "object") {
    const rawObj = typeof val.toJSON === "function" ? val.toJSON() : val;
    try {
      return JSON.parse(JSON.stringify(rawObj, (_, v) => (typeof v === "bigint" ? v.toString() : v)));
    } catch {
      return String(rawObj);
    }
  }
  return val;
}

/**
 * Format an Apache Arrow TIME value (number or BigInt in sec / ms / us / ns since midnight)
 * into a human-readable "HH:MM:SS" string (with optional ".mmm" if non-zero).
 */
export function formatArrowTime(rawVal, arrowType = null) {
  if (rawVal === null || rawVal === undefined) return null;
  if (typeof rawVal === "string") return rawVal;
  const num = typeof rawVal === "bigint" ? Number(rawVal) : Number(rawVal);
  if (!Number.isFinite(num)) return String(rawVal);

  // Apache Arrow TimeUnit: 0 = SECOND, 1 = MILLISECOND, 2 = MICROSECOND, 3 = NANOSECOND
  let unit = typeof arrowType?.unit === "number" ? arrowType.unit : null;
  if (unit === null) {
    const typeStr = String(arrowType || "").toLowerCase();
    if (typeStr.includes("nano")) unit = 3;
    else if (typeStr.includes("micro")) unit = 2;
    else if (typeStr.includes("milli")) unit = 1;
    else if (typeStr.includes("sec")) unit = 0;
  }

  let totalMs;
  if (unit === 0) totalMs = num * 1000;
  else if (unit === 1) totalMs = num;
  else if (unit === 2) totalMs = num / 1000;
  else if (unit === 3) totalMs = num / 1_000_000;
  else {
    // Heuristic fallback by magnitude for 24h day
    const abs = Math.abs(num);
    if (abs >= 86_400_000_000_000) totalMs = num / 1_000_000;
    else if (abs >= 86_400_000_000) totalMs = num / 1000;
    else if (abs >= 86_400_000) totalMs = num;
    else if (abs >= 86_400) totalMs = num / 1000; // typical DuckDB TIME (µs)
    else totalMs = num * 1000;
  }

  const dayMs = 86_400_000;
  const wrappedMs = ((Math.round(totalMs) % dayMs) + dayMs) % dayMs;
  const hh = String(Math.floor(wrappedMs / 3_600_000)).padStart(2, "0");
  const mm = String(Math.floor((wrappedMs % 3_600_000) / 60_000)).padStart(2, "0");
  const ss = String(Math.floor((wrappedMs % 60_000) / 1000)).padStart(2, "0");
  const ms = wrappedMs % 1000;
  return ms > 0 ? `${hh}:${mm}:${ss}.${String(ms).padStart(3, "0")}` : `${hh}:${mm}:${ss}`;
}

function mapArrowTypeToSqlType(arrowType) {
  const t = String(arrowType || "string").toLowerCase();
  if (t.includes("int")) return "bigint";
  if (t.includes("float") || t.includes("double") || t.includes("decimal")) return "double";
  if (t.includes("bool")) return "boolean";
  if (t.includes("timestamp")) return "timestamp";
  if (t.includes("time")) return "time";
  if (t.includes("date")) return "date";
  return "string";
}

const yieldToMain = () => new Promise((resolve) => setTimeout(resolve, 0));

async function arrowTableToLivyResult(arrowTable, isAbortedFn = null) {
  const schemaFields = arrowTable?.schema?.fields || [];
  const fields = schemaFields.map((f) => ({
    name: f.name,
    type: mapArrowTypeToSqlType(f.type),
  }));

  const numCols = fields.length;
  const numRows = arrowTable?.numRows || 0;
  const colNames = fields.map((f) => f.name);
  const colVecs = new Array(numCols);
  const colFastPrimitive = new Array(numCols);

  for (let c = 0; c < numCols; c++) {
    const vec = arrowTable.getChildAt(c);
    colVecs[c] = vec;
    const t = fields[c].type;
    colFastPrimitive[c] = t === "string" || t === "double" || t === "boolean";
  }

  const rows = new Array(numRows);
  const CHUNK_SIZE = 5000;
  for (let r = 0; r < numRows; r++) {
    if (r > 0 && r % CHUNK_SIZE === 0) {
      await yieldToMain();
      if (isAbortedFn?.()) {
        throw new Error("Query cancelled by user");
      }
    }
    const rowObj = {};
    for (let c = 0; c < numCols; c++) {
      const vec = colVecs[c];
      if (!vec) {
        rowObj[colNames[c]] = null;
        continue;
      }
      const rawVal = vec.get(r);
      if (rawVal === null || rawVal === undefined) {
        rowObj[colNames[c]] = null;
      } else if (fields[c].type === "date" && typeof rawVal === "number") {
        rowObj[colNames[c]] = new Date(rawVal).toISOString().slice(0, 10);
      } else if (fields[c].type === "timestamp" && typeof rawVal === "number") {
        rowObj[colNames[c]] = new Date(rawVal).toISOString().replace("T", " ").slice(0, 19);
      } else if (fields[c].type === "time") {
        rowObj[colNames[c]] = formatArrowTime(rawVal, schemaFields[c]?.type);
      } else if (colFastPrimitive[c] && typeof rawVal !== "object" && typeof rawVal !== "bigint") {
        rowObj[colNames[c]] = rawVal;
      } else {
        rowObj[colNames[c]] = normalizeArrowValue(rawVal);
      }
    }
    rows[r] = rowObj;
  }

  return {
    "application/json": {
      schema: { fields },
      data: rows,
    },
  };
}

/**
 * Lazily initializes and returns the singleton AsyncDuckDB instance.
 */
export async function initDuckDB(config = {}) {
  const storageMode = config.storageMode === "opfs" ? "opfs" : "memory";
  const dbName = String(config.dbName || "livy_local.duckdb").trim() || "livy_local.duckdb";
  const desiredKey = `${storageMode}:${dbName}`;

  if (dbInstance && activeStorageKey === desiredKey) {
    return dbInstance;
  }

  if (initPromise && activeStorageKey === desiredKey) {
    return initPromise;
  }

  activeStorageKey = desiredKey;
  initPromise = (async () => {
    try {
      if (dbInstance) {
        try {
          await dbInstance.terminate();
        } catch {
          // ignore cleanup error
        }
        dbInstance = null;
      }
      if (workerInstance) {
        workerInstance.terminate();
        workerInstance = null;
      }

      const duckdb = await loadDuckDB();
      const bundle = await duckdb.selectBundle(LOCAL_BUNDLES);
      const worker = new Worker(bundle.mainWorker, { type: "module" });
      workerInstance = worker;
      const logger = new duckdb.ConsoleLogger(duckdb.LogLevel.WARNING);
      const db = new duckdb.AsyncDuckDB(logger, worker);
      await db.instantiate(bundle.mainModule, bundle.pthreadWorker);

      if (storageMode === "opfs" && typeof navigator !== "undefined" && navigator.storage?.getDirectory) {
        try {
          await db.open({
            path: `opfs://${dbName}`,
            accessMode: duckdb.DuckDBAccessMode.READ_WRITE,
          });
        } catch (opfsErr) {
          console.warn("[DuckDB] OPFS open failed, falling back to :memory::", opfsErr);
          await db.open({ path: ":memory:" });
        }
      } else {
        await db.open({ path: ":memory:" });
      }

      dbInstance = db;

      try {
        const initConn = await db.connect();
        try {
          await initConn.query('CREATE SCHEMA IF NOT EXISTS "default"');
          await initConn.query('SET schema = \'default\'');
        } finally {
          await initConn.close();
        }
      } catch (schemaErr) {
        console.warn("[DuckDB] Failed to initialize default schema:", schemaErr);
      }

      // Auto-install and load opt-in DuckDB extensions from Settings
      const extPrefs = getDuckDBExtensionPrefs();
      if (extPrefs.autoLoad !== false && Array.isArray(extPrefs.extensions)) {
        const enabledExts = extPrefs.extensions.filter((e) => e.enabled);
        if (enabledExts.length > 0) {
          const extConn = await db.connect();
          try {
            for (const ext of enabledExts) {
              try {
                await runExtensionInstallLoad(extConn, ext.name, ext.source || "core");
              } catch (extErr) {
                console.warn(`[DuckDB] Failed to auto-load extension "${ext.name}":`, extErr);
              }
            }
          } finally {
            await extConn.close();
          }
        }
      }

      // Restore any persisted uploaded data files from IndexedDB
      const persisted = await getAllPersistedFilesFromIDB();
      // Prefer canonical merged snapshots (`schema.table`) over stale raw file records for the same table
      const canonicalTableKeys = new Set(
        persisted
          .filter((rec) => rec?.tableName && rec.virtualPath === `${rec.database || "default"}.${rec.tableName}`)
          .map((rec) => `${rec.database || "default"}.${rec.tableName}`)
      );

      for (const rec of persisted) {
        try {
          const recSchema = rec.database || "default";
          const canonicalKey = rec.tableName ? `${recSchema}.${rec.tableName}` : null;
          if (canonicalKey && canonicalTableKeys.has(canonicalKey) && rec.virtualPath !== canonicalKey) {
            deletePersistedFileFromIDB(rec.virtualPath).catch(() => {});
            continue;
          }
          if (storageMode === "opfs" && rec.tableName) {
            const checkConn = await db.connect();
            let alreadyInOpfs = false;
            try {
              const chk = await checkConn.query(
                `SELECT COUNT(*) AS cnt FROM information_schema.tables WHERE table_schema = '${String(recSchema).replace(/'/g, "''")}' AND table_name = '${String(rec.tableName).replace(/'/g, "''")}'`
              );
              alreadyInOpfs = Number(chk.toArray()[0]?.cnt ?? 0) > 0;
            } finally {
              await checkConn.close();
            }
            if (alreadyInOpfs) {
              mountedFiles.set(rec.virtualPath, {
                virtualPath: rec.virtualPath,
                name: rec.name,
                format: rec.format,
                size: rec.size,
                tableName: rec.tableName,
                database: recSchema,
                registeredTables: rec.registeredTables || [rec.tableName],
                registeredAt: rec.registeredAt,
              });
              continue;
            }
          }
          await mountIntoDbInstance(db, {
            name: rec.name,
            buffer: rec.buffer,
            registerTable: true,
            tableName: rec.tableName,
            database: recSchema,
          });
        } catch (restoreErr) {
          console.warn(`[DuckDB] Failed to restore "${rec.name}" from IndexedDB:`, restoreErr);
        }
      }

      return db;
    } catch (err) {
      initPromise = null;
      activeStorageKey = null;
      throw err;
    }
  })();

  return initPromise;
}

/**
 * Executes SQL against the in-browser DuckDB-Wasm instance.
 */
export async function executeDuckDBQuery({
  sql,
  storageMode = "memory",
  dbName = "livy_local.duckdb",
  database = "",
  signal,
} = {}) {
  if (!sql || !String(sql).trim()) {
    throw new Error("SQL statement is empty.");
  }

  const db = await initDuckDB({ storageMode, dbName });
  const conn = await db.connect();
  const startTime = performance.now();

  let aborted = false;
  const onAbort = () => {
    aborted = true;
    try {
      conn.cancelSent();
    } catch {
      // ignore cancel errors
    }
  };

  if (signal) {
    if (signal.aborted) {
      await conn.close();
      throw new Error("Query cancelled by user");
    }
    signal.addEventListener("abort", onAbort, { once: true });
  }

  try {
    const cleanDb = String(database || "").trim();
    const targetSchema =
      cleanDb && cleanDb !== "memory" && cleanDb !== "main" ? cleanDb : "default";
    const safeSchema = targetSchema.replace(/"/g, '""');
    try {
      if (targetSchema !== "default") {
        await conn.query('CREATE SCHEMA IF NOT EXISTS "default"');
      }
      await conn.query(`CREATE SCHEMA IF NOT EXISTS "${safeSchema}"`);
      await conn.query(`SET schema = '${targetSchema.replace(/'/g, "''")}'`);
      const searchPath =
        targetSchema === "default" ? "default,main" : `${targetSchema},default,main`;
      await conn.query(`SET search_path = '${searchPath.replace(/'/g, "''")}'`);
    } catch (schemaErr) {
      console.warn("[DuckDB] Schema/search_path switch warning:", schemaErr);
    }

    // Yield a frame so the UI loading spinner paints immediately
    await yieldToMain();

    const isRemoteHttpfs = /https?:\/\//i.test(sql);
    let effectiveSql = sql;
    let tempHttpFiles = [];
    if (isRemoteHttpfs) {
      try {
        const resolved = await resolveRemoteJsonUrlsInSql(db, sql, signal);
        effectiveSql = resolved.sql;
        tempHttpFiles = resolved.tempFiles;
      } catch (fetchErr) {
        if (fetchErr?.isHttpStatus) {
          throw fetchErr;
        }
        console.warn("[DuckDB] Browser fetch fallback for remote JSON failed, trying httpfs:", fetchErr);
      }
    }

    let arrowTable;
    try {
      arrowTable = isRemoteHttpfs && tempHttpFiles.length === 0
        ? await runSerializedHttpfs(() => conn.query(effectiveSql))
        : await conn.query(effectiveSql);
    } finally {
      for (const tf of tempHttpFiles) {
        try {
          if (typeof db.dropFile === "function") await db.dropFile(tf);
        } catch {}
      }
    }
    if (aborted) {
      throw new Error("Query cancelled by user");
    }

    const normalizedData = await arrowTableToLivyResult(arrowTable, () => aborted);
    const elapsed = performance.now() - startTime;
    const rowCount = normalizedData["application/json"].data.length;

    return {
      ok: true,
      data: normalizedData,
      elapsed,
      rowCount,
    };
  } catch (err) {
    if (aborted || err?.name === "AbortError" || String(err?.message || "").toLowerCase().includes("interrupt")) {
      throw new Error("Query cancelled by user");
    }
    throw new Error(err?.message || "DuckDB query execution error");
  } finally {
    if (signal) {
      signal.removeEventListener("abort", onAbort);
    }
    try {
      await conn.close();
    } catch {
      // ignore close errors
    }
  }
}

/**
 * Tests DuckDB-Wasm availability and initializes the worker.
 */
export async function testDuckDBConnection(config = {}) {
  try {
    const res = await executeDuckDBQuery({
      ...config,
      sql: "SELECT 1 AS is_alive",
    });
    return { success: res.ok };
  } catch (err) {
    return { success: false, error: err?.message || "DuckDB initialization failed" };
  }
}

/**
 * Lists schemas/databases available in DuckDB.
 */
export async function getDuckDBDatabases(config = {}) {
  const res = await executeDuckDBQuery({
    ...config,
    sql: `SELECT s.schema_name,
                 COUNT(t.table_name) AS tbl_count
          FROM information_schema.schemata s
          LEFT JOIN information_schema.tables t
            ON t.table_catalog = s.catalog_name AND t.table_schema = s.schema_name
          WHERE s.catalog_name NOT IN ('system', 'temp')
            AND s.schema_name NOT IN ('pg_catalog', 'information_schema')
          GROUP BY s.schema_name
          ORDER BY CASE WHEN s.schema_name = 'default' THEN 0 ELSE 1 END, s.schema_name`,
  });
  const rows = res.data?.["application/json"]?.data || [];
  const names = rows
    .filter((r) => r.schema_name && (r.schema_name !== "main" || Number(r.tbl_count) > 0))
    .map((r) => r.schema_name);
  return names.length > 0 ? Array.from(new Set(names)) : ["default"];
}

/**
 * Lists tables and views in a given DuckDB schema.
 */
export async function getDuckDBTables(schema = "default", config = {}) {
  const safeSchema = String(schema || "default").replace(/'/g, "''");
  const res = await executeDuckDBQuery({
    ...config,
    sql: `SELECT DISTINCT table_name FROM information_schema.tables WHERE table_catalog NOT IN ('system', 'temp') AND table_schema = '${safeSchema}' ORDER BY table_name`,
  });
  const rows = res.data?.["application/json"]?.data || [];
  return Array.from(new Set(rows.map((r) => r.table_name).filter(Boolean)));
}

/**
 * Lists columns and data types for a DuckDB table.
 */
export async function getDuckDBColumns(schema = "default", table, config = {}) {
  const safeSchema = String(schema || "default").replace(/'/g, "''");
  const safeTable = String(table || "").replace(/'/g, "''");
  const res = await executeDuckDBQuery({
    ...config,
    sql: `SELECT column_name, data_type FROM information_schema.columns WHERE table_catalog NOT IN ('system', 'temp') AND table_schema = '${safeSchema}' AND table_name = '${safeTable}' ORDER BY ordinal_position`,
  });
  const rows = res.data?.["application/json"]?.data || [];
  return rows.map((r) => ({
    name: r.column_name,
    type: String(r.data_type || "").toLowerCase(),
  }));
}

/**
 * Detects data file format from filename.
 */
export function getDataFileFormat(fileName = "") {
  const lower = String(fileName || "").toLowerCase();
  if (lower.endsWith(".parquet")) return "parquet";
  if (lower.endsWith(".csv")) return "csv";
  if (lower.endsWith(".tsv")) return "tsv";
  if (lower.endsWith(".json") || lower.endsWith(".ndjson") || lower.endsWith(".jsonl")) return "json";
  if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) return "excel";
  if (lower.endsWith(".duckdb") || lower.endsWith(".db")) return "duckdb";
  if (lower.endsWith(".pcap") || lower.endsWith(".pcapng")) return "pcap";
  return "unknown";
}

/**
 * Returns a starter DuckDB SQL query for a given data file.
 */
export function buildStarterQueryForDataFile(fileName = "", tableName = null) {
  const fmt = getDataFileFormat(fileName);
  const safePath = String(fileName || "").replace(/'/g, "''");
  if (tableName) {
    return `SELECT * FROM "${String(tableName).replace(/"/g, '""')}" LIMIT 100;\n`;
  }
  switch (fmt) {
    case "parquet":
      return `SELECT * FROM read_parquet('${safePath}') LIMIT 100;\n`;
    case "csv":
    case "tsv":
      return `SELECT * FROM read_csv_auto('${safePath}') LIMIT 100;\n`;
    case "json":
      return `SELECT * FROM read_json_auto('${safePath}') LIMIT 100;\n`;
    case "duckdb":
      return `SHOW ALL TABLES;\n`;
    case "pcap":
      return `INSTALL wireduck FROM community;\nLOAD wireduck;\nSELECT * FROM read_pcap('${safePath}', protocols := ['frame', 'ip', 'tcp', 'udp', 'dns', 'http']) LIMIT 100;\n`;
    default:
      return `SELECT * FROM '${safePath}' LIMIT 100;\n`;
  }
}

const PCAP_NDJSON_COLUMNS_SQL = `{
  'source_file': 'VARCHAR',
  'frame.number': 'BIGINT',
  'frame.time_epoch': 'DOUBLE',
  'frame.time': 'VARCHAR',
  'frame.len': 'BIGINT',
  'frame.cap_len': 'BIGINT',
  'frame.protocols': 'VARCHAR',
  'ip.src': 'VARCHAR',
  'ip.dst': 'VARCHAR',
  'ip.proto': 'INTEGER',
  'ip.ttl': 'INTEGER',
  'tcp.srcport': 'INTEGER',
  'tcp.dstport': 'INTEGER',
  'tcp.len': 'BIGINT',
  'tcp.flags': 'VARCHAR',
  'udp.srcport': 'INTEGER',
  'udp.dstport': 'INTEGER',
  'udp.length': 'INTEGER',
  'dns.qry.name': 'VARCHAR',
  'http.request.method': 'VARCHAR',
  'http.request.uri': 'VARCHAR',
  'http.host': 'VARCHAR',
  'http.response.code': 'INTEGER',
  'http.content_type': 'VARCHAR',
  'http.media_data_url': 'VARCHAR',
  'http.payload': 'VARCHAR',
  'tls.decrypted': 'BOOLEAN'
}`;

async function addMissingColumnsFromStage(conn, qualified, stageTable) {
  const targetDesc = await conn.query(`DESCRIBE ${qualified}`);
  const stageDesc = await conn.query(`DESCRIBE "${stageTable}"`);
  const existingCols = new Set(
    targetDesc.toArray().map((r) => String(r.column_name || ""))
  );
  for (const r of stageDesc.toArray()) {
    const colName = String(r.column_name || "");
    const colType = String(r.column_type || "VARCHAR");
    if (colName && !existingCols.has(colName)) {
      await conn.query(
        `ALTER TABLE ${qualified} ADD COLUMN IF NOT EXISTS "${colName.replace(/"/g, '""')}" ${colType}`
      );
    }
  }
}

async function upsertTableFromSourceSql(
  conn,
  schemaName,
  tableName,
  sourceSelectSql,
  uploadMode = "replace",
  mergeKey = ""
) {
  const safeSchema = String(schemaName || "default").replace(/"/g, '""');
  const qualified = `"${safeSchema}"."${tableName}"`;
  const cleanKey = String(mergeKey || "").trim();
  const isAppend = uploadMode === "append";
  const isMerge = uploadMode === "merge" && Boolean(cleanKey);

  if (!isAppend && !isMerge) {
    await conn.query(`CREATE OR REPLACE TABLE ${qualified} AS ${sourceSelectSql}`);
    return;
  }

  const stageTable = `__stage_${tableName}_${Date.now()}`;
  await conn.query(`CREATE OR REPLACE TEMP TABLE "${stageTable}" AS ${sourceSelectSql}`);
  try {
    const existsRes = await conn.query(
      `SELECT COUNT(*) AS cnt FROM information_schema.tables WHERE table_schema = '${String(schemaName || "default").replace(/'/g, "''")}' AND table_name = '${tableName.replace(/'/g, "''")}'`
    );
    const existsArr = existsRes.toArray();
    const exists = Number(existsArr[0]?.cnt ?? 0) > 0;
    if (!exists) {
      await conn.query(`CREATE TABLE ${qualified} AS SELECT * FROM "${stageTable}"`);
    } else {
      if (isMerge) {
        const safeKey = cleanKey.replace(/"/g, '""');
        await conn.query(
          `DELETE FROM ${qualified} WHERE "${safeKey}" IN (SELECT DISTINCT "${safeKey}" FROM "${stageTable}")`
        );
      }
      await addMissingColumnsFromStage(conn, qualified, stageTable);
      await conn.query(`INSERT INTO ${qualified} BY NAME SELECT * FROM "${stageTable}"`);
    }
  } finally {
    await conn.query(`DROP TABLE IF EXISTS "${stageTable}"`);
  }
}

async function mountIntoDbInstance(
  db,
  {
    name,
    file = null,
    fileHandle = null,
    buffer = null,
    registerTable = false,
    tableName = null,
    database = "default",
    uploadMode = "replace",
    mergeKey = "",
    parser = "auto",
    parserOptions = {},
    tlsKeyLogText = "",
    maxMediaBytes = 50 * 1024 * 1024,
  } = {}
) {
  const fileName = name || file?.name || fileHandle?.name || "dataset.csv";
  const detectedFormat = getDataFileFormat(fileName);
  const format = parser && parser !== "auto" ? parser : detectedFormat;
  const virtualPath = fileName;
  const { schema: targetSchema, table: targetTable } = resolveDuckDBTargetIdentifier(
    tableName,
    fileName,
    database
  );
  const safeSchema = targetSchema.replace(/"/g, '""');
  const registeredTables = [];

  let resolvedFile = file;
  if (!resolvedFile && fileHandle && typeof fileHandle.getFile === "function") {
    resolvedFile = await fileHandle.getFile();
  }

  let persistedBuffer = buffer;
  if (!persistedBuffer && resolvedFile) {
    persistedBuffer = await resolvedFile.arrayBuffer();
  }

  if (format === "excel") {
    const XLSX = await import("xlsx");
    if (!persistedBuffer) throw new Error("Unable to read Excel file contents.");
    const workbook = XLSX.read(persistedBuffer, { type: "array" });
    const conn = await db.connect();
    try {
      await conn.query(`CREATE SCHEMA IF NOT EXISTS "${safeSchema}"`);
      await conn.query(`SET schema = '${targetSchema.replace(/'/g, "''")}'`);
      for (let i = 0; i < workbook.SheetNames.length; i++) {
        const sheetName = workbook.SheetNames[i];
        const sheet = workbook.Sheets[sheetName];
        const jsonRows = XLSX.utils.sheet_to_json(sheet, { defval: null });
        const sheetTable =
          workbook.SheetNames.length === 1
            ? targetTable
            : `${targetTable}_${sanitizeDuckDBIdentifier(sheetName)}`;
        if (jsonRows.length > 0) {
          const jsonFile = `${sheetTable}.json`;
          await db.registerFileText(jsonFile, JSON.stringify(jsonRows));
          await upsertTableFromSourceSql(
            conn,
            targetSchema,
            sheetTable,
            `SELECT * FROM read_json_auto('${jsonFile.replace(/'/g, "''")}')`,
            uploadMode,
            mergeKey
          );
          registeredTables.push(sheetTable);
        }
      }
    } finally {
      await conn.close();
    }
  } else if (format === "duckdb") {
    if (!persistedBuffer) throw new Error("Unable to read DuckDB database file.");
    await db.registerFileBuffer(virtualPath, new Uint8Array(persistedBuffer));
    const alias = sanitizeDuckDBIdentifier(fileName);
    const conn = await db.connect();
    try {
      await conn.query(`ATTACH '${virtualPath.replace(/'/g, "''")}' AS "${alias}" (READ_ONLY)`);
      registeredTables.push(alias);
    } finally {
      await conn.close();
    }
  } else if (format === "pcap") {
    if (!persistedBuffer || persistedBuffer.byteLength === 0) {
      throw new Error("Unable to read PCAP file contents.");
    }
    await db.registerFileBuffer(virtualPath, new Uint8Array(persistedBuffer.slice(0)));
    if (registerTable) {
      const conn = await db.connect();
      try {
        await conn.query(`CREATE SCHEMA IF NOT EXISTS "${safeSchema}"`);
        await conn.query(`SET schema = '${targetSchema.replace(/'/g, "''")}'`);
        const safePath = virtualPath.replace(/'/g, "''");
        let loadedWithWireduck = false;
        try {
          await conn.query("INSTALL wireduck FROM community; LOAD wireduck;");
          await upsertTableFromSourceSql(
            conn,
            targetSchema,
            targetTable,
            `SELECT '${fileName.replace(/'/g, "''")}' AS "source_file", * FROM read_pcap('${safePath}', protocols := ['frame', 'ip', 'tcp', 'udp', 'dns', 'http'])`,
            uploadMode,
            mergeKey
          );
          loadedWithWireduck = true;
        } catch (wireduckErr) {
          console.warn(
            "[DuckDB] wireduck read_pcap unavailable in browser WASM, using built-in PCAP parser:",
            wireduckErr
          );
        }
        if (!loadedWithWireduck) {
          const effectiveTlsKeyLog = parserOptions?.tlsKeyLogText ?? tlsKeyLogText;
          const optMb = Number(parserOptions?.maxMediaMb);
          const effectiveMaxMediaBytes =
            Number(parserOptions?.maxMediaBytes) > 0
              ? Number(parserOptions.maxMediaBytes)
              : Number.isFinite(optMb) && optMb > 0
                ? Math.round(optMb * 1024 * 1024)
                : maxMediaBytes;
          const packets = await parsePcapBuffer(persistedBuffer, {
            tlsKeyLogText: effectiveTlsKeyLog,
            maxMediaBytes: effectiveMaxMediaBytes,
          });
          if (packets.length > 0) {
            const jsonFile = `__pcap_${targetTable}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.ndjson`;
            const ndjson = packets
              .map((p) => JSON.stringify({ source_file: fileName, ...p }))
              .join("\n");
            const maxJsonObjBytes = Math.max(
              104857600,
              Math.ceil((Number(effectiveMaxMediaBytes) || 50 * 1024 * 1024) * 1.5) + 4194304
            );
            await db.registerFileText(jsonFile, ndjson);
            try {
              await upsertTableFromSourceSql(
                conn,
                targetSchema,
                targetTable,
                `SELECT * FROM read_json_auto('${jsonFile.replace(/'/g, "''")}', format='newline_delimited', maximum_object_size=${maxJsonObjBytes}, columns=${PCAP_NDJSON_COLUMNS_SQL})`,
                uploadMode,
                mergeKey
              );
            } finally {
              try {
                if (typeof db.dropFile === "function") await db.dropFile(jsonFile);
              } catch {}
            }
          }
        }
        registeredTables.push(targetTable);
      } finally {
        await conn.close();
      }
    }
  } else {
    if (resolvedFile && typeof db.registerFileHandle === "function") {
      const duckdb = await loadDuckDB();
      await db.registerFileHandle(
        virtualPath,
        resolvedFile,
        duckdb.DuckDBDataProtocol.BROWSER_FILEREADER,
        true
      );
    } else if (persistedBuffer) {
      await db.registerFileBuffer(virtualPath, new Uint8Array(persistedBuffer));
    } else {
      throw new Error("No file or buffer provided to mount in DuckDB.");
    }

    if (registerTable) {
      const conn = await db.connect();
      try {
        await conn.query(`CREATE SCHEMA IF NOT EXISTS "${safeSchema}"`);
        await conn.query(`SET schema = '${targetSchema.replace(/'/g, "''")}'`);
        const safePath = virtualPath.replace(/'/g, "''");
        let readerExpr = `read_csv_auto('${safePath}')`;
        if (format === "parquet") readerExpr = `read_parquet('${safePath}')`;
        else if (format === "json") readerExpr = `read_json_auto('${safePath}')`;

        await upsertTableFromSourceSql(
          conn,
          targetSchema,
          targetTable,
          `SELECT * FROM ${readerExpr}`,
          uploadMode,
          mergeKey
        );
        registeredTables.push(targetTable);
      } finally {
        await conn.close();
      }
    }
  }

  const meta = {
    virtualPath,
    name: fileName,
    format,
    size: resolvedFile?.size ?? persistedBuffer?.byteLength ?? 0,
    tableName: registeredTables[0] || (registerTable ? targetTable : null),
    database: targetSchema,
    registeredTables,
    registeredAt: new Date().toISOString(),
  };
  mountedFiles.set(virtualPath, meta);
  return { meta, persistedBuffer };
}

/**
 * Mounts a local data file (File, FileSystemFileHandle, or ArrayBuffer) into DuckDB's virtual filesystem
 * and optionally materializes it as a DuckDB table (required for Excel files).
 */
export async function mountDataFileInDuckDB({
  name,
  file = null,
  fileHandle = null,
  buffer = null,
  registerTable = true,
  persist = false,
  tableName = null,
  database = "default",
  uploadMode = "replace",
  mergeKey = "",
  parser = "auto",
  parserOptions = {},
  tlsKeyLogText = "",
  maxMediaBytes = 50 * 1024 * 1024,
  storageMode = "memory",
  dbName = "livy_local.duckdb",
} = {}) {
  const db = await initDuckDB({ storageMode, dbName });
  const { meta, persistedBuffer } = await mountIntoDbInstance(db, {
    name,
    file,
    fileHandle,
    buffer,
    registerTable,
    tableName,
    database,
    uploadMode,
    mergeKey,
    parser,
    parserOptions,
    tlsKeyLogText,
    maxMediaBytes,
  });

  if (persist && persistedBuffer) {
    const schemaName = meta.database || "default";
    const canonicalKey = meta.tableName ? `${schemaName}.${meta.tableName}` : null;

    const cleanupStaleTableRecords = async (keepVirtualPath) => {
      if (!meta.tableName) return;
      try {
        const allRecs = await getAllPersistedFilesFromIDB();
        for (const r of allRecs) {
          if (
            r?.tableName === meta.tableName &&
            (r.database || "default") === schemaName &&
            r.virtualPath !== keepVirtualPath
          ) {
            await deletePersistedFileFromIDB(r.virtualPath);
            mountedFiles.delete(r.virtualPath);
          }
        }
      } catch {
        // ignore IDB cleanup errors
      }
    };

    if ((uploadMode === "merge" || uploadMode === "append") && meta.tableName) {
      const schemaStr = String(schemaName).replace(/"/g, '""');
      const tblStr = String(meta.tableName).replace(/"/g, '""');
      const snapPath = `__persist_${schemaName}_${meta.tableName}.parquet`;
      try {
        const conn = await db.connect();
        try {
          await conn.query(
            `COPY "${schemaStr}"."${tblStr}" TO '${snapPath.replace(/'/g, "''")}' (FORMAT PARQUET)`
          );
        } finally {
          await conn.close();
        }
        const snapBuf = await db.copyFileToBuffer(snapPath);
        await savePersistedFileToIDB({
          ...meta,
          virtualPath: canonicalKey,
          name: `${meta.tableName}.parquet`,
          format: "parquet",
          size: snapBuf.byteLength,
          buffer: snapBuf.buffer,
        });
        await cleanupStaleTableRecords(canonicalKey);
      } catch (snapErr) {
        console.warn("[DuckDB] Failed to snapshot merged table to IndexedDB:", snapErr);
        await savePersistedFileToIDB({ ...meta, buffer: persistedBuffer });
      } finally {
        try {
          if (typeof db.dropFile === "function") await db.dropFile(snapPath);
        } catch {}
      }
    } else {
      await savePersistedFileToIDB({
        ...meta,
        buffer: persistedBuffer,
      });
      await cleanupStaleTableRecords(meta.virtualPath);
    }
  }

  return meta;
}

/**
 * Truncates a DuckDB table (if it exists) and removes its persisted IndexedDB snapshot.
 */
export async function clearDuckDBTable({
  tableName,
  database = "default",
  storageMode = "memory",
  dbName = "livy_local.duckdb",
} = {}) {
  const safeTable = sanitizeDuckDBIdentifier(tableName || "");
  if (!safeTable) return false;
  const cleanSchema = String(database || "").trim();
  const targetSchema = cleanSchema && cleanSchema !== "memory" ? cleanSchema : "default";
  const safeSchema = targetSchema.replace(/"/g, '""');

  const db = await initDuckDB({ storageMode, dbName });
  const conn = await db.connect();
  try {
    const existsRes = await conn.query(
      `SELECT COUNT(*) AS cnt FROM information_schema.tables WHERE table_schema = '${targetSchema.replace(/'/g, "''")}' AND table_name = '${safeTable.replace(/'/g, "''")}'`
    );
    const exists = Number(existsRes.toArray()[0]?.cnt ?? 0) > 0;
    if (exists) {
      await conn.query(`TRUNCATE TABLE "${safeSchema}"."${safeTable}"`);
    }
  } finally {
    await conn.close();
  }

  for (const [key, meta] of mountedFiles.entries()) {
    if (
      meta?.tableName === safeTable &&
      (meta?.database || "default") === targetSchema
    ) {
      mountedFiles.delete(key);
    }
  }

  const persisted = await getAllPersistedFilesFromIDB();
  for (const rec of persisted) {
    if (
      rec.virtualPath === `${targetSchema}.${safeTable}` ||
      (rec.tableName === safeTable && (rec.database || "default") === targetSchema)
    ) {
      await deletePersistedFileFromIDB(rec.virtualPath);
    }
  }

  return true;
}

/**
 * Materializes query result rows (e.g. from Spark or Doris) into a local DuckDB table.
 */
export async function materializeRowsInDuckDB({
  tableName = "imported_result",
  rows = [],
  storageMode = "memory",
  dbName = "livy_local.duckdb",
} = {}) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error("No rows available to load into DuckDB.");
  }
  const db = await initDuckDB({ storageMode, dbName });
  const safeTable = sanitizeDuckDBIdentifier(tableName);
  const tempJsonName = `__import_${safeTable}_${Date.now()}.json`;

  await db.registerFileText(tempJsonName, JSON.stringify(rows));
  const conn = await db.connect();
  try {
    await conn.query(
      `CREATE OR REPLACE TABLE "${safeTable}" AS SELECT * FROM read_json_auto('${tempJsonName.replace(/'/g, "''")}')`
    );
  } finally {
    await conn.close();
  }

  return {
    tableName: safeTable,
    rowCount: rows.length,
  };
}

export function listMountedDuckDBFiles() {
  return Array.from(mountedFiles.values());
}

export async function hydrateDuckDBFilesMetadata() {
  const persisted = await getAllPersistedFilesFromIDB();
  for (const rec of persisted) {
    if (!mountedFiles.has(rec.virtualPath)) {
      mountedFiles.set(rec.virtualPath, {
        virtualPath: rec.virtualPath,
        name: rec.name,
        format: rec.format,
        size: rec.size,
        tableName: rec.tableName,
        registeredTables: rec.registeredTables || (rec.tableName ? [rec.tableName] : []),
        registeredAt: rec.registeredAt,
      });
    }
  }
  return listMountedDuckDBFiles();
}

export async function unmountDuckDBFile(virtualPath) {
  mountedFiles.delete(virtualPath);
  await deletePersistedFileFromIDB(virtualPath);
  if (dbInstance && typeof dbInstance.dropFile === "function") {
    try {
      await dbInstance.dropFile(virtualPath);
    } catch {
      // ignore if file was not in virtual FS
    }
  }
}
