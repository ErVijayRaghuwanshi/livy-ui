import { useState, useMemo, useRef } from "react";
import {
  X,
  Plus,
  Trash2,
  Copy,
  Upload,
  Download,
  RotateCcw,
  Check,
  Palette,
  Code2,
  SlidersHorizontal,
  ArrowLeft,
  ArrowRight,
  AlertCircle,
} from "lucide-react";
import {
  getAllChartThemes,
  slugifyThemeId,
  themeEntryToDraft,
  buildThemeFromEditorState,
  parseEChartsThemeJson,
  DEFAULT_CHART_PALETTE,
} from "../../utils/chartThemes";
import {
  getGlobalDashboardSettings,
  saveCustomChartTheme,
  deleteCustomChartTheme,
} from "../../utils/dashboardSettings";
import EChartBox from "./EChartBox";

const PREVIEW_CATEGORIES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"];

export default function ChartThemeDesignerModal({ onClose, onSettingsUpdated }) {
  const fileInputRef = useRef(null);
  const [settings, setSettings] = useState(() => getGlobalDashboardSettings());
  const allThemes = useMemo(
    () => getAllChartThemes(settings.customChartThemes),
    [settings.customChartThemes]
  );

  const initialEntry =
    allThemes.find((t) => t.id === settings.activeChartTheme) || allThemes[0];

  const [selectedId, setSelectedId] = useState(initialEntry.id);
  const [draft, setDraft] = useState(() => themeEntryToDraft(initialEntry));
  const [mode, setMode] = useState("visual"); // "visual" | "json"
  const [rawJson, setRawJson] = useState(() =>
    JSON.stringify(buildThemeFromEditorState(themeEntryToDraft(initialEntry)), null, 2)
  );
  const [jsonError, setJsonError] = useState(null);
  const [notice, setNotice] = useState(null);

  const selectedEntry = allThemes.find((t) => t.id === selectedId) || allThemes[0];

  const previewTheme = useMemo(() => {
    if (mode === "json") {
      try {
        return parseEChartsThemeJson(rawJson, draft.name).theme;
      } catch {
        return buildThemeFromEditorState(draft);
      }
    }
    return buildThemeFromEditorState(draft);
  }, [mode, rawJson, draft]);

  const flashNotice = (type, message) => {
    setNotice({ type, message });
    setTimeout(() => setNotice(null), 2600);
  };

  const selectTheme = (entry) => {
    setSelectedId(entry.id);
    const nextDraft = themeEntryToDraft(entry);
    setDraft(nextDraft);
    setRawJson(JSON.stringify(entry.theme || buildThemeFromEditorState(nextDraft), null, 2));
    setJsonError(null);
  };

  const updateDraft = (patch) => {
    setDraft((prev) => {
      const next = { ...prev, ...patch };
      setRawJson(JSON.stringify(buildThemeFromEditorState(next), null, 2));
      setJsonError(null);
      return next;
    });
  };

  const handleModeSwitch = (nextMode) => {
    if (nextMode === "json") {
      setRawJson(JSON.stringify(buildThemeFromEditorState(draft), null, 2));
      setJsonError(null);
      setMode("json");
      return;
    }
    // Sync valid JSON back into visual controls when returning
    try {
      const parsed = parseEChartsThemeJson(rawJson, draft.name);
      setDraft(themeEntryToDraft({ id: draft.id, name: draft.name, theme: parsed.theme }));
      setJsonError(null);
    } catch {
      // keep previous visual draft
    }
    setMode("visual");
  };

  const handleNewTheme = () => {
    const fresh = {
      id: "",
      name: "My Custom Theme",
      palette: [...DEFAULT_CHART_PALETTE],
      inheritBg: true,
      backgroundColor: "#121314",
      inheritText: true,
      textColor: "#bcbebf",
      fontFamily: "",
      axisLineColor: "",
      splitLineShow: true,
      splitLineColor: "",
      barRadius: 4,
      lineWidth: 2,
      lineSmooth: false,
      inheritTooltip: true,
      tooltipBg: "#18191a",
      tooltipBorder: "#242526",
      tooltipText: "#bcbebf",
    };
    setSelectedId("__new__");
    setDraft(fresh);
    setRawJson(JSON.stringify(buildThemeFromEditorState(fresh), null, 2));
    setJsonError(null);
    setMode("visual");
  };

  const handleDuplicate = () => {
    const dup = {
      ...draft,
      id: "",
      name: `${selectedEntry?.name || draft.name || "Theme"} Copy`,
    };
    setSelectedId("__new__");
    setDraft(dup);
    setRawJson(JSON.stringify(buildThemeFromEditorState(dup), null, 2));
    setJsonError(null);
    flashNotice("info", "Created editable copy — click Save to keep it.");
  };

  const handleDelete = () => {
    if (!selectedEntry || selectedEntry.isBuiltIn) return;
    const nextSettings = deleteCustomChartTheme(selectedEntry.id);
    setSettings(nextSettings);
    onSettingsUpdated?.(nextSettings);
    const fallback = getAllChartThemes(nextSettings.customChartThemes)[0];
    selectTheme(fallback);
    flashNotice("info", `Deleted "${selectedEntry.name}".`);
  };

  const handleSave = (activate = false) => {
    const cleanName = String(draft.name || "").trim() || "Custom Theme";
    let themeObj;
    if (mode === "json") {
      try {
        themeObj = parseEChartsThemeJson(rawJson, cleanName).theme;
        setJsonError(null);
      } catch (err) {
        setJsonError(err.message);
        return;
      }
    } else {
      themeObj = buildThemeFromEditorState(draft);
    }

    const existingCustomId =
      draft.id && !allThemes.some((t) => t.isBuiltIn && t.id === draft.id) ? draft.id : null;
    const id = existingCustomId || `${slugifyThemeId(cleanName)}-${Date.now().toString(36).slice(-4)}`;

    const nextSettings = saveCustomChartTheme({ id, name: cleanName, theme: themeObj }, activate);
    setSettings(nextSettings);
    onSettingsUpdated?.(nextSettings);
    setSelectedId(id);
    setDraft((prev) => ({ ...prev, id, name: cleanName }));
    flashNotice(
      "success",
      activate ? `Saved & applied "${cleanName}" globally.` : `Saved "${cleanName}".`
    );
  };

  const handleExportJson = () => {
    let themeObj;
    try {
      themeObj =
        mode === "json"
          ? parseEChartsThemeJson(rawJson, draft.name).theme
          : buildThemeFromEditorState(draft);
    } catch (err) {
      flashNotice("error", err.message);
      return;
    }
    const payload = JSON.stringify(
      { themeName: draft.name || "custom-theme", theme: themeObj },
      null,
      2
    );
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slugifyThemeId(draft.name || "echarts-theme")}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    flashNotice("success", "Exported ECharts theme JSON.");
  };

  const handleImportFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = parseEChartsThemeJson(
          String(reader.result || ""),
          file.name.replace(/\.json$/i, "")
        );
        const nextDraft = themeEntryToDraft({ id: "", name: parsed.name, theme: parsed.theme });
        setSelectedId("__new__");
        setDraft(nextDraft);
        setRawJson(JSON.stringify(parsed.theme, null, 2));
        setJsonError(null);
        flashNotice("success", `Imported "${parsed.name}" — click Save to keep it.`);
      } catch (err) {
        flashNotice("error", err.message);
      }
    };
    reader.readAsText(file);
  };

  const updateSwatch = (idx, value) => {
    const next = [...draft.palette];
    next[idx] = value;
    updateDraft({ palette: next });
  };

  const moveSwatch = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= draft.palette.length) return;
    const next = [...draft.palette];
    [next[idx], next[target]] = [next[target], next[idx]];
    updateDraft({ palette: next });
  };

  const barOption = useMemo(
    () => (tokens) => ({
      tooltip: { trigger: "axis" },
      legend: { top: 2, textStyle: { color: tokens.textMuted, fontSize: 10 } },
      grid: { top: 28, right: 12, bottom: 24, left: 32 },
      xAxis: {
        type: "category",
        data: PREVIEW_CATEGORIES,
        axisLabel: { color: tokens.textMuted, fontSize: 10 },
      },
      yAxis: {
        type: "value",
        axisLabel: { color: tokens.textMuted, fontSize: 10 },
        splitLine: { lineStyle: { color: tokens.border, type: "dashed" } },
      },
      series: [
        { name: "Direct", type: "bar", data: [42, 58, 49, 71, 64, 83] },
        { name: "Organic", type: "bar", data: [28, 34, 41, 46, 52, 59] },
        { name: "Paid", type: "bar", data: [18, 22, 19, 31, 29, 37] },
      ],
    }),
    []
  );

  const lineOption = useMemo(
    () => (tokens) => ({
      tooltip: { trigger: "axis" },
      legend: { top: 2, textStyle: { color: tokens.textMuted, fontSize: 10 } },
      grid: { top: 28, right: 12, bottom: 24, left: 32 },
      xAxis: {
        type: "category",
        data: PREVIEW_CATEGORIES,
        axisLabel: { color: tokens.textMuted, fontSize: 10 },
      },
      yAxis: {
        type: "value",
        axisLabel: { color: tokens.textMuted, fontSize: 10 },
        splitLine: { lineStyle: { color: tokens.border, type: "dashed" } },
      },
      series: [
        { name: "Revenue", type: "line", areaStyle: { opacity: 0.14 }, data: [120, 138, 132, 165, 182, 210] },
        { name: "Cost", type: "line", areaStyle: { opacity: 0.1 }, data: [72, 81, 79, 95, 99, 108] },
        { name: "Margin", type: "line", data: [48, 57, 53, 70, 83, 102] },
      ],
    }),
    []
  );

  const pieOption = useMemo(
    () => (tokens) => ({
      tooltip: { trigger: "item" },
      legend: { bottom: 0, textStyle: { color: tokens.textMuted, fontSize: 10 } },
      series: [
        {
          name: "Share",
          type: "pie",
          radius: ["42%", "68%"],
          center: ["50%", "44%"],
          label: { show: false },
          data: [
            { value: 38, name: "Compute" },
            { value: 26, name: "Storage" },
            { value: 18, name: "Network" },
            { value: 11, name: "Cache" },
            { value: 7, name: "Other" },
          ],
        },
      ],
    }),
    []
  );

  const radarOption = useMemo(
    () => (tokens) => ({
      tooltip: {},
      radar: {
        radius: "62%",
        axisName: { color: tokens.textMuted, fontSize: 10 },
        indicator: [
          { name: "Speed", max: 100 },
          { name: "Cost", max: 100 },
          { name: "Scale", max: 100 },
          { name: "Reliability", max: 100 },
          { name: "DX", max: 100 },
        ],
      },
      series: [
        {
          type: "radar",
          data: [
            { value: [86, 74, 92, 88, 90], name: "Cluster A", areaStyle: { opacity: 0.18 } },
            { value: [68, 88, 70, 82, 76], name: "Cluster B", areaStyle: { opacity: 0.14 } },
          ],
        },
      ],
    }),
    []
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 sm:p-5">
      <div className="flex flex-col w-full max-w-6xl h-[88vh] rounded-2xl border border-(--color-border) bg-(--color-bg-primary) shadow-2xl overflow-hidden text-xs">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-(--color-border) bg-(--color-bg-secondary) shrink-0">
          <div className="flex items-center gap-2">
            <Palette size={16} className="text-(--color-accent)" />
            <div>
              <h2 className="text-sm font-semibold text-(--color-text-primary)">
                ECharts Theme Designer
              </h2>
              <p className="text-[11px] text-(--color-text-muted)">
                Global chart styling — compatible with official Apache ECharts Theme Builder JSON.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) text-(--color-text-primary) cursor-pointer"
            >
              <Upload size={12} />
              Import JSON
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) text-(--color-text-primary) cursor-pointer"
            >
              <Download size={12} />
              Export JSON
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-(--color-bg-tertiary) text-(--color-text-muted) hover:text-(--color-text-primary) cursor-pointer"
              title="Close"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Theme Selector Strip */}
        <div className="flex items-center gap-1.5 px-4 py-2 border-b border-(--color-border) bg-(--color-bg-secondary)/60 overflow-x-auto shrink-0">
          {allThemes.map((t) => {
            const active = settings.activeChartTheme === t.id;
            const selected = selectedId === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => selectTheme(t)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border shrink-0 cursor-pointer transition-colors ${
                  selected
                    ? "border-(--color-accent) bg-(--color-accent)/15 text-(--color-text-primary)"
                    : "border-(--color-border) bg-(--color-bg-primary) text-(--color-text-secondary) hover:text-(--color-text-primary)"
                }`}
              >
                <span className="flex items-center gap-0.5">
                  {(t.theme?.color || DEFAULT_CHART_PALETTE).slice(0, 4).map((c, idx) => (
                    <span
                      key={idx}
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </span>
                <span className="font-medium">{t.name}</span>
                {active && (
                  <span className="text-[9px] px-1 rounded bg-emerald-500/20 text-emerald-400">
                    Active
                  </span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={handleNewTheme}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-dashed border-(--color-border) hover:border-(--color-accent) text-(--color-text-muted) hover:text-(--color-text-primary) shrink-0 cursor-pointer"
          >
            <Plus size={12} />
            New
          </button>
        </div>

        {/* Main Split Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Left Pane: Controls */}
          <div className="lg:col-span-5 flex flex-col min-h-0 border-r border-(--color-border) bg-(--color-bg-secondary)/30 overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-4 py-2 border-b border-(--color-border) shrink-0">
              <div className="inline-flex items-center p-0.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border)">
                <button
                  type="button"
                  onClick={() => handleModeSwitch("visual")}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md cursor-pointer ${
                    mode === "visual"
                      ? "bg-(--color-bg-elevated) text-(--color-text-primary)"
                      : "text-(--color-text-muted) hover:text-(--color-text-primary)"
                  }`}
                >
                  <SlidersHorizontal size={11} />
                  Visual
                </button>
                <button
                  type="button"
                  onClick={() => handleModeSwitch("json")}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md cursor-pointer ${
                    mode === "json"
                      ? "bg-(--color-bg-elevated) text-(--color-text-primary)"
                      : "text-(--color-text-muted) hover:text-(--color-text-primary)"
                  }`}
                >
                  <Code2 size={11} />
                  JSON
                </button>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleDuplicate}
                  title="Duplicate into editable custom theme"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-(--color-border) bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) text-(--color-text-secondary) cursor-pointer"
                >
                  <Copy size={11} />
                  Duplicate
                </button>
                {!selectedEntry?.isBuiltIn && selectedId !== "__new__" && (
                  <button
                    type="button"
                    onClick={handleDelete}
                    title="Delete custom theme"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-(--color-error)/40 text-(--color-error) hover:bg-(--color-error)/10 cursor-pointer"
                  >
                    <Trash2 size={11} />
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
              {/* Theme Name */}
              <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                Theme Name
                <input
                  value={draft.name}
                  onChange={(e) => updateDraft({ name: e.target.value })}
                  placeholder="My Brand Theme"
                  className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) outline-none focus:border-(--color-accent)"
                />
              </label>

              {mode === "json" ? (
                <div className="space-y-2 flex flex-col">
                  {jsonError && (
                    <div className="flex items-start gap-1.5 p-2 rounded-lg border border-(--color-error)/40 bg-(--color-error)/10 text-[11px] text-(--color-error)">
                      <AlertCircle size={13} className="shrink-0 mt-0.5" />
                      <span>{jsonError}</span>
                    </div>
                  )}
                  <textarea
                    value={rawJson}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRawJson(val);
                      try {
                        parseEChartsThemeJson(val, draft.name);
                        setJsonError(null);
                      } catch (err) {
                        setJsonError(err.message);
                      }
                    }}
                    spellCheck={false}
                    className="w-full h-96 p-3 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono text-[11px] leading-relaxed outline-none focus:border-(--color-accent) resize-none"
                  />
                </div>
              ) : (
                <>
                  {/* Series Color Palette */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-(--color-text-primary)">
                        Series Color Palette ({draft.palette.length})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft({ palette: [...draft.palette, "#38bdf8"] })
                        }
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-(--color-bg-tertiary) hover:bg-(--color-bg-elevated) text-(--color-text-primary) cursor-pointer"
                      >
                        <Plus size={11} />
                        Add
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {draft.palette.map((color, idx) => (
                        <div key={idx} className="flex items-center gap-1.5">
                          <input
                            type="color"
                            value={/^#[0-9a-f]{6}$/i.test(color) ? color : "#0078d4"}
                            onChange={(e) => updateSwatch(idx, e.target.value)}
                            className="w-7 h-7 rounded border border-(--color-border) bg-transparent cursor-pointer shrink-0"
                          />
                          <input
                            value={color}
                            onChange={(e) => updateSwatch(idx, e.target.value)}
                            className="flex-1 px-2 py-1 rounded bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => moveSwatch(idx, -1)}
                            disabled={idx === 0}
                            className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) disabled:opacity-30 cursor-pointer"
                            title="Move up"
                          >
                            <ArrowLeft size={11} />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveSwatch(idx, 1)}
                            disabled={idx === draft.palette.length - 1}
                            className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) disabled:opacity-30 cursor-pointer"
                            title="Move down"
                          >
                            <ArrowRight size={11} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (draft.palette.length <= 1) return;
                              updateDraft({
                                palette: draft.palette.filter((_, i) => i !== idx),
                              });
                            }}
                            disabled={draft.palette.length <= 1}
                            className="p-1 rounded hover:bg-(--color-error)/15 text-(--color-text-muted) hover:text-(--color-error) disabled:opacity-30 cursor-pointer"
                            title="Remove color"
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Series Styling */}
                  <div className="space-y-2.5 pt-2 border-t border-(--color-border)">
                    <span className="font-semibold text-(--color-text-primary)">
                      Series Styling
                    </span>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                        <span>Bar Corner Radius ({draft.barRadius}px)</span>
                        <input
                          type="range"
                          min={0}
                          max={12}
                          value={draft.barRadius}
                          onChange={(e) =>
                            updateDraft({ barRadius: Number(e.target.value) || 0 })
                          }
                          className="accent-(--color-accent)"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                        <span>Line Width ({draft.lineWidth}px)</span>
                        <input
                          type="range"
                          min={1}
                          max={5}
                          step={0.5}
                          value={draft.lineWidth}
                          onChange={(e) =>
                            updateDraft({ lineWidth: Number(e.target.value) || 2 })
                          }
                          className="accent-(--color-accent)"
                        />
                      </label>
                    </div>
                    <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-(--color-bg-primary) border border-(--color-border) cursor-pointer">
                      <span className="text-(--color-text-primary)">Smooth line curves</span>
                      <input
                        type="checkbox"
                        checked={draft.lineSmooth}
                        onChange={(e) => updateDraft({ lineSmooth: e.target.checked })}
                        className="accent-(--color-accent)"
                      />
                    </label>
                  </div>

                  {/* Surface & Typography */}
                  <div className="space-y-2.5 pt-2 border-t border-(--color-border)">
                    <span className="font-semibold text-(--color-text-primary)">
                      Canvas, Axes &amp; Tooltip
                    </span>
                    <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-(--color-bg-primary) border border-(--color-border) cursor-pointer">
                      <span className="text-(--color-text-primary)">
                        Inherit app Dark/Light background
                      </span>
                      <input
                        type="checkbox"
                        checked={draft.inheritBg}
                        onChange={(e) => updateDraft({ inheritBg: e.target.checked })}
                        className="accent-(--color-accent)"
                      />
                    </label>
                    {!draft.inheritBg && (
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={draft.backgroundColor}
                          onChange={(e) => updateDraft({ backgroundColor: e.target.value })}
                          className="w-7 h-7 rounded border border-(--color-border) bg-transparent cursor-pointer"
                        />
                        <input
                          value={draft.backgroundColor}
                          onChange={(e) => updateDraft({ backgroundColor: e.target.value })}
                          className="flex-1 px-2 py-1 rounded bg-(--color-bg-primary) border border-(--color-border) font-mono text-[11px] text-(--color-text-primary)"
                        />
                      </div>
                    )}
                    <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-(--color-bg-primary) border border-(--color-border) cursor-pointer">
                      <span className="text-(--color-text-primary)">Show grid split lines</span>
                      <input
                        type="checkbox"
                        checked={draft.splitLineShow}
                        onChange={(e) => updateDraft({ splitLineShow: e.target.checked })}
                        className="accent-(--color-accent)"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 p-2 rounded-lg bg-(--color-bg-primary) border border-(--color-border) cursor-pointer">
                      <span className="text-(--color-text-primary)">
                        Inherit default tooltip colors
                      </span>
                      <input
                        type="checkbox"
                        checked={draft.inheritTooltip}
                        onChange={(e) => updateDraft({ inheritTooltip: e.target.checked })}
                        className="accent-(--color-accent)"
                      />
                    </label>
                    {!draft.inheritTooltip && (
                      <div className="grid grid-cols-3 gap-2">
                        <label className="flex flex-col gap-1 text-[10px] text-(--color-text-muted)">
                          Tooltip BG
                          <input
                            type="color"
                            value={draft.tooltipBg}
                            onChange={(e) => updateDraft({ tooltipBg: e.target.value })}
                            className="w-full h-7 rounded border border-(--color-border) bg-transparent cursor-pointer"
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-[10px] text-(--color-text-muted)">
                          Border
                          <input
                            type="color"
                            value={draft.tooltipBorder}
                            onChange={(e) => updateDraft({ tooltipBorder: e.target.value })}
                            className="w-full h-7 rounded border border-(--color-border) bg-transparent cursor-pointer"
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-[10px] text-(--color-text-muted)">
                          Text
                          <input
                            type="color"
                            value={draft.tooltipText}
                            onChange={(e) => updateDraft({ tooltipText: e.target.value })}
                            className="w-full h-7 rounded border border-(--color-border) bg-transparent cursor-pointer"
                          />
                        </label>
                      </div>
                    )}
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Font Family (optional)
                      <input
                        value={draft.fontFamily}
                        onChange={(e) => updateDraft({ fontFamily: e.target.value })}
                        placeholder="Inter, system-ui, sans-serif"
                        className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      />
                    </label>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Right Pane: Live 2×2 Preview */}
          <div className="lg:col-span-7 flex flex-col min-h-0 p-4 overflow-y-auto bg-(--color-bg-primary)">
            <div className="flex items-center justify-between mb-3">
              <span className="font-semibold text-(--color-text-primary)">Live Preview</span>
              <span className="text-[11px] text-(--color-text-muted)">
                Changes here won&apos;t affect open dashboards until you Save &amp; Apply.
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 min-h-[420px]">
              <div className="flex flex-col rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-3 min-h-[200px]">
                <div className="text-[11px] font-medium text-(--color-text-secondary) mb-1">
                  Bar Chart
                </div>
                <div className="flex-1 min-h-[160px]">
                  <EChartBox getOption={barOption} themeOverride={previewTheme} className="w-full h-full" />
                </div>
              </div>
              <div className="flex flex-col rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-3 min-h-[200px]">
                <div className="text-[11px] font-medium text-(--color-text-secondary) mb-1">
                  Line / Area Chart
                </div>
                <div className="flex-1 min-h-[160px]">
                  <EChartBox getOption={lineOption} themeOverride={previewTheme} className="w-full h-full" />
                </div>
              </div>
              <div className="flex flex-col rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-3 min-h-[200px]">
                <div className="text-[11px] font-medium text-(--color-text-secondary) mb-1">
                  Donut / Pie Chart
                </div>
                <div className="flex-1 min-h-[160px]">
                  <EChartBox getOption={pieOption} themeOverride={previewTheme} className="w-full h-full" />
                </div>
              </div>
              <div className="flex flex-col rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-3 min-h-[200px]">
                <div className="text-[11px] font-medium text-(--color-text-secondary) mb-1">
                  Radar Chart
                </div>
                <div className="flex-1 min-h-[160px]">
                  <EChartBox getOption={radarOption} themeOverride={previewTheme} className="w-full h-full" />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-(--color-border) bg-(--color-bg-secondary) shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => selectTheme(selectedEntry)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) text-(--color-text-secondary) cursor-pointer"
            >
              <RotateCcw size={12} />
              Reset Draft
            </button>
            {notice && (
              <span
                className={`text-[11px] ${
                  notice.type === "error"
                    ? "text-(--color-error)"
                    : notice.type === "info"
                    ? "text-(--color-text-secondary)"
                    : "text-(--color-success)"
                }`}
              >
                {notice.message}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleSave(false)}
              className="px-3 py-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) text-(--color-text-primary) font-medium cursor-pointer"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => handleSave(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-(--color-accent) hover:bg-(--color-accent-hover) text-white font-medium cursor-pointer"
            >
              <Check size={13} />
              Save &amp; Apply Globally
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
