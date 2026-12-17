import { useState, useEffect, useRef } from "react";
import {
  UploadCloud,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RefreshCw,
} from "lucide-react";
import {
  mountDataFileInDuckDB,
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
  dashboardCompute = null,
  onUpdateParameters,
  onRunAll,
}) {
  const { hosts, activeHost } = useLivy();
  const cfg = widget?.fileUploadConfig || {};
  const acceptedExtensions =
    cfg.acceptedExtensions ||
    ".xlsx,.xls,.csv,.tsv,.parquet,.json,.ndjson,.jsonl,.duckdb,.db";
  const autoRun = cfg.autoRunDashboard !== false;
  const targetTable = (cfg.targetTable || "").trim();
  const targetParam = (cfg.targetParam || "").trim();
  const uploadMode = cfg.uploadMode === "merge" ? "merge" : "replace";
  const mergeKey = (cfg.mergeKey || "").trim();
  const helperText =
    cfg.helperText ||
    "Drop an Excel (.xlsx), CSV, Parquet, or JSON file here to load into DuckDB.";

  const fileInputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState(null);
  const [mountedInfo, setMountedInfo] = useState(null);

  useEffect(() => {
    let active = true;
    const checkMounted = async () => {
      try {
        await hydrateDuckDBFilesMetadata();
      } catch {}
      if (!active) return;
      const files = listMountedDuckDBFiles();
      if (targetTable) {
        const match = files.find(
          (f) =>
            f.tableName === targetTable ||
            (Array.isArray(f.registeredTables) && f.registeredTables.includes(targetTable))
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

  const handleFile = async (file) => {
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const resolvedTable = targetTable || sanitizeDuckDBIdentifier(file.name);
      const targetDatabase =
        (widget?.compute?.database || "").trim() ||
        (dashboardCompute?.database || "").trim() ||
        "dashboard";
      const duckdbHost = resolveHostForEngine("duckdb", hosts, activeHost?.id || null);
      const storageMode = duckdbHost?.storageMode || "memory";
      const dbName = duckdbHost?.dbName || "livy_local.duckdb";
      const meta = await mountDataFileInDuckDB({
        name: file.name,
        file,
        tableName: resolvedTable,
        database: targetDatabase,
        registerTable: true,
        persist: true,
        uploadMode,
        mergeKey,
        storageMode,
        dbName,
      });
      setMountedInfo(meta);

      const effectiveTable = meta?.registeredTables?.[0] || meta?.tableName || resolvedTable;
      if (targetParam && onUpdateParameters) {
        await onUpdateParameters({ [targetParam]: effectiveTable }, false);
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

  const onDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFile(file);
  };

  return (
    <div className="flex flex-col justify-between h-full gap-2.5">
      <input
        ref={fileInputRef}
        type="file"
        accept={acceptedExtensions}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFile(f);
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
              Drag & drop file or <span className="text-(--color-accent) underline">browse</span>
            </p>
            <p className="text-[11px] text-(--color-text-muted) mt-0.5 max-w-md">{helperText}</p>
            {targetTable && (
              <span className="mt-1.5 px-2 py-0.5 rounded-md bg-(--color-bg-tertiary) border border-(--color-border) text-[10px] font-mono text-(--color-text-secondary)">
                Target: {targetTable} • {uploadMode === "merge" && mergeKey ? `Merge by "${mergeKey}"` : "Replace"}
              </span>
            )}
          </>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-(--color-error)/10 border border-(--color-error)/30 text-[11px] text-(--color-error)">
          <AlertCircle size={13} className="shrink-0" />
          <span className="truncate">{error}</span>
        </div>
      )}

      {mountedInfo && (
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary) text-[11px]">
          <div className="flex items-center gap-2 min-w-0">
            <FileSpreadsheet size={14} className="text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-(--color-text-primary) font-medium truncate">
                <CheckCircle2 size={11} className="text-emerald-400 shrink-0" />
                <span className="truncate">{mountedInfo.name}</span>
              </div>
              <div className="text-[10px] text-(--color-text-muted) font-mono truncate">
                Table: {mountedInfo.registeredTables?.[0] || mountedInfo.tableName} •{" "}
                {formatBytes(mountedInfo.size)}
              </div>
            </div>
          </div>
          {onRunAll && (
            <button
              type="button"
              onClick={() => onRunAll()}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-(--color-border) bg-(--color-bg-secondary) hover:bg-(--color-bg-tertiary) text-(--color-text-primary) shrink-0 cursor-pointer"
              title="Re-run all dashboard queries"
            >
              <RefreshCw size={11} />
              Run All
            </button>
          )}
        </div>
      )}
    </div>
  );
}
