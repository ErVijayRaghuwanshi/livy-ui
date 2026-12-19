import { useCallback, useEffect, useRef, useState } from "react";
import {
  Globe,
  Database,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Clock,
} from "lucide-react";
import * as duckdbApi from "../../services/duckdbApi";
import { sanitizeDuckDBIdentifier } from "../../services/duckdbApi";
import { useLivy } from "../../context/LivyContext";
import { resolveHostForEngine } from "../../utils/tableCompute";
import { DATA_SOURCE_TYPES } from "../../utils/constants";

function inferReader(url = "", format = "auto") {
  const fmt = String(format || "auto").toLowerCase();
  if (fmt === "parquet") return "read_parquet";
  if (fmt === "csv") return "read_csv_auto";
  if (fmt === "json") return "read_json_auto";
  const cleanUrl = String(url || "").split("?")[0].toLowerCase();
  if (cleanUrl.endsWith(".parquet")) return "read_parquet";
  if (cleanUrl.endsWith(".csv") || cleanUrl.endsWith(".tsv")) return "read_csv_auto";
  return "read_json_auto";
}

function buildPaginatedUrls(baseUrl, cfg = {}) {
  const mode = cfg.paginationMode || "none";
  const maxPages = Math.min(20, Math.max(1, Number(cfg.maxPages) || 1));
  if (mode === "none" || maxPages <= 1) return [baseUrl];

  const pageSize = Math.max(1, Number(cfg.pageSize) || 100);
  const pageParam = String(cfg.pageParam || (mode === "skip" ? "skip" : "page")).trim();
  const limitParam = String(cfg.limitParam || (mode === "skip" ? "limit" : "per_page")).trim();

  const urls = [];
  for (let i = 0; i < maxPages; i++) {
    try {
      const u = new URL(baseUrl);
      if (limitParam) u.searchParams.set(limitParam, String(pageSize));
      u.searchParams.set(pageParam, String(mode === "skip" ? i * pageSize : i + 1));
      urls.push(u.toString());
    } catch {
      const sep = baseUrl.includes("?") ? "&" : "?";
      const val = mode === "skip" ? i * pageSize : i + 1;
      const limitPart = limitParam ? `${limitParam}=${pageSize}&` : "";
      urls.push(`${baseUrl}${sep}${limitPart}${pageParam}=${val}`);
    }
  }
  return urls;
}

function formatAge(iso) {
  if (!iso) return "";
  const sec = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (sec < 60) return `${sec}s ago`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  return `${Math.floor(sec / 3600)}h ago`;
}

/**
 * DuckDB HTTPFS Materialized Table Widget.
 * Fetches one or more paginated remote API / file URLs via DuckDB httpfs,
 * optionally unnests a JSON array field, and materializes into a local DuckDB table
 * with a `_synced_at` timestamp and TTL cache check.
 */
