import { useState, useEffect, useCallback } from "react";
import {
  Puzzle,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import {
  getDuckDBExtensionPrefs,
  saveDuckDBExtensionPrefs,
  installAndLoadDuckDBExtension,
  listDuckDBExtensionsStatus,
  DEFAULT_DUCKDB_EXTENSION_PREFS,
} from "../../../services/duckdbApi";
import { useLivy } from "../../../context/LivyContext";
import { resolveHostForEngine } from "../../../utils/tableCompute";

const EXTENSION_DESCRIPTIONS = {
  httpfs: "Read remote JSON, CSV, and Parquet over HTTP/HTTPS/S3.",
  icu: "International Components for Unicode (timezones & collation).",
  spatial: "Geospatial types and functions (ST_Point, GeoJSON, etc.).",
  inet: "IPv4/IPv6 network address types and CIDR functions.",
  wireduck: "Community PCAP/PCAPNG dissector (requires native tshark).",
};

/**
 * Settings section for opting into DuckDB-WASM extensions and auto-loading them on startup.
 */
export default function DuckDBExtensionsSection() {
  const { hosts, activeHost } = useLivy();
  const duckdbHost = resolveHostForEngine("duckdb", hosts, activeHost?.id || null);
  const storageMode = duckdbHost?.storageMode || "memory";
  const dbName = duckdbHost?.dbName || "livy_local.duckdb";

  const [prefs, setPrefs] = useState(() => getDuckDBExtensionPrefs());
  const [statusMap, setStatusMap] = useState({});
  const [busyExt, setBusyExt] = useState(null);
  const [errorMap, setErrorMap] = useState({});
  const [customName, setCustomName] = useState("");
  const [customSource, setCustomSource] = useState("core");

  const refreshStatus = useCallback(async () => {
    try {
      const rows = await listDuckDBExtensionsStatus({ storageMode, dbName });
      const next = {};
      for (const r of rows) {
        if (r?.extension_name) {
          next[String(r.extension_name).toLowerCase()] = {
            loaded: Boolean(r.loaded),
            installed: Boolean(r.installed),
            description: r.description || "",
          };
        }
      }
      setStatusMap(next);
    } catch {
      // ignore if DuckDB not initialized yet
    }
  }, [storageMode, dbName]);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  const updatePrefs = (nextPrefs) => {
    setPrefs(nextPrefs);
    saveDuckDBExtensionPrefs(nextPrefs);
  };

  const toggleEnabled = (name) => {
    const nextExts = prefs.extensions.map((ext) =>
      ext.name === name ? { ...ext, enabled: !ext.enabled } : ext
    );
    updatePrefs({ ...prefs, extensions: nextExts });
  };

  const handleInstallLoad = async (ext) => {
    setBusyExt(ext.name);
    setErrorMap((prev) => ({ ...prev, [ext.name]: null }));
    try {
      await installAndLoadDuckDBExtension(ext.name, {
        source: ext.source || "core",
        storageMode,
        dbName,
      });
      await refreshStatus();
    } catch (err) {
      setErrorMap((prev) => ({
        ...prev,
        [ext.name]: err?.message || `Failed to load ${ext.name}`,
      }));
    } finally {
      setBusyExt(null);
    }
  };

  const handleAddCustom = (e) => {
    e.preventDefault();
    const clean = customName.trim().toLowerCase().replace(/[^a-z0-9_]/g, "");
    if (!clean) return;
    if (prefs.extensions.some((ext) => ext.name.toLowerCase() === clean)) {
      setCustomName("");
      return;
    }
    updatePrefs({
      ...prefs,
      extensions: [...prefs.extensions, { name: clean, source: customSource, enabled: true }],
    });
    setCustomName("");
  };

  const removeCustom = (name) => {
    updatePrefs({
      ...prefs,
      extensions: prefs.extensions.filter((ext) => ext.name !== name),
    });
  };

  const builtInNames = new Set(DEFAULT_DUCKDB_EXTENSION_PREFS.extensions.map((e) => e.name));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-(--color-border) bg-(--color-bg-primary) px-3 py-2.5">
        <label className="inline-flex items-center gap-2 text-xs text-(--color-text-primary) cursor-pointer">
          <input
            type="checkbox"
            checked={prefs.autoLoad !== false}
            onChange={(e) => updatePrefs({ ...prefs, autoLoad: e.target.checked })}
            className="rounded border-(--color-border)"
          />
          <span>Auto-install &amp; load enabled extensions on DuckDB-WASM startup</span>
        </label>
        <button
          type="button"
          onClick={refreshStatus}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-(--color-border) bg-(--color-bg-secondary) hover:bg-(--color-bg-tertiary) text-[11px] text-(--color-text-primary) cursor-pointer"
        >
          <RefreshCw size={11} />
          Refresh Status
        </button>
      </div>

      <div className="space-y-2">
        {prefs.extensions.map((ext) => {
          const st = statusMap[ext.name.toLowerCase()];
          const isLoaded = Boolean(st?.loaded);
          const isBusy = busyExt === ext.name;
          const err = errorMap[ext.name];
          const desc = EXTENSION_DESCRIPTIONS[ext.name] || st?.description || "DuckDB extension";

          return (
            <div
              key={ext.name}
              className="rounded-lg border border-(--color-border) bg-(--color-bg-primary) px-3 py-2.5 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={Boolean(ext.enabled)}
                    onChange={() => toggleEnabled(ext.name)}
                    title="Auto-load on startup"
                    className="rounded border-(--color-border) cursor-pointer"
                  />
                  <Puzzle size={14} className="text-indigo-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-semibold font-mono text-(--color-text-primary)">
                        {ext.name}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-(--color-bg-tertiary) text-[10px] font-mono text-(--color-text-muted)">
                        {ext.source || "core"}
                      </span>
                      {isLoaded ? (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-medium">
                          <CheckCircle2 size={10} />
                          Loaded
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded bg-(--color-bg-secondary) text-(--color-text-muted) text-[10px]">
                          Not Loaded
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-(--color-text-muted) truncate">{desc}</p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleInstallLoad(ext)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-(--color-border) bg-(--color-bg-secondary) hover:bg-(--color-bg-tertiary) text-[11px] text-(--color-text-primary) cursor-pointer disabled:opacity-50"
                  >
                    {isBusy && <Loader2 size={11} className="animate-spin" />}
                    {isBusy ? "Loading…" : isLoaded ? "Reload" : "Install & Load"}
                  </button>
                  {!builtInNames.has(ext.name) && (
                    <button
                      type="button"
                      onClick={() => removeCustom(ext.name)}
                      className="p-1 rounded border border-(--color-border) bg-(--color-bg-secondary) hover:text-(--color-error) text-(--color-text-muted) cursor-pointer"
                      title="Remove custom extension"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>
              {err && (
                <div className="flex items-center gap-1.5 text-[11px] text-(--color-error) pl-6">
                  <AlertCircle size={12} className="shrink-0" />
                  <span className="break-words">{err}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <form onSubmit={handleAddCustom} className="flex flex-wrap items-center gap-2 pt-1">
        <input
          value={customName}
          onChange={(e) => setCustomName(e.target.value)}
          placeholder="Add extension name (e.g. fts, autocomplete)…"
          className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-xs font-mono text-(--color-text-primary) outline-none focus:border-(--color-accent)"
        />
        <select
          value={customSource}
          onChange={(e) => setCustomSource(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-xs text-(--color-text-primary)"
        >
          <option value="core">core</option>
          <option value="community">community</option>
        </select>
        <button
          type="submit"
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-(--color-accent) text-white text-xs font-medium hover:bg-(--color-accent-hover) cursor-pointer"
        >
          <Plus size={12} />
          Add Extension
        </button>
      </form>
    </div>
  );
}
