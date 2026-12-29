import { createContext, useContext, useState, useCallback, useEffect, useRef } from "react";
import { useLivy } from "./LivyContext";
import { SESSION_STATES, DATA_SOURCE_TYPES } from "../utils/constants";
import * as livyApi from "../services/livyApi";
import * as dorisApi from "../services/dorisApi";

const SchemaContext = createContext(null);

export function SchemaProvider({ children }) {
  const { sessionId, sessionState, activeHost, isServerReachable } = useLivy();
  const [databases, setDatabases] = useState([]);
  const [tables, setTables] = useState({});
  const [columns, setColumns] = useState({});
  const [loading, setLoading] = useState({});
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  const isDoris = activeHost?.type === DATA_SOURCE_TYPES.DORIS;
  const isDuckDB = activeHost?.type === DATA_SOURCE_TYPES.DUCKDB;
  const isSpark = !isDoris && !isDuckDB;

  const isReady = isDuckDB
    ? isServerReachable !== false
    : isDoris
    ? isServerReachable !== false
    : sessionState === SESSION_STATES.IDLE && sessionId !== null;

  const tablesRef = useRef(tables);
  tablesRef.current = tables;
  const columnsRef = useRef(columns);
  columnsRef.current = columns;
  const loadingRef = useRef(loading);
  loadingRef.current = loading;

  const inFlightRef = useRef(new Set());

  const loadDatabases = useCallback(async () => {
    if (!isReady) return;
    if (inFlightRef.current.has("_dbs")) return;
    inFlightRef.current.add("_dbs");
    setLoading((p) => ({ ...p, _dbs: true }));
    try {
      if (isDuckDB) {
        const duckdbApi = await import("../services/duckdbApi");
        const dbs = await duckdbApi.getDuckDBDatabases(activeHost);
        setDatabases(dbs);
      } else if (isDoris) {
        const dbs = await dorisApi.getDorisDatabases(activeHost);
        setDatabases(dbs);
      } else {
        const rows = await livyApi.runSql(sessionId, "SHOW DATABASES");
        const dbNames = rows.map(
          (r) => r.databaseName || r.namespace || Object.values(r)[0]
        );
        setDatabases(dbNames);
      }
    } catch (err) {
      console.error("[SchemaContext] Error loading databases:", err);
    } finally {
      inFlightRef.current.delete("_dbs");
      setLoading((p) => ({ ...p, _dbs: false }));
    }
  }, [sessionId, isReady, isDoris, isDuckDB, activeHost]);

  const loadTables = useCallback(async (db, force = false) => {
    if (!isReady) return;
    if (!force && (tablesRef.current[db] || loadingRef.current[db] || inFlightRef.current.has(`db:${db}`))) return;
    inFlightRef.current.add(`db:${db}`);
    setLoading((p) => ({ ...p, [db]: true }));
    try {
      if (isDuckDB) {
        const duckdbApi = await import("../services/duckdbApi");
        const tbls = await duckdbApi.getDuckDBTables(db, activeHost);
        setTables((p) => ({ ...p, [db]: tbls }));
      } else if (isDoris) {
        const tbls = await dorisApi.getDorisTables(db, activeHost);
        setTables((p) => ({ ...p, [db]: tbls }));
      } else {
        const rows = await livyApi.runSql(
          sessionId,
          `SHOW TABLES IN \`${db}\``
        );
        const tableNames = rows
          .map(
            (r) =>
              r.tableName || Object.values(r)[1] || Object.values(r)[0]
          )
          .filter((name) => name && name.trim() !== "");
        setTables((p) => ({ ...p, [db]: tableNames }));
      }
    } catch (err) {
      console.error(`[SchemaContext] Error loading tables for ${db}:`, err);
      setTables((p) => ({ ...p, [db]: [] }));
    } finally {
      inFlightRef.current.delete(`db:${db}`);
      setLoading((p) => ({ ...p, [db]: false }));
    }
  }, [sessionId, isReady, isDoris, isDuckDB, activeHost]);

  const loadColumns = useCallback(async (db, table, force = false) => {
    const key = `${db}.${table}`;
    if (!isReady) return;
    if (!force && (columnsRef.current[key] || loadingRef.current[key] || inFlightRef.current.has(`col:${key}`))) return;
    inFlightRef.current.add(`col:${key}`);
    setLoading((p) => ({ ...p, [key]: true }));
    try {
      if (isDuckDB) {
        const duckdbApi = await import("../services/duckdbApi");
        const cols = await duckdbApi.getDuckDBColumns(db, table, activeHost);
        setColumns((p) => ({ ...p, [key]: cols }));
      } else if (isDoris) {
        const cols = await dorisApi.getDorisColumns(db, table, activeHost);
        setColumns((p) => ({ ...p, [key]: cols }));
      } else {
        const rows = await livyApi.runSql(
          sessionId,
          `DESCRIBE \`${db}\`.\`${table}\``
        );
        const cols = rows
          .filter((r) => {
            const name = r.col_name || Object.values(r)[0];
            return name && !name.startsWith("#") && name.trim() !== "";
          })
          .map((r) => ({
            name: r.col_name || Object.values(r)[0],
            type: r.data_type || Object.values(r)[1] || "",
          }));
        setColumns((p) => ({ ...p, [key]: cols }));
      }
    } catch (err) {
      console.error(`[SchemaContext] Error loading columns for ${key}:`, err);
      setColumns((p) => ({ ...p, [key]: [] }));
    } finally {
      inFlightRef.current.delete(`col:${key}`);
      setLoading((p) => ({ ...p, [key]: false }));
    }
  }, [sessionId, isReady, isDoris, isDuckDB, activeHost]);

  const refreshDatabase = useCallback((db) => {
    return loadTables(db, true);
  }, [loadTables]);

  const refreshTable = useCallback((db, table) => {
    return loadColumns(db, table, true);
  }, [loadColumns]);

  const clearSchema = useCallback(() => {
    inFlightRef.current.clear();
    setDatabases([]);
    setTables({});
    setColumns({});
    setLoading({});
  }, []);

  const refreshSchema = useCallback(async () => {
    console.log('[SchemaContext] refreshSchema called');
    inFlightRef.current.clear();
    const openDbs = Object.keys(tablesRef.current);
    const openTableKeys = Object.keys(columnsRef.current);

    await loadDatabases();
    if (openDbs.length > 0) {
      await Promise.allSettled(openDbs.map((db) => loadTables(db, true)));
    }
    if (openTableKeys.length > 0) {
      await Promise.allSettled(
        openTableKeys.map((key) => {
          const [db, table] = key.split(".");
          return db && table ? loadColumns(db, table, true) : Promise.resolve();
        })
      );
    }
    setRefreshTrigger((prev) => prev + 1);
  }, [loadDatabases, loadTables, loadColumns]);

  // Auto-load databases when session becomes ready or active host changes
  useEffect(() => {
    if (isReady) {
      loadDatabases();
    } else {
      clearSchema();
    }
  }, [isReady, sessionId, activeHost?.id, activeHost?.url, loadDatabases, clearSchema]);

  const value = {
    isReady,
    databases,
    tables,
    columns,
    loading,
    loadDatabases,
    loadTables,
    loadColumns,
    refreshDatabase,
    refreshTable,
    clearSchema,
    refreshSchema,
    refreshTrigger,
  };

  return <SchemaContext.Provider value={value}>{children}</SchemaContext.Provider>;
}

export function useSchema() {
  const ctx = useContext(SchemaContext);
  if (!ctx) throw new Error("useSchema must be used within SchemaProvider");
  return ctx;
}