export default function HttpfsWidget({
  widget,
  dashboardCompute = null,
  onRunAll,
}) {
  const { hosts } = useLivy();
  const cfg = widget?.httpfsConfig || {};
  const url = String(cfg.url || "").trim();
  const targetTable = sanitizeDuckDBIdentifier(cfg.targetTable || "httpfs_table");
  const format = cfg.format || "auto";
  const cacheTtlSec = Number(cfg.cacheTtlSec) || 0;
  const jsonArrayPath = String(cfg.jsonArrayPath || "").trim().replace(/[^a-zA-Z0-9_]/g, "");
  const paginationMode = cfg.paginationMode || "none";
  const maxPages = Math.min(20, Math.max(1, Number(cfg.maxPages) || 1));
  const autoRun = cfg.autoRunDashboard !== false;

  const [syncing, setSyncing] = useState(false);
  const [status, setStatus] = useState(null);
  const autoSyncedKeyRef = useRef("");

  const duckHost = resolveHostForEngine(
    DATA_SOURCE_TYPES.DUCKDB,
    hosts,
    widget?.compute?.hostId || dashboardCompute?.hostId
  );
  const storageMode = duckHost?.storageMode || "memory";
  const dbName = duckHost?.dbName || "livy_local.duckdb";
  const database =
    (widget?.compute?.database || "").trim() ||
    (dashboardCompute?.database || "").trim() ||
    "dashboard";

  const cacheKey = `livy-httpfs-sync:${targetTable}:${url}:${paginationMode}:${maxPages}:${jsonArrayPath}`;

  const syncTable = useCallback(
    async (force = false) => {
      if (!url) return;
      setSyncing(true);
      try {
        if (!force && cacheTtlSec > 0) {
          try {
            const checkRes = await duckdbApi.executeDuckDBQuery({
              storageMode,
              dbName,
              database,
              sql: `SELECT COUNT(*) AS cnt, MAX(_synced_at) AS last_sync FROM "${targetTable}"`,
            });
            const row = checkRes?.data?.["application/json"]?.data?.[0];
            const cnt = Number(row?.cnt ?? 0);
            const rawSaved = localStorage.getItem(cacheKey);
            const saved = rawSaved ? JSON.parse(rawSaved) : null;
            const lastSyncIso = row?.last_sync ? new Date(row.last_sync).toISOString() : saved?.updatedAt;
            if (cnt > 0 && lastSyncIso) {
              const ageMs = Date.now() - new Date(lastSyncIso).getTime();
              if (ageMs >= 0 && ageMs <= cacheTtlSec * 1000) {
                setStatus({
                  type: "cached",
                  text: `Cached in DuckDB (${cnt.toLocaleString()} rows, synced ${formatAge(lastSyncIso)})`,
                  rowCount: cnt,
                  updatedAt: lastSyncIso,
                });
                setSyncing(false);
                return;
              }
            }
          } catch {
            // Table not in DuckDB yet or cache miss — proceed to fetch via httpfs
          }
        }

        const reader = inferReader(url, format);
        const urls = buildPaginatedUrls(url, cfg);
        const urlArg =
          urls.length === 1
            ? `'${urls[0].replace(/'/g, "''")}'`
            : `[${urls.map((u) => `'${u.replace(/'/g, "''")}'`).join(", ")}]`;

        const selectBody = jsonArrayPath
          ? `WITH raw AS (SELECT UNNEST("${jsonArrayPath}") AS item FROM ${reader}(${urlArg})) SELECT item.*, CURRENT_TIMESTAMP AS _synced_at FROM raw`
          : `SELECT *, CURRENT_TIMESTAMP AS _synced_at FROM ${reader}(${urlArg})`;

        await duckdbApi.executeDuckDBQuery({
          storageMode,
          dbName,
          database,
          sql: `INSTALL httpfs; LOAD httpfs; CREATE OR REPLACE TABLE "${targetTable}" AS ${selectBody};`,
        });

        const countRes = await duckdbApi.executeDuckDBQuery({
          storageMode,
          dbName,
          database,
          sql: `SELECT COUNT(*) AS cnt FROM "${targetTable}"`,
        });
        const rowCount = Number(countRes?.data?.["application/json"]?.data?.[0]?.cnt ?? 0);
        const updatedAt = new Date().toISOString();

        try {
          localStorage.setItem(cacheKey, JSON.stringify({ rowCount, updatedAt }));
        } catch {
          // ignore storage quota errors
        }

        window.dispatchEvent(new CustomEvent("livy-duckdb-tables-changed"));
        setStatus({
          type: "synced",
          text: `Materialized ${rowCount.toLocaleString()} rows into "${targetTable}"${
            urls.length > 1 ? ` (${urls.length} pages)` : ""
          }`,
          rowCount,
          updatedAt,
        });

        if (autoRun && onRunAll) {
          await onRunAll();
        }
      } catch (err) {
        setStatus({
          type: "error",
          text: err?.message || "Failed to fetch URL via DuckDB httpfs",
        });
      } finally {
        setSyncing(false);
      }
    },
    [
      url,
      format,
      targetTable,
      cacheTtlSec,
      cacheKey,
      jsonArrayPath,
      cfg,
      storageMode,
      dbName,
      database,
      autoRun,
      onRunAll,
    ]
  );

  useEffect(() => {
    if (!url) return;
    const key = `${widget?.id}:${url}:${targetTable}:${paginationMode}:${maxPages}:${jsonArrayPath}`;
    if (autoSyncedKeyRef.current === key) return;
    autoSyncedKeyRef.current = key;
    syncTable(false);
  }, [widget?.id, url, targetTable, paginationMode, maxPages, jsonArrayPath, syncTable]);

  if (!url) {
    return (
      <div className="flex flex-col items-center justify-center h-full min-h-[120px] gap-2 text-center p-3 text-xs text-(--color-text-muted)">
        <Globe size={20} className="text-(--color-accent)" />
        <span>No HTTPFS URL configured. Click Edit → Edit Panel to set a URL and target DuckDB table.</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col justify-between h-full gap-2.5 text-xs">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary)">
          <div className="flex items-center gap-1.5 min-w-0">
            <Database size={13} className="text-(--color-accent) shrink-0" />
            <span className="font-mono font-semibold text-(--color-text-primary) truncate">
              {targetTable}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {paginationMode !== "none" && maxPages > 1 && (
              <span className="px-1.5 py-0.5 rounded bg-(--color-accent)/15 text-[10px] text-(--color-accent)">
                {maxPages} pages
              </span>
            )}
            {cacheTtlSec > 0 && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-(--color-bg-tertiary) text-[10px] text-(--color-text-muted)">
                <Clock size={10} />
                TTL {cacheTtlSec >= 3600 ? `${Math.round(cacheTtlSec / 3600)}h` : `${Math.round(cacheTtlSec / 60)}m`}
              </span>
            )}
          </div>
        </div>

        <div className="px-2.5 py-1.5 rounded-lg border border-(--color-border)/70 bg-(--color-bg-primary)/60">
          <div className="text-[10px] uppercase tracking-wide text-(--color-text-muted) mb-0.5">
            Remote Source ({inferReader(url, format)}{jsonArrayPath ? ` → UNNEST(${jsonArrayPath})` : ""})
          </div>
          <div className="font-mono text-[11px] text-(--color-text-secondary) truncate" title={url}>
            {url}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-(--color-border)/60">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          {syncing ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] text-(--color-accent)">
              <Loader2 size={12} className="animate-spin shrink-0" />
              <span className="truncate">Syncing via DuckDB httpfs…</span>
            </span>
          ) : status?.type === "error" ? (
            <span className="inline-flex items-center gap-1 text-[11px] text-(--color-error)" title={status.text}>
              <AlertCircle size={12} className="shrink-0" />
              <span className="truncate">{status.text}</span>
            </span>
          ) : status ? (
            <span className="inline-flex items-center gap-1 text-[11px] text-(--color-success)" title={status.text}>
              <CheckCircle2 size={12} className="shrink-0" />
              <span className="truncate">{status.text}</span>
            </span>
          ) : (
            <span className="text-[11px] text-(--color-text-muted)">Ready to materialize</span>
          )}
        </div>

        <button
          type="button"
          disabled={syncing}
          onClick={() => syncTable(true)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-(--color-accent) hover:bg-(--color-accent-hover) text-white text-[11px] font-medium cursor-pointer disabled:opacity-50 shrink-0"
          title="Fetch remote URL and recreate materialized DuckDB table"
        >
          <RefreshCw size={11} className={syncing ? "animate-spin" : ""} />
          Sync Now
        </button>
      </div>
    </div>
  );
}
