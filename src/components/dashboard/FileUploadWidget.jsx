import { useState, useEffect, useRef } from "react";
import { useSharedWidgetState } from "../../hooks/useWidgetSharedState";
import {
  UploadCloud,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RefreshCw,
  Trash2,
  KeyRound,
  X,
} from "lucide-react";
import { parseSslKeyLog } from "../../utils/tlsDecryptor";

const PARSER_CAPABILITIES = {
  pcap: {
    supportsTlsKeyLog: (opts) => opts?.tlsKeyLog !== false,
    keyLogExtRegex: /\.(log|txt|keys|keylog)$/i,
  },
};
import {
  mountDataFileInDuckDB,
  clearDuckDBTable,
  listMountedDuckDBFiles,
  hydrateDuckDBFilesMetadata,
  sanitizeDuckDBIdentifier,
} from "../../services/duckdbApi";
import { useLivy } from "../../context/LivyContext";
import { resolveHostForEngine } from "../../utils/tableCompute";

function formatBytes(bytes = 0) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Interactive drag-and-drop / file-picker widget that mounts Excel, CSV, Parquet,
 * JSON, or DuckDB files directly into in-browser DuckDB-WASM and refreshes the dashboard.
 */
export default function FileUploadWidget({
  widget,
  parameters = {},
  dashboardCompute = null,
  onUpdateParameters,
  onRunAll,
}) {
  const { hosts, activeHost } = useLivy();
  const cfg = widget?.fileUploadConfig || {};
  const acceptedExtensions =
    cfg.acceptedExtensions ||
    ".xlsx,.xls,.csv,.tsv,.parquet,.json,.ndjson,.jsonl,.duckdb,.db,.pcap,.pcapng";
  const autoRun = cfg.autoRunDashboard !== false;
  const targetTable = (cfg.targetTable || "").trim();
  const targetParam = (cfg.targetParam || "").trim();
  const configuredMode =
    cfg.uploadMode === "merge"
      ? "merge"
      : cfg.uploadMode === "append"
        ? "append"
        : "replace";
  const allowMultiple = cfg.allowMultiple !== false;
  const mergeKey = (cfg.mergeKey || "").trim();
  const parserId = (cfg.parser || "auto").trim().toLowerCase() || "auto";
  const parserOptions = cfg.parserOptions && typeof cfg.parserOptions === "object" ? cfg.parserOptions : {};
  const parserCaps = PARSER_CAPABILITIES[parserId] || null;
  const supportsTlsKeys = Boolean(
    parserCaps?.supportsTlsKeyLog?.(parserOptions) || parserOptions?.tlsKeyLog === true
  );
  const helperText =
    cfg.helperText ||
    "Drop an Excel (.xlsx), CSV, Parquet, JSON, or PCAP (.pcap/.pcapng) file here to load into DuckDB.";

  const fileInputRef = useRef(null);
  const keyLogInputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState(null);
  const [mountedInfo, setMountedInfo] = useState(null);
  const [activeMode, setActiveMode] = useSharedWidgetState(widget?.id, "uploadMode", configuredMode);
  const [customTableName, setCustomTableName] = useSharedWidgetState(widget?.id, "uploadTableName", targetTable);
  const [showTlsModal, setShowTlsModal] = useState(false);
  const [tlsKeyLogText, setTlsKeyLogText] = useState("");

  const tlsSessionCount = supportsTlsKeys && tlsKeyLogText ? parseSslKeyLog(tlsKeyLogText).size : 0;

  const rawMaxBytes = Number(
    parameters?.MAX_MEDIA_BYTES ?? parameters?.max_media_bytes ?? parserOptions?.maxMediaBytes
  );
  const rawMaxMb = Number(
    parameters?.max_media_mb ?? parameters?.MAX_MEDIA_MB ?? parserOptions?.maxMediaMb
  );
  const maxMediaBytes =
    Number.isFinite(rawMaxBytes) && rawMaxBytes > 0
      ? Math.round(rawMaxBytes)
      : Number.isFinite(rawMaxMb) && rawMaxMb > 0
        ? Math.round(rawMaxMb * 1024 * 1024)
        : 50 * 1024 * 1024;

  useEffect(() => {
    setActiveMode(configuredMode);
  }, [configuredMode]);

  useEffect(() => {
    setCustomTableName(targetTable);
  }, [targetTable]);

  useEffect(() => {
    let active = true;
    const checkMounted = async () => {
      try {
        await hydrateDuckDBFilesMetadata();
      } catch {}
      if (!active) return;
      const files = listMountedDuckDBFiles();
      if (targetTable) {
        const bareTarget = targetTable.includes(".")
          ? targetTable.split(".").slice(1).join(".")
          : targetTable;
        const match = files.find(
          (f) =>
            f.tableName === targetTable ||
            f.tableName === bareTarget ||
            (Array.isArray(f.registeredTables) &&
              (f.registeredTables.includes(targetTable) || f.registeredTables.includes(bareTarget)))
        );
        if (match) setMountedInfo(match);
      } else if (files.length > 0) {
        setMountedInfo(files[files.length - 1]);
      }
    };
    checkMounted();
    return () => {
      active = false;
    };
  }, [targetTable]);

  const handleFiles = async (fileList) => {
    const allFiles = Array.from(fileList || []).filter(Boolean);
    if (allFiles.length === 0) return;

    let effectiveKeyLog = tlsKeyLogText;
    const dataFiles = [];
    const keyLogRegex = parserCaps?.keyLogExtRegex || /\.(log|txt|keys|keylog)$/i;
    for (const f of allFiles) {
      if (supportsTlsKeys && keyLogRegex.test(f.name)) {
        const keyText = await f.text();
        effectiveKeyLog = effectiveKeyLog ? `${effectiveKeyLog}\n${keyText}` : keyText;
        setTlsKeyLogText(effectiveKeyLog);
      } else {
        dataFiles.push(f);
      }
    }
    if (dataFiles.length === 0) return;

    const filesToProcess = allowMultiple ? dataFiles : [dataFiles[0]];
    setError(null);
    setUploading(true);
    try {
      const targetDatabase =
        (widget?.compute?.database || "").trim() ||
        (dashboardCompute?.database || "").trim() ||
        "dashboard";
      const duckdbHost = resolveHostForEngine("duckdb", hosts, activeHost?.id || null);
      const storageMode = duckdbHost?.storageMode || "memory";
      const dbName = duckdbHost?.dbName || "livy_local.duckdb";

      let lastMeta = null;
      let totalSize = 0;
      const loadedNames = [];
      for (let i = 0; i < filesToProcess.length; i++) {
        const file = filesToProcess[i];
        const effectiveTarget = customTableName.trim() || targetTable;
        const resolvedTable = effectiveTarget || sanitizeDuckDBIdentifier(file.name);
        const baseMode =
          activeMode === "merge" && !mergeKey ? "append" : activeMode;
        const effectiveMode =
          i === 0 ? baseMode : baseMode === "merge" ? "merge" : "append";
        const meta = await mountDataFileInDuckDB({
          name: file.name,
          file,
          tableName: resolvedTable,
          database: targetDatabase,
          registerTable: true,
          persist: true,
          uploadMode: effectiveMode,
          mergeKey,
          parser: parserId,
          parserOptions: {
            ...parserOptions,
            tlsKeyLogText: effectiveKeyLog,
            maxMediaBytes,
          },
          tlsKeyLogText: effectiveKeyLog,
          maxMediaBytes,
          storageMode,
          dbName,
        });
        lastMeta = meta;
        totalSize += meta?.size || file.size || 0;
        loadedNames.push(file.name);
      }

      if (lastMeta) {
        setMountedInfo(
          loadedNames.length > 1
            ? {
                ...lastMeta,
                name: `${loadedNames.length} files (${loadedNames[loadedNames.length - 1]} + ${loadedNames.length - 1} more)`,
                size: totalSize,
              }
            : lastMeta
        );
        const effectiveTable =
          lastMeta?.registeredTables?.[0] ||
          lastMeta?.tableName ||
          targetTable ||
          sanitizeDuckDBIdentifier(filesToProcess[0].name);
        if (targetParam && onUpdateParameters) {
          await onUpdateParameters({ [targetParam]: effectiveTable }, false);
        }
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("livy-duckdb-tables-changed"));
      }
      if (autoRun && onRunAll) {
        await onRunAll();
      }
    } catch (err) {
      setError(err?.message || "Failed to mount file in DuckDB.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleClearTable = async () => {
    const tblToClear =
      mountedInfo?.registeredTables?.[0] || mountedInfo?.tableName || targetTable;
    if (!tblToClear || clearing || uploading) return;
    setError(null);
    setClearing(true);
    try {
      const targetDatabase =
        (widget?.compute?.database || "").trim() ||
        (dashboardCompute?.database || "").trim() ||
        "dashboard";
      const duckdbHost = resolveHostForEngine("duckdb", hosts, activeHost?.id || null);
      const storageMode = duckdbHost?.storageMode || "memory";
      const dbName = duckdbHost?.dbName || "livy_local.duckdb";
      await clearDuckDBTable({
        tableName: tblToClear,
        database: targetDatabase,
        storageMode,
        dbName,
      });
      setMountedInfo(null);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("livy-duckdb-tables-changed"));
      }
      if (onRunAll) {
        await onRunAll();
      }
    } catch (err) {
      setError(err?.message || "Failed to clear DuckDB table.");
    } finally {
      setClearing(false);
    }
  };

  const onDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const files = e.dataTransfer?.files;
    if (files?.length) handleFiles(files);
  };

  return (
    <div className="flex flex-col justify-between h-full gap-2.5">
      <input
        ref={fileInputRef}
        type="file"
        multiple={allowMultiple}
        accept={acceptedExtensions}
        className="hidden"
        onChange={(e) => {
          const files = e.target.files;
          if (files?.length) handleFiles(files);
        }}
      />

      <div
        role="button"
        tabIndex={0}
        onClick={() => !uploading && fileInputRef.current?.click()}
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === " ") && !uploading) {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(false);
        }}
        onDrop={onDrop}
        className={`flex flex-col items-center justify-center flex-1 min-h-[110px] rounded-xl border-2 border-dashed px-4 py-3 text-center transition-colors cursor-pointer ${
          isDragging
            ? "border-(--color-accent) bg-(--color-accent)/10"
            : "border-(--color-border) bg-(--color-bg-primary)/60 hover:border-(--color-accent)/60 hover:bg-(--color-bg-tertiary)/50"
        }`}
      >
        {uploading ? (
          <div className="flex flex-col items-center gap-1.5 text-xs text-(--color-text-secondary)">
            <Loader2 size={22} className="animate-spin text-(--color-accent)" />
            <span className="font-medium">Mounting file into DuckDB-WASM...</span>
          </div>
        ) : (
          <>
            <UploadCloud size={22} className="text-(--color-accent) mb-1.5" />
            <p className="text-xs font-medium text-(--color-text-primary)">
              Drag & drop {allowMultiple ? "file(s)" : "file"} or{" "}
              <span className="text-(--color-accent) underline">browse</span>
            </p>
            <p className="text-[11px] text-(--color-text-muted) mt-0.5 max-w-md">{helperText}</p>
            <div
              className="mt-2 flex flex-wrap items-center justify-center gap-1.5"
              onClick={(e) => e.stopPropagation()}
            >
              <input
                type="text"
                value={customTableName}
                onChange={(e) => setCustomTableName(e.target.value)}
                placeholder="Table name (optional, defaults to filename)"
                title="Optional target DuckDB table (e.g. dashboard.my_data). Leave blank to use the uploaded filename."
                className="w-60 px-2 py-0.5 rounded-md bg-(--color-bg-secondary) border border-(--color-border) focus:border-(--color-accent) text-[10px] font-mono text-(--color-text-primary) outline-none placeholder:text-(--color-text-muted)"
              />
              <div className="inline-flex rounded-md border border-(--color-border) bg-(--color-bg-secondary) p-0.5 text-[10px] font-mono">
                {[
                  { id: "append", label: "Append" },
                  ...(mergeKey ? [{ id: "merge", label: `Merge (${mergeKey})` }] : []),
                  { id: "replace", label: "Replace" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setActiveMode(opt.id)}
                    className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                      activeMode === opt.id
                        ? "bg-(--color-accent) text-white"
                        : "text-(--color-text-muted) hover:text-(--color-text-primary)"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {supportsTlsKeys && (
                <button
                  type="button"
                  onClick={() => setShowTlsModal(true)}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-mono cursor-pointer transition-colors ${
                    tlsSessionCount > 0
                      ? "bg-amber-500/15 border-amber-500/40 text-amber-300"
                      : "bg-(--color-bg-secondary) border-(--color-border) text-(--color-text-muted) hover:text-(--color-text-primary)"
                  }`}
                  title="Provide SSLKEYLOGFILE session keys to decrypt HTTPS traffic locally"
                >
                  <KeyRound size={10} />
                  {tlsSessionCount > 0 ? `TLS Keys (${tlsSessionCount})` : "TLS Keys"}
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {supportsTlsKeys && showTlsModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => setShowTlsModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-(--color-border) bg-(--color-bg-secondary) shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-(--color-border)">
              <div className="flex items-center gap-2 text-xs font-semibold text-(--color-text-primary)">
                <KeyRound size={14} className="text-amber-400" />
                <span>TLS Key Log (SSLKEYLOGFILE)</span>
                <span className="px-1.5 py-0.5 rounded bg-(--color-bg-tertiary) text-[10px] font-mono text-(--color-text-secondary)">
                  {tlsSessionCount} session(s)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowTlsModal(false)}
                className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) hover:text-(--color-text-primary) cursor-pointer"
                title="Close"
              >
                <X size={14} />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <p className="text-[11px] text-(--color-text-muted)">
                Paste or load an NSS <code className="font-mono">SSLKEYLOGFILE</code> to decrypt TLS 1.2 / TLS 1.3 (<code className="font-mono">AES-GCM</code>) HTTPS traffic locally via Web Crypto before uploading PCAPs.
              </p>
              <input
                ref={keyLogInputRef}
                type="file"
                accept=".log,.txt,.keys,.keylog"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  const txt = await f.text();
                  setTlsKeyLogText(txt);
                }}
              />
              <textarea
                value={tlsKeyLogText}
                onChange={(e) => setTlsKeyLogText(e.target.value)}
                rows={7}
                placeholder="Paste CLIENT_RANDOM / CLIENT_TRAFFIC_SECRET_0 / SERVER_TRAFFIC_SECRET_0 lines here..."
                className="w-full rounded-lg border border-(--color-border) bg-(--color-bg-primary) px-3 py-2 text-[11px] font-mono text-(--color-text-primary) outline-none focus:border-(--color-accent)"
              />
              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => keyLogInputRef.current?.click()}
                    className="px-2.5 py-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) text-(--color-text-primary) text-xs font-medium cursor-pointer"
                  >
                    Load Key File
                  </button>
                  {tlsKeyLogText && (
                    <button
                      type="button"
                      onClick={() => setTlsKeyLogText("")}
                      className="px-2.5 py-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary) hover:text-(--color-error) text-(--color-text-muted) text-xs cursor-pointer"
                    >
                      Clear Keys
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setShowTlsModal(false)}
                  className="px-3.5 py-1.5 rounded-lg bg-(--color-accent) text-white text-xs font-medium hover:bg-(--color-accent-hover) cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-(--color-error)/10 border border-(--color-error)/30 text-[11px] text-(--color-error)">
          <AlertCircle size={13} className="shrink-0" />
          <span className="truncate">{error}</span>
        </div>
      )}

      {(mountedInfo || targetTable) && (
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary) text-[11px]">
          <div className="flex items-center gap-2 min-w-0">
            <FileSpreadsheet
              size={14}
              className={`${mountedInfo ? "text-emerald-400" : "text-(--color-text-muted)"} shrink-0`}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-(--color-text-primary) font-medium truncate">
                {mountedInfo && <CheckCircle2 size={11} className="text-emerald-400 shrink-0" />}
                <span className="truncate">
                  {mountedInfo ? mountedInfo.name : `Ready for ${targetTable}`}
                </span>
              </div>
              <div className="text-[10px] text-(--color-text-muted) font-mono truncate">
                {mountedInfo
                  ? `Table: ${mountedInfo.registeredTables?.[0] || mountedInfo.tableName} • ${formatBytes(mountedInfo.size)}`
                  : "Upload files to populate table"}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {(mountedInfo || targetTable) && (
              <button
                type="button"
                disabled={clearing || uploading}
                onClick={handleClearTable}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-(--color-border) bg-(--color-bg-secondary) hover:bg-(--color-error)/10 hover:border-(--color-error)/40 hover:text-(--color-error) text-(--color-text-secondary) cursor-pointer disabled:opacity-50"
                title="Truncate table and clear persisted data"
              >
                <Trash2 size={11} />
                {clearing ? "Clearing…" : "Clear"}
              </button>
            )}
            {onRunAll && (
              <button
                type="button"
                onClick={() => onRunAll()}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-(--color-border) bg-(--color-bg-secondary) hover:bg-(--color-bg-tertiary) text-(--color-text-primary) cursor-pointer"
                title="Re-run all dashboard queries"
              >
                <RefreshCw size={11} />
                Run All
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
