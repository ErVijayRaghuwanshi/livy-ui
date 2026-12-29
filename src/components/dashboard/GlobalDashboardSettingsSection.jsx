import { useState, useEffect } from "react";
import { MapPin, Trash2, RotateCcw, CheckCircle2, Sparkles, Palette } from "lucide-react";
import { TIME_RANGE_PRESETS } from "../../utils/dashboardSchema";
import {
  getGlobalDashboardSettings,
  saveGlobalDashboardSettings,
  resetGlobalDashboardSettings,
  parseRefreshPresets,
} from "../../utils/dashboardSettings";
import { getAllChartThemes, resolveActiveChartTheme, getThemePalette } from "../../utils/chartThemes";
import { listInstalledMaps, removeInstalledMap } from "../../utils/geoMapRegistry";
import GeoMapManagerModal from "./GeoMapManagerModal";
import ChartThemeDesignerModal from "./ChartThemeDesignerModal";

export default function GlobalDashboardSettingsSection() {
  const [globalCfg, setGlobalCfg] = useState(() => getGlobalDashboardSettings());
  const [installedMaps, setInstalledMaps] = useState(() => listInstalledMaps());
  const [mapManagerOpen, setMapManagerOpen] = useState(false);
  const [themeDesignerOpen, setThemeDesignerOpen] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const refreshPresets = parseRefreshPresets(globalCfg.refreshIntervalPresets);
  const allChartThemes = getAllChartThemes(globalCfg.customChartThemes);
  const activeChartThemeEntry = resolveActiveChartTheme(
    globalCfg.activeChartTheme,
    globalCfg.customChartThemes
  );
  const activePalette = getThemePalette(activeChartThemeEntry);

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

  return (
    <div className="space-y-4 text-xs">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-(--color-text-primary)">
            Dashboards &amp; BI Defaults
          </h2>
          <p className="text-[11px] text-(--color-text-muted)">
            Global defaults applied across all dashboards and newly created panels.
          </p>
        </div>
        {savedToast && (
          <span className="inline-flex items-center gap-1 text-[11px] text-(--color-success)">
            <CheckCircle2 size={12} />
            Saved
          </span>
        )}
      </div>

      {/* Execution & New Dashboard Defaults */}
      <div className="rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-4 space-y-3">
        <h3 className="text-sm font-semibold text-(--color-text-primary) border-b border-(--color-border) pb-2">
          Execution &amp; New Dashboard Defaults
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <label className="flex flex-col gap-1 text-(--color-text-secondary)">
            Refresh Interval Presets (comma-separated, e.g. 5s, 15s, 30s, 1m, 5m)
            <input
              value={globalCfg.refreshIntervalPresets ?? "15s, 30s, 1m, 5m"}
              onChange={(e) => updateGlobal({ refreshIntervalPresets: e.target.value })}
              placeholder="15s, 30s, 1m, 5m"
              className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono"
            />
          </label>
          <label className="flex flex-col gap-1 text-(--color-text-secondary)">
            Default Auto-Refresh Interval
            <select
              value={Number(globalCfg.defaultRefreshIntervalSec) || 0}
              onChange={(e) =>
                updateGlobal({ defaultRefreshIntervalSec: Number(e.target.value) || 0 })
              }
              className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
            >
              <option value={0}>Off</option>
              {refreshPresets.map((p) => (
                <option key={p.sec} value={p.sec}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* Appearance & Panel UX */}
      <div className="rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-4 space-y-2.5">
        <h3 className="text-sm font-semibold text-(--color-text-primary) border-b border-(--color-border) pb-2">
          Appearance &amp; Panel Density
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
              Displays description, engine, row count, and execution latency on panel hover/header.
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
              Prevents charts and maps from hijacking mouse-wheel page scrolling until clicked.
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

      {/* Global ECharts Theme Designer */}
      <div className="rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--color-border) pb-2">
          <div className="flex items-center gap-2">
            <Palette size={14} className="text-(--color-accent)" />
            <h3 className="text-sm font-semibold text-(--color-text-primary)">
              Chart Theme (Apache ECharts)
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setThemeDesignerOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-(--color-accent) text-white font-medium hover:bg-(--color-accent-hover) cursor-pointer"
          >
            <Palette size={12} />
            Open Theme Designer
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex flex-col gap-1 text-(--color-text-secondary) min-w-[220px] flex-1">
            Active Global Theme
            <select
              value={activeChartThemeEntry.id}
              onChange={(e) => updateGlobal({ activeChartTheme: e.target.value })}
              className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
            >
              <optgroup label="Built-in Presets">
                {allChartThemes
                  .filter((t) => t.isBuiltIn)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
              </optgroup>
              {allChartThemes.some((t) => !t.isBuiltIn) && (
                <optgroup label="Custom Themes">
                  {allChartThemes
                    .filter((t) => !t.isBuiltIn)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </optgroup>
              )}
            </select>
          </label>
          <div className="flex flex-col gap-1">
            <span className="text-[11px] text-(--color-text-muted)">Palette Preview</span>
            <div className="flex items-center gap-1 px-2.5 py-2 rounded-lg bg-(--color-bg-primary) border border-(--color-border)">
              {activePalette.slice(0, 8).map((c, idx) => (
                <span
                  key={idx}
                  title={c}
                  className="w-4 h-4 rounded-sm border border-black/20"
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
        </div>
        <p className="text-[11px] text-(--color-text-muted)">
          Applies live across all dashboards. Import or export standard Apache ECharts Theme Builder JSON inside the designer.
        </p>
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

      <GeoMapManagerModal isOpen={mapManagerOpen} onClose={() => setMapManagerOpen(false)} />
      {themeDesignerOpen && (
        <ChartThemeDesignerModal
          onClose={() => setThemeDesignerOpen(false)}
          onSettingsUpdated={(next) => {
            setGlobalCfg(next);
            flashSaved();
          }}
        />
      )}
    </div>
  );
}
