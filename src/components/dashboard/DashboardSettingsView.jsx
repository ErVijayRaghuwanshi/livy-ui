import { useState, useEffect } from "react";
import { Settings, Plus, Trash2, CheckCircle2 } from "lucide-react";
import { TIME_RANGE_PRESETS } from "../../utils/dashboardSchema";
import { getGlobalDashboardSettings, parseRefreshPresets } from "../../utils/dashboardSettings";

export default function DashboardSettingsView({
  model,
  paramValues = {},
  onCommitModel,
  onAddParam,
  onChangeParam,
  onRemoveParam,
  onClearCachedResults,
}) {
  const [title, setTitle] = useState(model?.title || "");
  const [description, setDescription] = useState(model?.description || "");
  const [newKey, setNewKey] = useState("");
  const [newVal, setNewVal] = useState("");
  const [savedToast, setSavedToast] = useState(false);
  const refreshPresets = parseRefreshPresets(getGlobalDashboardSettings().refreshIntervalPresets);

  useEffect(() => {
    setTitle(model?.title || "");
    setDescription(model?.description || "");
  }, [model?.title, model?.description]);

  const flashSaved = () => {
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1400);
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
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-3.5">
        <div className="flex items-center gap-2">
          <Settings size={15} className="text-(--color-accent)" />
          <div>
            <h2 className="text-sm font-semibold text-(--color-text-primary)">
              Dashboard Settings
            </h2>
            <p className="text-[11px] text-(--color-text-muted)">
              Configure settings for this dashboard (.dashboard.json). Global defaults live in Livy UI Settings → Dashboards.
            </p>
          </div>
        </div>

        {savedToast && (
          <span className="inline-flex items-center gap-1 text-[11px] text-(--color-success)">
            <CheckCircle2 size={12} />
            Saved
          </span>
        )}
      </div>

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
              <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                Auto-Refresh Interval
                <select
                  value={Number(model?.refreshIntervalSec) || 0}
                  onChange={(e) => {
                    onCommitModel?.({
                      ...model,
                      refreshIntervalSec: Number(e.target.value) || 0,
                    });
                    flashSaved();
                  }}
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
    </div>
  );
}
