import { useState, useEffect } from "react";
import { X, Play, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { v4 as uuidv4 } from "uuid";
import { WIDGET_TYPES, inferWidgetMapping } from "../../utils/dashboardSchema";
import { runDashboardWidgetQuery } from "../../utils/dashboardRunner";
import { useLivy } from "../../context/LivyContext";
import { listInstalledMaps } from "../../utils/geoMapRegistry";
import GeoMapManagerModal from "./GeoMapManagerModal";

export default function WidgetEditorModal({
  isOpen,
  widget,
  parameters = {},
  timeRange = null,
  onClose,
  onSave,
}) {
  const { hosts, activeHost, sessionId, sessionState } = useLivy();

  const [title, setTitle] = useState("");
  const [type, setType] = useState("bar");
  const [sql, setSql] = useState("");
  const [markdown, setMarkdown] = useState("");
  const [engine, setEngine] = useState("auto");
  const [database, setDatabase] = useState("");
  const [colSpan, setColSpan] = useState(2);
  const [xField, setXField] = useState("");
  const [yFieldsText, setYFieldsText] = useState("");
  const [valueField, setValueField] = useState("");
  const [deltaField, setDeltaField] = useState("");
  const [yFieldSingle, setYFieldSingle] = useState("");
  const [labelField, setLabelField] = useState("");
  const [mapName, setMapName] = useState("");
  const [mapManagerOpen, setMapManagerOpen] = useState(false);
  const [installedMaps, setInstalledMaps] = useState([]);
  const [gaugeMin, setGaugeMin] = useState(0);
  const [gaugeMax, setGaugeMax] = useState(100);
  const [gaugeSuffix, setGaugeSuffix] = useState("%");

  const [previewResult, setPreviewResult] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    setTitle(widget?.title || "New Widget");
    setType(widget?.type || "bar");
    setSql(widget?.sql || "SELECT 1 AS category, 100 AS value");
    setMarkdown(widget?.markdown || "### Notes\nWrite markdown here.");
    setEngine(widget?.compute?.engine || "auto");
    setDatabase(widget?.compute?.database || "");
    setColSpan(widget?.layout?.colSpan || (widget?.type === "kpi" ? 1 : 2));
    setXField(widget?.mapping?.xField || "");
    setYFieldsText(
      Array.isArray(widget?.mapping?.yFields) ? widget.mapping.yFields.join(", ") : ""
    );
    setValueField(widget?.mapping?.valueField || "");
    setDeltaField(widget?.mapping?.deltaField || "");
    setYFieldSingle(widget?.mapping?.yField || "");
    setLabelField(widget?.mapping?.labelField || "");
    setMapName(widget?.mapping?.mapName || "");
    setInstalledMaps(listInstalledMaps());
    setGaugeMin(widget?.mapping?.min ?? 0);
    setGaugeMax(widget?.mapping?.max ?? 100);
    setGaugeSuffix(widget?.mapping?.suffix ?? "%");
    setPreviewResult(widget?.cachedResult || null);
    setPreviewError(null);
  }, [isOpen, widget]);

  if (!isOpen) return null;

  const detectedFields = previewResult?.fields || [];

  const handleRunPreview = async () => {
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const res = await runDashboardWidgetQuery({
        widget: {
          sql,
          compute: { engine, hostId: widget?.compute?.hostId || null, database: database.trim() },
        },
        parameters,
        timeRange,
        hosts,
        activeHost,
        sessionId,
        sessionState,
      });
      setPreviewResult(res);

      // Auto-populate empty mappings from detected fields
      if (res?.fields?.length > 0) {
        const inferred = inferWidgetMapping(res.fields, type);
        if (type === "kpi") {
          if (!valueField && inferred.valueField) setValueField(inferred.valueField);
          if (!deltaField && inferred.deltaField) setDeltaField(inferred.deltaField);
        } else if (type !== "table" && type !== "markdown") {
          if (!xField && inferred.xField) setXField(inferred.xField);
          if (!yFieldSingle && inferred.yField) setYFieldSingle(inferred.yField);
          if (!valueField && inferred.valueField) setValueField(inferred.valueField);
          if (!labelField && inferred.labelField) setLabelField(inferred.labelField);
          if (!yFieldsText && inferred.yFields?.length) setYFieldsText(inferred.yFields.join(", "));
        }
      }
    } catch (err) {
      setPreviewError(err?.message || "Preview query failed");
    } finally {
      setPreviewLoading(false);
    }
  };

  const toggleYFieldChip = (fieldName) => {
    const current = yFieldsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const exists = current.includes(fieldName);
    const next = exists
      ? current.filter((c) => c !== fieldName)
      : [...current, fieldName];
    setYFieldsText(next.join(", "));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const yFields = yFieldsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const nextWidget = {
      ...(widget || {}),
      id: widget?.id || uuidv4(),
      title: title.trim() || "Untitled Widget",
      type,
      sql: type === "markdown" ? "" : sql,
      markdown: type === "markdown" ? markdown : "",
      compute: {
        engine,
        hostId: widget?.compute?.hostId || null,
        database: database.trim(),
      },
      mapping:
        type === "kpi"
          ? { valueField: valueField.trim(), deltaField: deltaField.trim(), format: "number" }
          : type === "gauge" || type === "grade_gauge"
          ? {
              valueField: valueField.trim(),
              min: Number(gaugeMin) || 0,
              max: Number(gaugeMax) || 100,
              suffix: gaugeSuffix,
            }
          : type === "heatmap" || type === "graph" || type === "sankey" || type === "tree" || type === "radial_tree"
          ? {
              xField: xField.trim(),
              yField: yFieldSingle.trim(),
              valueField: valueField.trim(),
            }
          : type === "calendar"
          ? {
              xField: xField.trim(),
              valueField: valueField.trim(),
            }
          : type === "geo_map" || type === "bubble"
          ? {
              xField: xField.trim(),
              yField: yFieldSingle.trim(),
              valueField: valueField.trim(),
              labelField: labelField.trim(),
              ...(type === "geo_map" && mapName.trim() ? { mapName: mapName.trim() } : {}),
            }
          : { xField: xField.trim(), yFields, ...(labelField.trim() ? { labelField: labelField.trim() } : {}) },
      layout: {
        colSpan: Number(colSpan) || 2,
        rowSpan: 1,
      },
      ...(previewResult ? { cachedResult: previewResult } : {}),
    };
    onSave(nextWidget);
  };

  const selectedYList = yFieldsText
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl border border-(--color-border) bg-(--color-bg-secondary) shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-(--color-border)">
          <h2 className="text-sm font-semibold text-(--color-text-primary)">
            {widget?.id ? "Edit Dashboard Widget" : "Add Dashboard Widget"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3 text-xs max-h-[82vh] overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="sm:col-span-2 flex flex-col gap-1 text-(--color-text-secondary)">
              Widget Title
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                required
              />
            </label>
            <label className="flex flex-col gap-1 text-(--color-text-secondary)">
              Widget Type
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
              >
                {WIDGET_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="flex flex-col gap-1 text-(--color-text-secondary)">
              Compute Engine
              <select
                value={engine}
                onChange={(e) => setEngine(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
              >
                <option value="auto">Auto (Dashboard / Dialect)</option>
                <option value="spark">⚡ Apache Spark (Livy)</option>
                <option value="doris">🐬 Apache Doris</option>
                <option value="duckdb">🦆 DuckDB (In-Browser)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-(--color-text-secondary)">
              Default Database (Optional)
              <input
                value={database}
                onChange={(e) => setDatabase(e.target.value)}
                placeholder="e.g. demo_db"
                className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
              />
            </label>
            <label className="flex flex-col gap-1 text-(--color-text-secondary)">
              Grid Width (1–4 cols)
              <select
                value={colSpan}
                onChange={(e) => setColSpan(Number(e.target.value))}
                className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
              >
                <option value={1}>1 Column (Quarter)</option>
                <option value={2}>2 Columns (Half)</option>
                <option value={3}>3 Columns (Three-Quarter)</option>
                <option value={4}>4 Columns (Full Width)</option>
              </select>
            </label>
          </div>

          {type === "markdown" ? (
            <label className="flex flex-col gap-1 text-(--color-text-secondary)">
              Markdown Content
              <textarea
                rows={6}
                value={markdown}
                onChange={(e) => setMarkdown(e.target.value)}
                className="p-2.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono"
              />
            </label>
          ) : (
            <>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-(--color-text-secondary)">
                    SQL Query (supports {"{{param}}"} &amp; <code className="font-mono">$__timeFilter(col)</code>)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setSql((prev) =>
                          prev.includes("$__timeFilter")
                            ? prev
                            : `${prev.trimEnd()}\n-- Time filter example:\n-- WHERE $__timeFilter(timestamp)`
                        )
                      }
                      className="px-2 py-1 rounded-md bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) border border-(--color-border) text-[11px] font-mono text-(--color-text-muted) hover:text-(--color-text-primary) cursor-pointer"
                      title="Insert $__timeFilter(timestamp) snippet"
                    >
                      + $__timeFilter
                    </button>
                    <button
                      type="button"
                      onClick={handleRunPreview}
                    disabled={previewLoading}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-(--color-bg-tertiary) hover:bg-(--color-bg-elevated) border border-(--color-border) text-(--color-text-primary) font-medium cursor-pointer disabled:opacity-50"
                  >
                    {previewLoading ? (
                      <Loader2 size={12} className="animate-spin text-(--color-accent)" />
                    ) : (
                      <Play size={11} className="text-(--color-success)" />
                    )}
                    <span>{previewLoading ? "Running…" : "Run Preview"}</span>
                  </button>
                  </div>
                </div>
                <textarea
                  rows={5}
                  value={sql}
                  onChange={(e) => setSql(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                      e.preventDefault();
                      handleRunPreview();
                    }
                  }}
                  title="Press ⌘+Enter / Ctrl+Enter to run preview"
                  className="w-full p-2.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) font-mono"
                  required
                />
              </div>

              {previewError && (
                <div className="flex items-start gap-1.5 p-2 rounded-lg bg-(--color-error)/10 border border-(--color-error)/30 text-(--color-error)">
                  <AlertCircle size={13} className="shrink-0 mt-0.5" />
                  <span>{previewError}</span>
                </div>
              )}

              {previewResult && !previewError && (
                <div className="rounded-lg border border-(--color-border) bg-(--color-bg-primary) p-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-(--color-success)">
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 size={12} />
                      Preview: {previewResult.rowCount ?? previewResult.rows?.length ?? 0} rows
                      {previewResult.executionTimeMs !== undefined
                        ? ` (${previewResult.executionTimeMs}ms)`
                        : ""}
                    </span>
                    <span className="text-(--color-text-muted) font-mono">
                      {detectedFields.length} columns detected
                    </span>
                  </div>
                  {previewResult.rows?.length > 0 && detectedFields.length > 0 && (
                    <div className="overflow-x-auto max-h-28">
                      <table className="w-full text-left border-collapse text-[11px]">
                        <thead className="text-(--color-text-muted)">
                          <tr>
                            {detectedFields.map((f) => (
                              <th key={f.name} className="px-2 py-0.5 border-b border-(--color-border) whitespace-nowrap">
                                {f.name}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="font-mono">
                          {previewResult.rows.slice(0, 4).map((r, i) => (
                            <tr key={i} className="border-b border-(--color-border)/40 last:border-b-0">
                              {detectedFields.map((f) => (
                                <td key={f.name} className="px-2 py-0.5 whitespace-nowrap max-w-[140px] truncate">
                                  {r[f.name] === null || r[f.name] === undefined ? "NULL" : String(r[f.name])}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {(type === "kpi" || type === "gauge" || type === "grade_gauge") && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                    Value Column
                    {detectedFields.length > 0 ? (
                      <select
                        value={valueField}
                        onChange={(e) => setValueField(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      >
                        <option value="">-- Select column --</option>
                        {detectedFields.map((f) => (
                          <option key={f.name} value={f.name}>
                            {f.name} ({f.type})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        value={valueField}
                        onChange={(e) => setValueField(e.target.value)}
                        placeholder="e.g. total_calls"
                        className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      />
                    )}
                  </label>
                  {type === "kpi" ? (
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Delta / Sublabel Column (Optional)
                      {detectedFields.length > 0 ? (
                        <select
                          value={deltaField}
                          onChange={(e) => setDeltaField(e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                        >
                          <option value="">None</option>
                          {detectedFields.map((f) => (
                            <option key={f.name} value={f.name}>
                              {f.name} ({f.type})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          value={deltaField}
                          onChange={(e) => setDeltaField(e.target.value)}
                          placeholder="e.g. delta"
                          className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                        />
                      )}
                    </label>
                  ) : (
                    <div className="grid grid-cols-3 gap-2">
                      <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                        Min
                        <input
                          type="number"
                          value={gaugeMin}
                          onChange={(e) => setGaugeMin(e.target.value)}
                          className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                        Max
                        <input
                          type="number"
                          value={gaugeMax}
                          onChange={(e) => setGaugeMax(e.target.value)}
                          className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                        Suffix
                        <input
                          value={gaugeSuffix}
                          onChange={(e) => setGaugeSuffix(e.target.value)}
                          className="px-2 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                        />
                      </label>
                    </div>
                  )}
                </div>
              )}

              {(type === "heatmap" ||
                type === "graph" ||
                type === "sankey" ||
                type === "tree" ||
                type === "radial_tree" ||
                type === "calendar" ||
                type === "geo_map" ||
                type === "bubble") && (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                    {type === "graph" || type === "sankey" || type === "tree" || type === "radial_tree"
                      ? "Source / Parent Column"
                      : type === "calendar"
                      ? "Date Column (YYYY-MM-DD)"
                      : type === "geo_map"
                      ? "Longitude Column"
                      : "X Column"}
                    {detectedFields.length > 0 ? (
                      <select
                        value={xField}
                        onChange={(e) => setXField(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      >
                        <option value="">-- Select --</option>
                        {detectedFields.map((f) => (
                          <option key={f.name} value={f.name}>
                            {f.name} ({f.type})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        value={xField}
                        onChange={(e) => setXField(e.target.value)}
                        placeholder={type === "geo_map" ? "e.g. longitude" : "e.g. source"}
                        className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      />
                    )}
                  </label>
                  {type !== "calendar" && (
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      {type === "graph" || type === "sankey" || type === "tree" || type === "radial_tree"
                        ? "Target / Child Column"
                        : type === "geo_map"
                        ? "Latitude Column"
                        : "Y Column"}
                      {detectedFields.length > 0 ? (
                        <select
                          value={yFieldSingle}
                          onChange={(e) => setYFieldSingle(e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                        >
                          <option value="">-- Select --</option>
                          {detectedFields.map((f) => (
                            <option key={f.name} value={f.name}>
                              {f.name} ({f.type})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          value={yFieldSingle}
                          onChange={(e) => setYFieldSingle(e.target.value)}
                          placeholder={type === "geo_map" ? "e.g. latitude" : "e.g. target"}
                          className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                        />
                      )}
                    </label>
                  )}
                  <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                    {type === "bubble" ? "Size Column" : "Value / Weight Column"}
                    {detectedFields.length > 0 ? (
                      <select
                        value={valueField}
                        onChange={(e) => setValueField(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      >
                        <option value="">-- Select --</option>
                        {detectedFields.map((f) => (
                          <option key={f.name} value={f.name}>
                            {f.name} ({f.type})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        value={valueField}
                        onChange={(e) => setValueField(e.target.value)}
                        placeholder="e.g. calls"
                        className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      />
                    )}
                  </label>
                  {(type === "geo_map" || type === "bubble") && (
                    <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                      Label Column
                      {detectedFields.length > 0 ? (
                        <select
                          value={labelField}
                          onChange={(e) => setLabelField(e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                        >
                          <option value="">-- Optional --</option>
                          {detectedFields.map((f) => (
                            <option key={f.name} value={f.name}>
                              {f.name} ({f.type})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          value={labelField}
                          onChange={(e) => setLabelField(e.target.value)}
                          placeholder="e.g. tower_id"
                          className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                        />
                      )}
                    </label>
                  )}
                </div>
              )}

              {type === "geo_map" && (
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex flex-col gap-1 text-(--color-text-secondary) flex-1 min-w-[180px]">
                    GeoJSON Map Layer
                    <select
                      value={mapName}
                      onChange={(e) => setMapName(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                    >
                      <option value="">Auto (First Installed Map)</option>
                      {installedMaps.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.id})
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={() => setMapManagerOpen(true)}
                    className="px-3 py-1.5 rounded-lg bg-(--color-bg-tertiary) hover:bg-(--color-bg-elevated) border border-(--color-border) text-(--color-text-primary) cursor-pointer"
                  >
                    Install / Manage Maps
                  </button>
                </div>
              )}

              {(type === "bar" ||
                type === "stacked_bar" ||
                type === "horizontal_bar" ||
                type === "line" ||
                type === "area" ||
                type === "pie" ||
                type === "treemap" ||
                type === "ring_gauge" ||
                type === "radar" ||
                type === "scatter" ||
                type === "funnel") && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1 text-(--color-text-secondary)">
                    X / Label Column
                    {detectedFields.length > 0 ? (
                      <select
                        value={xField}
                        onChange={(e) => setXField(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      >
                        <option value="">-- Select X column --</option>
                        {detectedFields.map((f) => (
                          <option key={f.name} value={f.name}>
                            {f.name} ({f.type})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        value={xField}
                        onChange={(e) => setXField(e.target.value)}
                        placeholder="e.g. caller_mno"
                        className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      />
                    )}
                  </label>
                  <div className="flex flex-col gap-1 text-(--color-text-secondary)">
                    <span>Y / Value Column(s)</span>
                    {detectedFields.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5 p-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border)">
                        {detectedFields.map((f) => {
                          const active = selectedYList.includes(f.name);
                          return (
                            <button
                              key={f.name}
                              type="button"
                              onClick={() => toggleYFieldChip(f.name)}
                              className={`px-2 py-0.5 rounded text-[11px] font-mono cursor-pointer transition-colors ${
                                active
                                  ? "bg-(--color-accent) text-white"
                                  : "bg-(--color-bg-tertiary) text-(--color-text-secondary) hover:text-(--color-text-primary)"
                              }`}
                            >
                              {f.name}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <input
                        value={yFieldsText}
                        onChange={(e) => setYFieldsText(e.target.value)}
                        placeholder="e.g. calls, avg_sec"
                        className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
                      />
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-(--color-border)">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg bg-(--color-bg-tertiary) text-(--color-text-primary) cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-(--color-accent) text-white font-medium hover:bg-(--color-accent-hover) cursor-pointer"
            >
              Save Widget
            </button>
          </div>
        </form>
      </div>

      <GeoMapManagerModal
        isOpen={mapManagerOpen}
        onClose={() => {
          setMapManagerOpen(false);
          setInstalledMaps(listInstalledMaps());
        }}
        onMapSelected={(id) => {
          setMapName(id);
          setInstalledMaps(listInstalledMaps());
        }}
      />
    </div>
  );
}
