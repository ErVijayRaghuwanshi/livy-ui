import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import Editor from "@monaco-editor/react";
import {
  Search,
  Database,
  Table,
  BarChart3,
  Info,
  Sparkles,
  Copy,
  Check,
  Loader2,
  AlertCircle,
  Play,
  Layers,
  Eye,
  HardDrive,
  Code2,
  RefreshCw,
} from "lucide-react";
import { useLivy } from "../../context/LivyContext";
import { useSchema } from "../../context/SchemaContext";
import { runDashboardWidgetQuery } from "../../utils/dashboardRunner";
import {
  resolveDuckDBTargetIdentifier,
  getDuckDBDatabases,
  getDuckDBTables,
} from "../../services/duckdbApi";
import { getDorisDatabases, getDorisTables } from "../../services/dorisApi";
import { resolveHostForEngine } from "../../utils/tableCompute";
import {
  ensureStandaloneSqlProviders,
  setSqlDialectOverride,
} from "../../utils/sqlLanguageProviders";
import {
  parseInspectorSources,
  buildSourceExpr,
  buildSchemaQuery,
  buildSampleQuery,
  buildProfileQuery,
  buildMetadataQueries,
  probeRemoteUrl,
  classifyInspectorError,
  buildInspectorCopilotContext,
} from "../../utils/dataInspectorQueries";

const SAMPLE_PARQUET_URL = "https://blobs.duckdb.org/data/taxi_2019_04.parquet";

function formatBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function normalizeSchemaRows(rows = [], engine = "duckdb") {
  return (rows || [])
    .filter((r) => {
      if (!r || typeof r !== "object") return false;
      const first = String(
        r.column_name ?? r.col_name ?? r.Field ?? r.name ?? Object.values(r)[0] ?? ""
      ).trim();
      return first && !first.startsWith("#");
    })
    .map((r) => {
      const name = String(
        r.column_name ?? r.col_name ?? r.Field ?? r.name ?? Object.values(r)[0] ?? ""
      );
      const type = String(
        r.column_type ?? r.data_type ?? r.Type ?? r.type ?? Object.values(r)[1] ?? "unknown"
      );
      const nullable =
        engine === "doris"
          ? String(r.Null ?? r.null ?? "")
          : String(r.null ?? r.nullable ?? "");
      const key = String(r.Key ?? r.key ?? "");
      const comment = String(r.comment ?? r.Comment ?? "");
      return { name, type, nullable, key, comment };
    });
}

function renderCell(val) {
  if (val === null || val === undefined) {
    return <span className="text-(--color-text-muted)/60 italic">null</span>;
  }
  if (typeof val === "object") {
    return <span className="font-mono">{JSON.stringify(val)}</span>;
  }
  return String(val);
}

// Shared per-widget state cache so normal canvas view and maximized modal view
// stay 100% in sync without losing inspected schema, samples, profile, or SQL results.
const inspectorStateCache = new Map();
const inspectorListeners = new Map();

function getCachedState(widgetId) {
  return widgetId ? inspectorStateCache.get(widgetId) || null : null;
}

function patchCachedState(widgetId, patch, sender = null) {
  if (!widgetId) return;
  const next = { ...(inspectorStateCache.get(widgetId) || {}), ...patch };
  inspectorStateCache.set(widgetId, next);
  const subs = inspectorListeners.get(widgetId);
  if (subs) {
    subs.forEach((fn) => {
      if (fn !== sender) fn(next);
    });
  }
}

