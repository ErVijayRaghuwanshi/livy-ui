import { useState, useEffect } from "react";
import {
  Settings,
  Sliders,
  Globe,
  MapPin,
  Plus,
  Trash2,
  RotateCcw,
  CheckCircle2,
  Sparkles,
} from "lucide-react";
import { TIME_RANGE_PRESETS } from "../../utils/dashboardSchema";
import {
  getGlobalDashboardSettings,
  saveGlobalDashboardSettings,
  resetGlobalDashboardSettings,
} from "../../utils/dashboardSettings";
import { listInstalledMaps, removeInstalledMap } from "../../utils/geoMapRegistry";
import GeoMapManagerModal from "./GeoMapManagerModal";

export default function DashboardSettingsView({
  model,
  paramValues = {},
  onCommitModel,
  onAddParam,
  onChangeParam,
  onRemoveParam,
  onClearCachedResults,
}) {
  const [section, setSection] = useState("dashboard"); // "dashboard" | "global"
  const [globalCfg, setGlobalCfg] = useState(() => getGlobalDashboardSettings());
  const [installedMaps, setInstalledMaps] = useState(() => listInstalledMaps());
  const [mapManagerOpen, setMapManagerOpen] = useState(false);

  const [title, setTitle] = useState(model?.title || "");
  const [description, setDescription] = useState(model?.description || "");
  const [newKey, setNewKey] = useState("");
  const [newVal, setNewVal] = useState("");
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    setTitle(model?.title || "");
    setDescription(model?.description || "");
  }, [model?.title, model?.description]);

  useEffect(() => {
    const onSettingsChanged = (e) => {
      if (e?.detail) setGlobalCfg(e.detail);
      else setGlobalCfg(getGlobalDashboardSettings());
    };
    const onMapsChanged = () => setInstalledMaps(listInstalledMaps());
    window.addEventListener("livy-dashboard-settings-changed", onSettingsChanged);
    window.addEventListener("livy-geo-maps-changed", onMapsChanged);
    return () => {
      window.removeEventListener("livy-dashboard-settings-changed", onSettingsChanged);
      window.removeEventListener("livy-geo-maps-changed", onMapsChanged);
    };
  }, []);

  const flashSaved = () => {
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1400);
  };

  const updateGlobal = (patch) => {
    const next = saveGlobalDashboardSettings(patch);
    setGlobalCfg(next);
    flashSaved();
  };

  const handleSaveDashboardMeta = (e) => {
    e.preventDefault();
    onCommitModel?.({
      ...model,
      title: title.trim() || "Untitled Dashboard",
      description: description.trim(),
    });
    flashSaved();
  };

  const handleAddVarSubmit = (e) => {
    e.preventDefault();
    const cleanKey = newKey.trim().replace(/[^a-zA-Z0-9_]/g, "");
    if (!cleanKey) return;
    onAddParam?.(cleanKey, newVal);
    setNewKey("");
    setNewVal("");
    flashSaved();
  };

  return (
    <div className="max-w-5xl mx-auto w-full space-y-4 text-xs pb-8">
      {/* Header & Section Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-3.5">
        <div className="flex items-center gap-2">
          <Settings size={15} className="text-(--color-accent)" />
          <div>
            <h2 className="text-sm font-semibold text-(--color-text-primary)">
              Dashboard Settings
            </h2>
            <p className="text-[11px] text-(--color-text-muted)">
              Configure settings for this dashboard (.dashboard.json) or global workspace defaults.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {savedToast && (
            <span className="inline-flex items-center gap-1 text-[11px] text-(--color-success)">
              <CheckCircle2 size={12} />
              Saved
            </span>
          )}
          <div className="inline-flex items-center p-0.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border)">
            <button
              type="button"
              onClick={() => setSection("dashboard")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium cursor-pointer transition-colors ${
                section === "dashboard"
                  ? "bg-(--color-bg-elevated) text-(--color-text-primary) shadow-xs"
                  : "text-(--color-text-muted) hover:text-(--color-text-primary)"
              }`}
            >
              <Sliders size={12} />
              This Dashboard
            </button>
            <button
              type="button"
              onClick={() => setSection("global")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium cursor-pointer transition-colors ${
                section === "global"
                  ? "bg-(--color-bg-elevated) text-(--color-text-primary) shadow-xs"
                  : "text-(--color-text-muted) hover:text-(--color-text-primary)"
              }`}
            >
              <Globe size={12} />
              Global Defaults
            </button>
          </div>
        </div>
      </div>

      {section === "dashboard" ? (
        <div className="space-y-4">
          {/* General Metadata */}
          <form
            onSubmit={handleSaveDashboardMeta}
            className="rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-4 space-y-3"
          >
            <div className="flex items-center justify-between border-b border-(--color-border) pb-2">
              <h3 className="text-sm font-semibold text-(--color-text-primary)">General</h3>
              <button
                type="submit"
                className="px-3 py-1 rounded-lg bg-(--color-accent) text-white font-medium hover:bg-(--color-accent-hover) cursor-pointer"
              >
                Save General
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                Dashboard Title
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                />
              </label>
              <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                Layout Mode
                <select
                  value={model?.layoutMode === "auto" ? "auto" : "grid"}
                  onChange={(e) => {
                    onCommitModel?.({ ...model, layoutMode: e.target.value });
                    flashSaved();
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                >
                  <option value="grid">Grid (12-column freeform)</option>
                  <option value="auto">Auto (4-column responsive)</option>
                </select>
              </label>
            </div>
            <label className="flex flex-col gap-1 text-(--color-text-secondary)">
              Description
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe this dashboard's purpose and data sources…"
                className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
              />
            </label>
          </form>

          {/* Time & Refresh */}
          <div className="rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-4 space-y-3">
            <h3 className="text-sm font-semibold text-(--color-text-primary) border-b border-(--color-border) pb-2">
              Default Time Range & Auto-Refresh
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                Default Time Range
                <select
                  value={model?.timeRange?.preset || "all"}
                  onChange={(e) => {
                    onCommitModel?.({
                      ...model,
                      timeRange: { preset: e.target.value, from: null, to: null },
                    });
                    flashSaved();
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                >
                  {TIME_RANGE_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                Auto-Refresh Interval
                <select
                  value={Number(model?.refreshIntervalSec) || 0}
                  onChange={(e) => {
                    onCommitModel?.({ ...model, refreshIntervalSec: Number(e.target.value) });
                    flashSaved();
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                >
                  <option value={0}>Off</option>
                  <option value={15}>Every 15s</option>
                  <option value={30}>Every 30s</option>
                  <option value={60}>Every 1m</option>
                  <option value={300}>Every 5m</option>
                </select>
              </label>
            </div>
          </div>

          {/* Template Variables */}
          <div className="rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-4 space-y-3">
            <div className="border-b border-(--color-border) pb-2">
              <h3 className="text-sm font-semibold text-(--color-text-primary)">
                Template Variables ({Object.keys(paramValues).length})
              </h3>
              <p className="text-[11px] text-(--color-text-muted)">
                Removing a variable also strips its predicates from all panel SQL queries.
              </p>
            </div>

            {Object.keys(paramValues).length > 0 && (
              <div className="space-y-1.5">
                {Object.entries(paramValues).map(([k, v]) => (
                  <div
                    key={k}
                    className="flex items-center gap-2 p-2 rounded-lg bg-(--color-bg-primary) border border-(--color-border)"
                  >
                    <span className="font-mono text-(--color-accent) min-w-[120px]">{`{{${k}}}`}</span>
                    <input
                      value={v}
                      onChange={(e) => onChangeParam?.(k, e.target.value)}
                      className="flex-1 px-2 py-1 rounded bg-(--color-bg-secondary) border border-(--color-border) text-(--color-text-primary) font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        onRemoveParam?.(k);
                        flashSaved();
                      }}
                      className="p-1.5 rounded text-(--color-text-muted) hover:text-(--color-error) cursor-pointer"
                      title={`Remove {{${k}}}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleAddVarSubmit} className="flex flex-wrap items-center gap-2 pt-1">
              <input
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                placeholder="Variable name (e.g. bts_id)"
                className="w-44 px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono"
              />
              <input
                value={newVal}
                onChange={(e) => setNewVal(e.target.value)}
                placeholder="Default value (e.g. %)"
                className="flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-(--color-bg-tertiary) hover:bg-(--color-bg-elevated) border border-(--color-border) text-(--color-text-primary) cursor-pointer"
              >
                <Plus size={12} />
                Add Variable
              </button>
            </form>
          </div>

          {/* Maintenance */}
          <div className="rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-semibold text-(--color-text-primary)">
                Clear Cached Widget Snapshots
              </div>
              <div className="text-[11px] text-(--color-text-muted)">
                Removes embedded <code>cachedResult</code> payloads from .dashboard.json to keep the file compact.
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onClearCachedResults?.();
                flashSaved();
              }}
              className="px-3 py-1.5 rounded-lg bg-(--color-bg-tertiary) hover:bg-(--color-bg-elevated) border border-(--color-border) text-(--color-text-primary) cursor-pointer"
            >
              Clear Snapshots
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Execution & New Dashboard Defaults */}
          <div className="rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-4 space-y-3">
            <h3 className="text-sm font-semibold text-(--color-text-primary) border-b border-(--color-border) pb-2">
              Execution & New Dashboard Defaults
            </h3>

            <label className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) cursor-pointer">
              <div>
                <div className="font-medium text-(--color-text-primary)">
                  Auto-run queries when opening a dashboard
                </div>
                <div className="text-[11px] text-(--color-text-muted)">
                  Disable this if you prefer to review or change filters before executing SQL queries.
                </div>
              </div>
              <input
                type="checkbox"
                checked={Boolean(globalCfg.autoRunOnOpen)}
                onChange={(e) => updateGlobal({ autoRunOnOpen: e.target.checked })}
                className="accent-(--color-accent) w-4 h-4"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                Default Layout (New Dashboards)
                <select
                  value={globalCfg.defaultLayoutMode}
                  onChange={(e) => updateGlobal({ defaultLayoutMode: e.target.value })}
                  className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                >
                  <option value="grid">Grid (12-column)</option>
                  <option value="auto">Auto (4-column)</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                Default Time Range (New Dashboards)
                <select
                  value={globalCfg.defaultTimeRangePreset}
                  onChange={(e) => updateGlobal({ defaultTimeRangePreset: e.target.value })}
                  className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                >
                  {TIME_RANGE_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                Default Row Limit
                <input
                  value={globalCfg.defaultLimit}
                  onChange={(e) => updateGlobal({ defaultLimit: e.target.value })}
                  className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono"
                />
              </label>
            </div>
          </div>

          {/* Appearance & Panel UX */}
          <div className="rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-4 space-y-2.5">
            <h3 className="text-sm font-semibold text-(--color-text-primary) border-b border-(--color-border) pb-2">
              Appearance & Panel Density
            </h3>

            <label className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) cursor-pointer">
              <div>
                <div className="font-medium text-(--color-text-primary)">Compact panel padding</div>
                <div className="text-[11px] text-(--color-text-muted)">
                  Reduces padding inside widget cards for dense monitoring walls.
                </div>
              </div>
              <input
                type="checkbox"
                checked={Boolean(globalCfg.compactCards)}
                onChange={(e) => updateGlobal({ compactCards: e.target.checked })}
                className="accent-(--color-accent) w-4 h-4"
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) cursor-pointer">
              <div>
                <div className="font-medium text-(--color-text-primary)">
                  Show panel info (i) tooltip icon
                </div>
                <div className="text-[11px] text-(--color-text-muted)">
                  Displays engine, row count, and execution latency on panel hover/header.
                </div>
              </div>
              <input
                type="checkbox"
                checked={Boolean(globalCfg.showWidgetInfoIcon)}
                onChange={(e) => updateGlobal({ showWidgetInfoIcon: e.target.checked })}
                className="accent-(--color-accent) w-4 h-4"
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) cursor-pointer">
              <div>
                <div className="font-medium text-(--color-text-primary)">
                  Pause inside-panel wheel zoom
                </div>
                <div className="text-[11px] text-(--color-text-muted)">
                  Prevents charts and maps from hijacking mouse-wheel page scrolling (toggleable anytime from the toolbar).
                </div>
              </div>
              <input
                type="checkbox"
                checked={Boolean(globalCfg.pausePanelZoom)}
                onChange={(e) => updateGlobal({ pausePanelZoom: e.target.checked })}
                className="accent-(--color-accent) w-4 h-4"
              />
            </label>
          </div>

          {/* Opt-In GeoJSON Maps */}
          <div className="rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-(--color-border) pb-2">
              <div className="flex items-center gap-2">
                <MapPin size={14} className="text-(--color-accent)" />
                <h3 className="text-sm font-semibold text-(--color-text-primary)">
                  GeoJSON Map Layers (Opt-In)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setMapManagerOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-(--color-accent) text-white font-medium hover:bg-(--color-accent-hover) cursor-pointer"
              >
                <Sparkles size={12} />
                Install / Manage Maps
              </button>
            </div>
            {installedMaps.length === 0 ? (
              <p className="text-(--color-text-muted)">
                No GeoJSON maps installed yet. Click <strong>Install / Manage Maps</strong> to install the World map or upload your own India States / District / City GeoJSON.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {installedMaps.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-(--color-bg-primary) border border-(--color-border)"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-(--color-text-primary) truncate">
                        {m.name}
                      </div>
                      <div className="text-[10px] text-(--color-text-muted)">
                        {m.id} · {m.featureCount} features · {m.sizeKb} KB
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeInstalledMap(m.id)}
                      className="p-1 rounded text-(--color-text-muted) hover:text-(--color-error) cursor-pointer"
                      title="Uninstall map"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setGlobalCfg(resetGlobalDashboardSettings());
                flashSaved();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-(--color-bg-secondary) hover:bg-(--color-bg-tertiary) border border-(--color-border) text-(--color-text-secondary) cursor-pointer"
            >
              <RotateCcw size={12} />
              Reset Global Defaults
            </button>
          </div>
        </div>
      )}

      <GeoMapManagerModal isOpen={mapManagerOpen} onClose={() => setMapManagerOpen(false)} />
    </div>
  );
}