export default function DataInspectorWidget({
  widget,
  dashboardCompute = null,
}) {
  const { hosts, activeHost, sessionId, sessionState } = useLivy();
  const { databases = [], tables = {} } = useSchema() || {};
  const cfg = widget?.inspectorConfig || {};
  const widgetId = widget?.id || null;
  const configSig = `${cfg.engine || ""}|${cfg.sources || ""}|${cfg.format || ""}|${cfg.targetName || ""}|${Boolean(cfg.unionByName)}`;
  const cached = getCachedState(widgetId);
  const configChanged = Boolean(cached && cached.configSig && cached.configSig !== configSig);

  const resolvedDefaultEngine = (() => {
    const wEng = String(cfg.engine || widget?.compute?.engine || "auto").toLowerCase();
    if (["duckdb", "doris", "spark"].includes(wEng)) return wEng;
    const dEng = String(dashboardCompute?.engine || "auto").toLowerCase();
    if (["duckdb", "doris", "spark"].includes(dEng)) return dEng;
    const hEng = String(activeHost?.type || activeHost?.engine || "duckdb").toLowerCase();
    if (["duckdb", "doris", "spark"].includes(hEng)) return hEng;
    return "duckdb";
  })();

  const initialEngine = !configChanged && cached?.engine ? cached.engine : resolvedDefaultEngine;

  const [engine, setEngine] = useState(initialEngine);
  const [sourceInput, setSourceInput] = useState(
    !configChanged && cached?.sourceInput !== undefined
      ? cached.sourceInput
      : String(cfg.sources || "").trim()
  );
  const [format, setFormat] = useState(
    !configChanged && cached?.format ? cached.format : cfg.format || "auto"
  );
  const [unionByName, setUnionByName] = useState(
    !configChanged && cached?.unionByName !== undefined
      ? cached.unionByName
      : Boolean(cfg.unionByName)
  );
  const [targetName, setTargetName] = useState(
    !configChanged && cached?.targetName !== undefined
      ? cached.targetName
      : String(cfg.targetName || "dashboard.inspected_data")
  );
  const [sampleLimit] = useState(Math.min(500, Math.max(10, Number(cfg.sampleLimit) || 50)));
  const [profileLimit] = useState(Math.max(100, Number(cfg.profileLimit) || 10000));
  const [fullScan, setFullScan] = useState(!configChanged ? cached?.fullScan ?? false : false);

  const [activeTab, setActiveTab] = useState(!configChanged ? cached?.activeTab ?? "schema" : "schema"); // schema | sample | profile | meta | sql
  const [schemaFilter, setSchemaFilter] = useState(!configChanged ? cached?.schemaFilter ?? "" : "");
  const [loading, setLoading] = useState(false);
  const [tabLoading, setTabLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(null); // view | table | null
  const [actionMsg, setActionMsg] = useState(!configChanged ? cached?.actionMsg ?? null : null);
  const [errorInfo, setErrorInfo] = useState(!configChanged ? cached?.errorInfo ?? null : null); // { message, hint, kind }
  const [probeInfo, setProbeInfo] = useState(!configChanged ? cached?.probeInfo ?? null : null);
  const [copiedSql, setCopiedSql] = useState(false);

  const [schemaRows, setSchemaRows] = useState(!configChanged ? cached?.schemaRows ?? [] : []);
  const [fetchedTables, setFetchedTables] = useState([]);
  const [tablesLoading, setTablesLoading] = useState(false);
  const [tablesRefreshTick, setTablesRefreshTick] = useState(0);
  const [sampleData, setSampleData] = useState(
    !configChanged ? cached?.sampleData ?? { fields: [], rows: [] } : { fields: [], rows: [] }
  );
  const [profileData, setProfileData] = useState(
    !configChanged ? cached?.profileData ?? { fields: [], rows: [] } : { fields: [], rows: [] }
  );
  const [metaSections, setMetaSections] = useState(!configChanged ? cached?.metaSections ?? [] : []); // [{ id, label, fields, rows, error }]
  const [customSql, setCustomSql] = useState(!configChanged ? cached?.customSql ?? "" : "");
  const [sqlResult, setSqlResult] = useState(
    !configChanged
      ? cached?.sqlResult ?? { fields: [], rows: [], elapsedMs: null, rowCount: 0 }
      : { fields: [], rows: [], elapsedMs: null, rowCount: 0 }
  );
  const [sqlRunning, setSqlRunning] = useState(false);
  const [materializedRef, setMaterializedRef] = useState(!configChanged ? cached?.materializedRef ?? "" : "");

  const isSyncingFromPeerRef = useRef(false);
  const listenerRef = useRef(null);
  const prevConfigSigRef = useRef(configSig);

  // Sync live card state when widget.inspectorConfig changes via Edit Dashboard Widget modal
  useEffect(() => {
    if (prevConfigSigRef.current === configSig) return;
    prevConfigSigRef.current = configSig;
    const wEng = String(cfg.engine || widget?.compute?.engine || "auto").toLowerCase();
    const nextEngine = ["duckdb", "doris", "spark"].includes(wEng) ? wEng : engine;
    setEngine(nextEngine);
    setSourceInput(String(cfg.sources || "").trim());
    setFormat(cfg.format || "auto");
    setUnionByName(Boolean(cfg.unionByName));
    setTargetName(String(cfg.targetName || "dashboard.inspected_data"));
    setActiveTab("schema");
    setSchemaRows([]);
    setSampleData({ fields: [], rows: [] });
    setProfileData({ fields: [], rows: [] });
    setMetaSections([]);
    setCustomSql("");
    setSqlResult({ fields: [], rows: [], elapsedMs: null, rowCount: 0 });
    setMaterializedRef("");
    setErrorInfo(null);
    setProbeInfo(null);
    setActionMsg(null);
  }, [configSig, cfg.engine, cfg.sources, cfg.format, cfg.targetName, cfg.unionByName, widget?.compute?.engine]);

  // Sync changes to shared cache & any sibling mounted instance (e.g. maximized modal)
  useEffect(() => {
    if (!widgetId) return;
    if (isSyncingFromPeerRef.current) {
      isSyncingFromPeerRef.current = false;
      return;
    }
    patchCachedState(
      widgetId,
      {
        configSig,
        engine,
        sourceInput,
        format,
        unionByName,
        targetName,
        fullScan,
        activeTab,
        schemaFilter,
        actionMsg,
        errorInfo,
        probeInfo,
        schemaRows,
        sampleData,
        profileData,
        metaSections,
        customSql,
        sqlResult,
        materializedRef,
      },
      listenerRef.current
    );
  }, [
    widgetId,
    configSig,
    engine,
    sourceInput,
    format,
    unionByName,
    targetName,
    fullScan,
    activeTab,
    schemaFilter,
    actionMsg,
    errorInfo,
    probeInfo,
    schemaRows,
    sampleData,
    profileData,
    metaSections,
    customSql,
    sqlResult,
    materializedRef,
  ]);

  // Subscribe to updates pushed by sibling mounted instance of the same widgetId
  useEffect(() => {
    if (!widgetId) return;
    const listener = (next) => {
      isSyncingFromPeerRef.current = true;
      if (next.engine !== undefined) setEngine(next.engine);
      if (next.sourceInput !== undefined) setSourceInput(next.sourceInput);
      if (next.format !== undefined) setFormat(next.format);
      if (next.unionByName !== undefined) setUnionByName(next.unionByName);
      if (next.targetName !== undefined) setTargetName(next.targetName);
      if (next.fullScan !== undefined) setFullScan(next.fullScan);
      if (next.activeTab !== undefined) setActiveTab(next.activeTab);
      if (next.schemaFilter !== undefined) setSchemaFilter(next.schemaFilter);
      if (next.actionMsg !== undefined) setActionMsg(next.actionMsg);
      if (next.errorInfo !== undefined) setErrorInfo(next.errorInfo);
      if (next.probeInfo !== undefined) setProbeInfo(next.probeInfo);
      if (next.schemaRows !== undefined) setSchemaRows(next.schemaRows);
      if (next.sampleData !== undefined) setSampleData(next.sampleData);
      if (next.profileData !== undefined) setProfileData(next.profileData);
      if (next.metaSections !== undefined) setMetaSections(next.metaSections);
      if (next.customSql !== undefined) setCustomSql(next.customSql);
      if (next.sqlResult !== undefined) setSqlResult(next.sqlResult);
      if (next.materializedRef !== undefined) setMaterializedRef(next.materializedRef);
    };
    listenerRef.current = listener;
    if (!inspectorListeners.has(widgetId)) {
      inspectorListeners.set(widgetId, new Set());
    }
    inspectorListeners.get(widgetId).add(listener);
    return () => {
      listenerRef.current = null;
      const set = inspectorListeners.get(widgetId);
      if (set) {
        set.delete(listener);
        if (set.size === 0) inspectorListeners.delete(widgetId);
      }
    };
  }, [widgetId]);

  const parsed = useMemo(
    () => parseInspectorSources(sourceInput, format),
    [sourceInput, format]
  );

  // Actively discover tables for the selected engine (SchemaContext alone may be
  // empty or pointing at a different engine than the Inspector dropdown).
  useEffect(() => {
    let active = true;
    const loadTables = async () => {
      setTablesLoading(true);
      try {
        const list = [];
        if (engine === "duckdb") {
          const duckHost = resolveHostForEngine("duckdb", hosts, null) || {};
          const dbs = await getDuckDBDatabases(duckHost);
          for (const db of dbs || []) {
            const tbls = await getDuckDBTables(db, duckHost);
            for (const t of tbls || []) {
              const tName = typeof t === "string" ? t : t?.name || "";
              if (tName) list.push(db ? `${db}.${tName}` : tName);
            }
          }
        } else if (engine === "doris") {
          const dorisHost = resolveHostForEngine("doris", hosts, null) || {};
          if (dorisHost?.url) {
            const dbs = await getDorisDatabases(dorisHost);
            for (const db of (dbs || []).slice(0, 10)) {
              const tbls = await getDorisTables(db, dorisHost);
              for (const t of tbls || []) {
                const tName = typeof t === "string" ? t : t?.name || "";
                if (tName) list.push(db ? `${db}.${tName}` : tName);
              }
            }
          }
        }
        if (active) {
          setFetchedTables(Array.from(new Set(list)).sort());
        }
      } catch {
        if (active) setFetchedTables([]);
      } finally {
        if (active) setTablesLoading(false);
      }
    };
    loadTables();
    const onDuckChanged = () => {
      if (engine === "duckdb") loadTables();
    };
    window.addEventListener("livy-duckdb-tables-changed", onDuckChanged);
    return () => {
      active = false;
      window.removeEventListener("livy-duckdb-tables-changed", onDuckChanged);
    };
  }, [engine, hosts, activeHost?.id, tablesRefreshTick]);

  const availableTables = useMemo(() => {
    const out = new Set(fetchedTables);
    for (const db of databases) {
      const dbName = typeof db === "string" ? db : db?.name || "";
      const tbls = tables?.[dbName] || [];
      for (const t of tbls) {
        const tName = typeof t === "string" ? t : t?.name || "";
        if (tName) out.add(dbName ? `${dbName}.${tName}` : tName);
      }
    }
    return Array.from(out).sort();
  }, [fetchedTables, databases, tables]);

  const execSql = useCallback(
    async (sql) => {
      return runDashboardWidgetQuery({
        widget: {
          id: `${widget?.id || "inspector"}_${Date.now()}`,
          type: "table",
          sql,
          compute: {
            engine,
            hostId:
              engine === widget?.compute?.engine
                ? widget?.compute?.hostId || null
                : engine === dashboardCompute?.engine
                ? dashboardCompute?.hostId || null
                : null,
            database: widget?.compute?.database || dashboardCompute?.database || "",
          },
        },
        parameters: {},
        timeRange: { preset: "all", from: null, to: null },
        dashboardCompute: { engine, overrideWidgets: true, hostId: null, database: "" },
        hosts,
        activeHost,
        sessionId,
        sessionState,
      });
    },
    [widget?.id, widget?.compute, dashboardCompute, engine, hosts, activeHost, sessionId, sessionState]
  );

  const handleInspect = async (overrideSource = null) => {
    const activeParsed =
      typeof overrideSource === "string"
        ? parseInspectorSources(overrideSource, format)
        : parsed;
    if (activeParsed.sources.length === 0) return;
    setLoading(true);
    setErrorInfo(null);
    setProbeInfo(null);
    setActionMsg(null);
    setSampleData({ fields: [], rows: [] });
    setProfileData({ fields: [], rows: [] });
    setMetaSections([]);
    setMaterializedRef("");
    setActiveTab("schema");

    let latestProbe = null;
    if (engine === "duckdb" && activeParsed.hasUrls) {
      latestProbe = await probeRemoteUrl(activeParsed.primaryTarget);
      setProbeInfo(latestProbe);
      if (latestProbe && !latestProbe.ok && latestProbe.status !== 0) {
        setSchemaRows([]);
        setErrorInfo(
          classifyInspectorError(
            new Error(latestProbe.error || `HTTP ${latestProbe.status}`),
            engine,
            latestProbe
          )
        );
        setLoading(false);
        return;
      }
    }

    try {
      const schemaSql = buildSchemaQuery({
        engine,
        sources: activeParsed.sources,
        format: activeParsed.format,
        unionByName,
      });
      const res = await execSql(schemaSql);
      const norm = normalizeSchemaRows(res?.rows || [], engine);
      setSchemaRows(norm);
    } catch (err) {
      setSchemaRows([]);
      setErrorInfo(classifyInspectorError(err, engine, latestProbe));
    } finally {
      setLoading(false);
    }
  };

  const loadSample = useCallback(async () => {
    if (parsed.sources.length === 0) return;
    setTabLoading(true);
    setErrorInfo(null);
    try {
      const sql = buildSampleQuery({
        engine,
        sources: parsed.sources,
        format: parsed.format,
        unionByName,
        limit: sampleLimit,
      });
      const res = await execSql(sql);
      setSampleData({
        fields: res?.fields || [],
        rows: Array.isArray(res?.rows) ? res.rows : [],
      });
    } catch (err) {
      setErrorInfo(classifyInspectorError(err, engine));
    } finally {
      setTabLoading(false);
    }
  }, [parsed, engine, unionByName, sampleLimit, execSql]);

  const loadProfile = useCallback(
    async (forceFull = fullScan) => {
      if (parsed.sources.length === 0) return;
      setTabLoading(true);
      setErrorInfo(null);
      try {
        const sql = buildProfileQuery({
          engine,
          sources: parsed.sources,
          format: parsed.format,
          unionByName,
          columns: schemaRows,
          sampleLimit: profileLimit,
          fullScan: forceFull,
          maxCols: 25,
        });
        if (!sql) {
          setProfileData({ fields: [], rows: [] });
          return;
        }
        const res = await execSql(sql);
        setProfileData({
          fields: res?.fields || [],
          rows: Array.isArray(res?.rows) ? res.rows : [],
        });
      } catch (err) {
        setErrorInfo(classifyInspectorError(err, engine));
      } finally {
        setTabLoading(false);
      }
    },
    [parsed, engine, unionByName, schemaRows, profileLimit, fullScan, execSql]
  );

  const loadMetadata = useCallback(async () => {
    if (parsed.sources.length === 0) return;
    setTabLoading(true);
    setErrorInfo(null);
    try {
      const queries = buildMetadataQueries({
        engine,
        sources: parsed.sources,
        format: parsed.format,
      });
      const results = [];
      for (const q of queries) {
        try {
          const res = await execSql(q.sql);
          results.push({
            id: q.id,
            label: q.label,
            fields: res?.fields || [],
            rows: Array.isArray(res?.rows) ? res.rows : [],
            error: null,
          });
        } catch (err) {
          results.push({
            id: q.id,
            label: q.label,
            fields: [],
            rows: [],
            error: err?.message || "Failed",
          });
        }
      }
      setMetaSections(results);
    } finally {
      setTabLoading(false);
    }
  }, [parsed, engine, execSql]);

  const handleRunCustomSql = useCallback(async () => {
    const raw = customSql.trim();
    if (!raw) return;
    setSqlRunning(true);
    setErrorInfo(null);
    const start = performance.now();
    try {
      const needsHttpfs =
        engine === "duckdb" &&
        /read_(?:parquet|csv_auto|csv|json_auto|json)\s*\(\s*'?https?:/i.test(raw) &&
        !/load\s+httpfs/i.test(raw);
      const effectiveSql = needsHttpfs ? `INSTALL httpfs; LOAD httpfs;\n${raw}` : raw;
      const res = await execSql(effectiveSql);
      const rows = Array.isArray(res?.rows) ? res.rows : [];
      setSqlResult({
        fields: res?.fields || [],
        rows,
        rowCount: res?.rowCount ?? rows.length,
        elapsedMs: Math.round(performance.now() - start),
      });
    } catch (err) {
      setErrorInfo(classifyInspectorError(err, engine));
    } finally {
      setSqlRunning(false);
    }
  }, [customSql, engine, execSql]);

  const runCustomSqlRef = useRef(handleRunCustomSql);
  runCustomSqlRef.current = handleRunCustomSql;

  useEffect(() => {
    if (activeTab !== "sql") return;
    setSqlDialectOverride(engine);
    return () => setSqlDialectOverride(null);
  }, [activeTab, engine]);

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    if (tab === "sql" && !customSql.trim() && parsed.sources.length > 0) {
      const srcExpr = buildSourceExpr({
        engine,
        sources: parsed.sources,
        format: parsed.format,
        unionByName,
      });
      if (srcExpr) {
        setCustomSql(
          engine === "duckdb"
            ? `SELECT * FROM ${srcExpr} LIMIT ${sampleLimit};`
            : `SELECT * FROM ${srcExpr} LIMIT ${sampleLimit}`
        );
      }
      return;
    }
    if (schemaRows.length === 0 && parsed.sources.length === 0) return;
    if (tab === "sample" && sampleData.rows.length === 0 && !tabLoading) loadSample();
    if (tab === "profile" && profileData.rows.length === 0 && !tabLoading) loadProfile(fullScan);
    if (tab === "meta" && metaSections.length === 0 && !tabLoading) loadMetadata();
  };

  const handleCreateDuckDBObject = async (kind) => {
    if (engine !== "duckdb" || parsed.sources.length === 0) return;
    setActionLoading(kind);
    setActionMsg(null);
    setErrorInfo(null);
    try {
      const { schema, table } = resolveDuckDBTargetIdentifier(
        targetName,
        parsed.primaryTarget,
        "dashboard"
      );
      const srcExpr = buildSourceExpr({
        engine: "duckdb",
        sources: parsed.sources,
        format: parsed.format,
        unionByName,
      });
      const safeSchema = schema.replace(/"/g, '""');
      const safeTable = table.replace(/"/g, '""');
      const kw = kind === "view" ? "VIEW" : "TABLE";
      const prefix = parsed.hasUrls ? "INSTALL httpfs; LOAD httpfs;\n" : "";
      const sql = `${prefix}CREATE SCHEMA IF NOT EXISTS "${safeSchema}";\nCREATE OR REPLACE ${kw} "${safeSchema}"."${safeTable}" AS SELECT * FROM ${srcExpr};`;
      await execSql(sql);
      const fullRef = `${schema}.${table}`;
      setMaterializedRef(fullRef);
      window.dispatchEvent(new CustomEvent("livy-duckdb-tables-changed"));
      setActionMsg({
        type: "success",
        text: `${kind === "view" ? "Zero-copy view" : "Materialized table"} ready: ${fullRef}`,
      });
    } catch (err) {
      setErrorInfo(classifyInspectorError(err, engine));
    } finally {
      setActionLoading(null);
    }
  };

  const handleCopySql = () => {
    const srcExpr = buildSourceExpr({
      engine,
      sources: parsed.sources,
      format: parsed.format,
      unionByName,
    });
    if (!srcExpr) return;
    const prefix = engine === "duckdb" && parsed.hasUrls ? "INSTALL httpfs; LOAD httpfs;\n" : "";
    const sql = `${prefix}SELECT * FROM ${srcExpr} LIMIT 100;`;
    navigator.clipboard?.writeText(sql);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 1500);
  };

  const handleDesignWithCopilot = () => {
    const contextText = buildInspectorCopilotContext({
      engine,
      targetLabel: materializedRef || parsed.primaryTarget,
      sources: parsed.sources,
      format: parsed.format,
      schemaRows: schemaRows.map((r) => ({ column_name: r.name, column_type: r.type })),
      sampleRows: sampleData.rows,
      profileRows: profileData.rows,
      materializedName: materializedRef,
    });
    const refLabel = materializedRef || parsed.primaryTarget;
    window.dispatchEvent(
      new CustomEvent("livy-open-copilot-with-context", {
        detail: {
          context: {
            id: `inspector_${widget?.id || "src"}_${Date.now()}`,
            type: "inspector",
            label: `Inspected: ${String(refLabel).slice(0, 28)}`,
            name: refLabel,
            content: contextText,
          },
          prompt: `Design a BI dashboard for \`${refLabel}\` (${engine.toUpperCase()}) using only the verified columns attached above. Use add_dashboard_widgets to add KPI cards, trend/distribution charts, and a detail table.`,
        },
      })
    );
  };

  const filteredSchema = useMemo(() => {
    const q = schemaFilter.trim().toLowerCase();
    if (!q) return schemaRows;
    return schemaRows.filter(
      (r) => r.name.toLowerCase().includes(q) || r.type.toLowerCase().includes(q)
    );
  }, [schemaRows, schemaFilter]);

  return (
    <div className="flex flex-col h-full min-h-[240px] gap-2 text-xs">
      {/* Compact Source Control Strip */}
      <div className="flex flex-col gap-1.5 shrink-0">
        <div className="flex items-start gap-1.5">
          <select
            value={engine}
            onChange={(e) => {
              setEngine(e.target.value);
              setSchemaRows([]);
              setSampleData({ fields: [], rows: [] });
              setProfileData({ fields: [], rows: [] });
              setMetaSections([]);
              setErrorInfo(null);
            }}
            className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-[11px] font-medium text-(--color-text-primary) outline-none cursor-pointer shrink-0"
            title="Engine to inspect with"
          >
            <option value="duckdb">DuckDB</option>
            <option value="doris">Doris</option>
            <option value="spark">Spark</option>
          </select>

          <textarea
            rows={1}
            value={sourceInput}
            onChange={(e) => setSourceInput(e.target.value)}
            placeholder={
              engine === "duckdb"
                ? "Paste 1+ Parquet/CSV/JSON URLs (one per line) or table name (e.g. dashboard.orders)"
                : "Enter schema-qualified table name (e.g. db.orders)"
            }
            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-[11px] font-mono text-(--color-text-primary) outline-none focus:border-(--color-accent) resize-none leading-snug"
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                handleInspect();
              }
            }}
          />

          <button
            type="button"
            onClick={handleInspect}
            disabled={loading || parsed.sources.length === 0}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-(--color-accent) hover:bg-(--color-accent-hover) text-white font-medium text-[11px] cursor-pointer disabled:opacity-45 shrink-0"
          >
            {loading ? <Loader2 size={12} className="animate-spin" /> : <Play size={11} />}
            Inspect
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-(--color-text-muted)">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-1.5 py-0.5 rounded bg-(--color-bg-tertiary) border border-(--color-border) font-mono uppercase">
              {parsed.format}
            </span>
            {parsed.isMultiUrl && (
              <label className="inline-flex items-center gap-1 cursor-pointer select-none text-(--color-text-secondary)">
                <input
                  type="checkbox"
                  checked={unionByName}
                  onChange={(e) => setUnionByName(e.target.checked)}
                  className="accent-indigo-500 cursor-pointer"
                />
                <span>union_by_name</span>
              </label>
            )}
            <div className="inline-flex items-center gap-1">
              <select
                value=""
                disabled={tablesLoading || availableTables.length === 0}
                onChange={(e) => {
                  if (e.target.value) {
                    setSourceInput(e.target.value);
                    setFormat("table");
                  }
                }}
                className="max-w-[200px] px-1.5 py-0.5 rounded bg-(--color-bg-primary) border border-(--color-border) text-[10px] font-mono text-(--color-text-secondary) outline-none cursor-pointer disabled:opacity-60"
                title="Pick a discovered table"
              >
                <option value="">
                  {tablesLoading
                    ? "Loading tables…"
                    : availableTables.length > 0
                    ? `Pick table (${availableTables.length})…`
                    : "No tables found"}
                </option>
                {availableTables.slice(0, 100).map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setTablesRefreshTick((t) => t + 1)}
                disabled={tablesLoading}
                className="p-1 rounded border border-(--color-border) bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) text-(--color-text-muted) hover:text-(--color-text-primary) cursor-pointer disabled:opacity-50"
                title={`Refresh ${engine.toUpperCase()} table list`}
              >
                <RefreshCw size={10} className={tablesLoading ? "animate-spin" : ""} />
              </button>
            </div>
          </div>
          {engine === "duckdb" && parsed.hasUrls && (
            <input
              value={targetName}
              onChange={(e) => setTargetName(e.target.value)}
              placeholder="dashboard.my_data"
              title="Target view or table name in DuckDB"
              className="w-40 px-1.5 py-0.5 rounded bg-(--color-bg-primary) border border-(--color-border) text-[10px] font-mono text-(--color-text-primary) outline-none focus:border-(--color-accent)"
            />
          )}
        </div>
      </div>

      {/* Pre-Flight Diagnostic Pills (Remote DuckDB URLs) */}
      {probeInfo && (
        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono shrink-0">
          <span
            className={`px-1.5 py-0.5 rounded border ${
              probeInfo.ok
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                : probeInfo.corsLikelyBlocked
                ? "bg-amber-500/10 border-amber-500/30 text-amber-300"
                : "bg-rose-500/10 border-rose-500/30 text-rose-300"
            }`}
          >
            {probeInfo.status > 0
              ? `HTTP ${probeInfo.status}`
              : probeInfo.corsLikelyBlocked
              ? "CORS / Network"
              : probeInfo.statusText || "Error"}
          </span>
          {probeInfo.contentLength && (
            <span className="px-1.5 py-0.5 rounded border border-(--color-border) bg-(--color-bg-tertiary) text-(--color-text-secondary)">
              {formatBytes(probeInfo.contentLength)}
            </span>
          )}
          {probeInfo.ok && (
            <span
              className={`px-1.5 py-0.5 rounded border ${
                probeInfo.acceptRanges
                  ? "bg-cyan-500/10 border-cyan-500/30 text-cyan-300"
                  : "bg-amber-500/10 border-amber-500/30 text-amber-300"
              }`}
              title={
                probeInfo.acceptRanges
                  ? "Server supports HTTP Range requests (fast partial Parquet reads)"
                  : "Server did not advertise Accept-Ranges: bytes"
              }
            >
              {probeInfo.acceptRanges ? "Range ✓" : "No Range"}
            </span>
          )}
          {probeInfo.ok && (
            <span className="px-1.5 py-0.5 rounded border border-emerald-500/30 bg-emerald-500/10 text-emerald-300">
              CORS ✓
            </span>
          )}
        </div>
      )}

      {/* Actionable Error Banner + Recovery Actions */}
      {errorInfo && (
        <div className="flex flex-col gap-2 px-2.5 py-2 rounded-lg border border-rose-500/40 bg-rose-500/10 text-[11px] text-rose-200 shrink-0">
          <div className="flex items-start gap-2">
            <AlertCircle size={13} className="text-rose-400 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <div className="font-mono break-words">{errorInfo.message}</div>
              {errorInfo.hint && (
                <div className="text-rose-300/90 text-[10px]">{errorInfo.hint}</div>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 pl-5">
            <button
              type="button"
              onClick={() => handleInspect()}
              className="px-2 py-0.5 rounded border border-rose-400/40 bg-rose-500/15 hover:bg-rose-500/25 text-rose-100 text-[10px] font-medium cursor-pointer"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => {
                setSourceInput(SAMPLE_PARQUET_URL);
                setFormat("parquet");
                setEngine("duckdb");
                handleInspect(SAMPLE_PARQUET_URL);
              }}
              className="px-2 py-0.5 rounded border border-indigo-400/40 bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-200 text-[10px] font-medium cursor-pointer"
            >
              Try Sample Parquet
            </button>
            {availableTables.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSourceInput(availableTables[0]);
                  setFormat("table");
                  handleInspect(availableTables[0]);
                }}
                className="px-2 py-0.5 rounded border border-(--color-border) bg-(--color-bg-secondary) hover:bg-(--color-bg-tertiary) text-(--color-text-primary) text-[10px] cursor-pointer"
              >
                Inspect Local Table
              </button>
            )}
          </div>
        </div>
      )}

      {actionMsg && (
        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-[11px] text-emerald-300 shrink-0">
          <Check size={12} />
          <span className="font-mono truncate">{actionMsg.text}</span>
        </div>
      )}

      {/* Tab Header */}
      {schemaRows.length > 0 && (
        <>
          <div className="flex items-center justify-between gap-2 border-b border-(--color-border) shrink-0">
            <div className="flex items-center gap-1">
              {[
                { id: "schema", label: `Schema (${schemaRows.length})`, icon: Layers },
                { id: "sample", label: "Sample", icon: Table },
                { id: "profile", label: "Profile", icon: BarChart3 },
                { id: "meta", label: parsed.format === "parquet" ? "Parquet Meta" : "Metadata", icon: Info },
                { id: "sql", label: "SQL", icon: Code2 },
              ].map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleTabChange(t.id)}
                    className={`inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium border-b-2 -mb-px cursor-pointer transition-colors ${
                      active
                        ? "border-(--color-accent) text-(--color-text-primary)"
                        : "border-transparent text-(--color-text-muted) hover:text-(--color-text-primary)"
                    }`}
                  >
                    <Icon size={11} />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            {activeTab === "schema" && (
              <div className="relative">
                <Search size={10} className="absolute left-2 top-1/2 -translate-y-1/2 text-(--color-text-muted)" />
                <input
                  value={schemaFilter}
                  onChange={(e) => setSchemaFilter(e.target.value)}
                  placeholder="Filter columns…"
                  className="w-32 pl-6 pr-2 py-0.5 rounded bg-(--color-bg-primary) border border-(--color-border) text-[10px] text-(--color-text-primary) outline-none"
                />
              </div>
            )}

            {activeTab === "profile" && (
              <button
                type="button"
                onClick={() => {
                  const nextFull = !fullScan;
                  setFullScan(nextFull);
                  loadProfile(nextFull);
                }}
                disabled={tabLoading}
                className="px-2 py-0.5 mb-1 rounded border border-(--color-border) bg-(--color-bg-primary) text-[10px] text-(--color-text-secondary) hover:text-(--color-text-primary) cursor-pointer"
                title="Toggle between bounded sample profiling and full table scan"
              >
                {fullScan ? "Mode: Full Scan" : `Mode: Sample (${profileLimit.toLocaleString()})`}
              </button>
            )}
          </div>

          {/* Tab Body */}
          <div className="flex-1 min-h-0 overflow-auto rounded-lg border border-(--color-border)/70 bg-(--color-bg-primary)/50">
            {tabLoading ? (
              <div className="flex items-center justify-center h-full min-h-[100px] gap-2 text-(--color-text-muted)">
                <Loader2 size={14} className="animate-spin text-(--color-accent)" />
                <span>Querying {engine.toUpperCase()}…</span>
              </div>
            ) : activeTab === "schema" ? (
              <table className="w-full text-left border-collapse text-[11px]">
                <thead className="sticky top-0 bg-(--color-bg-secondary) border-b border-(--color-border) text-[10px] uppercase text-(--color-text-muted)">
                  <tr>
                    <th className="px-2.5 py-1.5 font-semibold">Column</th>
                    <th className="px-2.5 py-1.5 font-semibold">Type</th>
                    {engine !== "spark" && <th className="px-2.5 py-1.5 font-semibold">Nullable</th>}
                    {engine === "doris" && <th className="px-2.5 py-1.5 font-semibold">Key</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-(--color-border)/40">
                  {filteredSchema.map((col, idx) => (
                    <tr key={`${col.name}_${idx}`} className="hover:bg-(--color-bg-tertiary)/30">
                      <td className="px-2.5 py-1 font-mono text-(--color-text-primary)">{col.name}</td>
                      <td className="px-2.5 py-1 font-mono text-indigo-300">{col.type}</td>
                      {engine !== "spark" && (
                        <td className="px-2.5 py-1 font-mono text-(--color-text-muted)">{col.nullable || "—"}</td>
                      )}
                      {engine === "doris" && (
                        <td className="px-2.5 py-1 font-mono text-amber-300">{col.key || "—"}</td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : activeTab === "sample" ? (
              sampleData.rows.length === 0 ? (
                <div className="flex items-center justify-center h-full min-h-[100px] text-(--color-text-muted)">
                  No sample rows returned.
                </div>
              ) : (
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="sticky top-0 bg-(--color-bg-secondary) border-b border-(--color-border) text-[10px] font-mono text-(--color-text-muted)">
                    <tr>
                      {sampleData.fields.map((f) => (
                        <th key={f.name} className="px-2 py-1.5 font-semibold whitespace-nowrap">
                          {f.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-(--color-border)/40">
                    {sampleData.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-(--color-bg-tertiary)/30">
                        {sampleData.fields.map((f) => (
                          <td key={f.name} className="px-2 py-1 whitespace-nowrap max-w-[220px] truncate">
                            {renderCell(row[f.name])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )
            ) : activeTab === "profile" ? (
              profileData.rows.length === 0 ? (
                <div className="flex items-center justify-center h-full min-h-[100px] text-(--color-text-muted)">
                  No profile rows available.
                </div>
              ) : (
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="sticky top-0 bg-(--color-bg-secondary) border-b border-(--color-border) text-[10px] font-mono text-(--color-text-muted)">
                    <tr>
                      {profileData.fields.map((f) => (
                        <th key={f.name} className="px-2 py-1.5 font-semibold whitespace-nowrap">
                          {f.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-(--color-border)/40">
                    {profileData.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-(--color-bg-tertiary)/30">
                        {profileData.fields.map((f) => (
                          <td key={f.name} className="px-2 py-1 whitespace-nowrap max-w-[200px] truncate font-mono">
                            {renderCell(row[f.name])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )
            ) : activeTab === "sql" ? (
              <div className="flex flex-col h-full min-h-[200px] p-2 gap-2">
                <div className="flex flex-col gap-1.5 shrink-0">
                  <div
                    className="h-32 min-h-[96px] max-h-[360px] resize-y overflow-hidden rounded-lg border border-(--color-border) bg-(--color-bg-secondary)"
                    title="Press ⌘+Enter / Ctrl+Enter to run SQL"
                  >
                    <Editor
                      height="100%"
                      language="sql"
                      theme={
                        typeof document !== "undefined" &&
                        document.documentElement.classList.contains("light")
                          ? "light"
                          : "vs-dark"
                      }
                      value={customSql}
                      onChange={(val) => setCustomSql(val ?? "")}
                      beforeMount={(monaco) => {
                        ensureStandaloneSqlProviders(monaco);
                      }}
                      onMount={(editor, monaco) => {
                        editor.addCommand(
                          monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter,
                          () => {
                            runCustomSqlRef.current?.();
                          }
                        );
                      }}
                      options={{
                        minimap: { enabled: false },
                        fontSize: 12,
                        lineNumbers: "on",
                        wordWrap: "on",
                        tabSize: 2,
                        scrollBeyondLastLine: false,
                        automaticLayout: true,
                        padding: { top: 8, bottom: 8 },
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px] text-(--color-text-muted)">
                    <div className="flex items-center gap-2">
                      {sqlResult.elapsedMs !== null && (
                        <span className="font-mono">
                          {sqlResult.rowCount.toLocaleString()} row{sqlResult.rowCount === 1 ? "" : "s"} • {sqlResult.elapsedMs}ms
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleRunCustomSql}
                      disabled={sqlRunning || !customSql.trim()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-[11px] cursor-pointer disabled:opacity-45"
                    >
                      {sqlRunning ? <Loader2 size={11} className="animate-spin" /> : <Play size={10} />}
                      Run SQL
                    </button>
                  </div>
                </div>

                {sqlResult.fields.length > 0 && (
                  <div className="flex-1 min-h-0 overflow-auto rounded border border-(--color-border)/60">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead className="sticky top-0 bg-(--color-bg-secondary) border-b border-(--color-border) text-[10px] font-mono text-(--color-text-muted)">
                        <tr>
                          {sqlResult.fields.map((f) => (
                            <th key={f.name} className="px-2 py-1.5 font-semibold whitespace-nowrap">
                              {f.name}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-(--color-border)/40">
                        {sqlResult.rows.map((row, rIdx) => (
                          <tr key={rIdx} className="hover:bg-(--color-bg-tertiary)/30">
                            {sqlResult.fields.map((f) => (
                              <td key={f.name} className="px-2 py-1 whitespace-nowrap max-w-[240px] truncate font-mono">
                                {renderCell(row[f.name])}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-2.5 space-y-3">
                {metaSections.map((sec) => (
                  <div key={sec.id} className="space-y-1">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-(--color-text-muted)">
                      {sec.label}
                    </div>
                    {sec.error ? (
                      <div className="text-[10px] text-amber-300/90 font-mono">{sec.error}</div>
                    ) : sec.rows.length === 0 ? (
                      <div className="text-[10px] text-(--color-text-muted)">No rows.</div>
                    ) : (
                      <div className="overflow-auto rounded border border-(--color-border)/60">
                        <table className="w-full text-left border-collapse text-[10px] font-mono">
                          <thead className="bg-(--color-bg-secondary) border-b border-(--color-border)">
                            <tr>
                              {sec.fields.map((f) => (
                                <th key={f.name} className="px-2 py-1 whitespace-nowrap">
                                  {f.name}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-(--color-border)/40">
                            {sec.rows.slice(0, 30).map((row, idx) => (
                              <tr key={idx}>
                                {sec.fields.map((f) => (
                                  <td key={f.name} className="px-2 py-1 whitespace-pre-wrap max-w-[360px]">
                                    {/size/i.test(f.name) && Number(row[f.name]) > 1024
                                      ? formatBytes(row[f.name])
                                      : renderCell(row[f.name])}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Dashboard Design Bridge Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 shrink-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              {engine === "duckdb" && parsed.hasUrls && (
                <>
                  <button
                    type="button"
                    disabled={Boolean(actionLoading)}
                    onClick={() => handleCreateDuckDBObject("view")}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 text-[11px] font-medium cursor-pointer disabled:opacity-50"
                    title="Create a zero-copy DuckDB VIEW pointing directly at the remote URL(s)"
                  >
                    {actionLoading === "view" ? <Loader2 size={11} className="animate-spin" /> : <Eye size={11} />}
                    Create View
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(actionLoading)}
                    onClick={() => handleCreateDuckDBObject("table")}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-(--color-border) bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) text-(--color-text-primary) text-[11px] font-medium cursor-pointer disabled:opacity-50"
                    title="Materialize into a local DuckDB table for fast repeated queries"
                  >
                    {actionLoading === "table" ? <Loader2 size={11} className="animate-spin" /> : <HardDrive size={11} />}
                    Materialize
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleCopySql}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-(--color-border) bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) text-(--color-text-secondary) hover:text-(--color-text-primary) text-[11px] cursor-pointer"
              >
                {copiedSql ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                {copiedSql ? "Copied" : "Copy SQL"}
              </button>
            </div>

            <button
              type="button"
              onClick={handleDesignWithCopilot}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-[11px] font-medium cursor-pointer shadow-xs"
              title="Open AI Copilot with the verified schema & source attached"
            >
              <Sparkles size={11} />
              Design with Copilot
            </button>
          </div>
        </>
      )}

      {/* Empty State */}
      {schemaRows.length === 0 && !loading && !errorInfo && (
        <div className="flex-1 flex flex-col items-center justify-center gap-2 text-center p-4 rounded-lg border border-dashed border-(--color-border) text-(--color-text-muted)">
          <Database size={20} className="text-indigo-400/80" />
          <div className="text-xs font-medium text-(--color-text-secondary)">
            Universal Data Inspector
          </div>
          <p className="text-[11px] max-w-sm">
            Inspect remote <strong>Parquet / CSV / JSON URLs</strong> in DuckDB (zero full download), or explore <strong>Apache Doris</strong> &amp; <strong>Apache Spark</strong> tables before designing your dashboard.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => {
                setEngine("duckdb");
                setSourceInput(SAMPLE_PARQUET_URL);
                setFormat("parquet");
                handleInspect(SAMPLE_PARQUET_URL);
              }}
              className="px-2.5 py-1 rounded-lg border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 text-[10px] font-medium cursor-pointer"
            >
              Try Sample Taxi Parquet
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
