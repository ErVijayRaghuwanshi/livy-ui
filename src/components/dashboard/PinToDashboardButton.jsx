import { useState, useRef, useEffect } from "react";
import { LayoutDashboard, Check } from "lucide-react";
import { v4 as uuidv4 } from "uuid";
import { useSqlFiles } from "../../context/SqlFilesContext";
import {
  isDashboardFile,
  normalizeResultSnapshot,
  inferWidgetMapping,
  createDefaultDashboard,
  serializeDashboardContent,
} from "../../utils/dashboardSchema";

export default function PinToDashboardButton({ result, hideText = false }) {
  const { files, addFile, appendWidgetToDashboard } = useSqlFiles();
  const [open, setOpen] = useState(false);
  const [widgetType, setWidgetType] = useState("table");
  const [widgetTitle, setWidgetTitle] = useState("");
  const [pinned, setPinned] = useState(false);
  const popRef = useRef(null);

  const dashboardFiles = (files || []).filter((f) => isDashboardFile(f));
  const previewFields = result?.data?.["application/json"]?.schema?.fields || [];
  const inferredPreview = inferWidgetMapping(
    previewFields.map((f) => ({
      name: typeof f === "string" ? f : f.name || String(f),
      type: typeof f === "object" && f.type ? String(f.type) : "string",
    })),
    widgetType
  );

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e) => {
      if (popRef.current && !popRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  const buildWidget = () => {
    const snapshot = normalizeResultSnapshot(result);
    const fields = snapshot?.fields || [];
    return {
      id: uuidv4(),
      title: widgetTitle.trim() || "Pinned Query Result",
      type: widgetType,
      sql: result?.sql || "",
      compute: { engine: "auto", hostId: null, database: "" },
      mapping: inferWidgetMapping(fields, widgetType),
      layout: { colSpan: widgetType === "kpi" ? 1 : 2, rowSpan: 1 },
      cachedResult: snapshot,
    };
  };

  const handlePinExisting = async (dashFile) => {
    const widget = buildWidget();
    await appendWidgetToDashboard(dashFile.id, widget);
    setPinned(true);
    setOpen(false);
    setTimeout(() => setPinned(false), 2000);
  };

  const handlePinNew = async () => {
    const widget = buildWidget();
    const model = createDefaultDashboard("Pinned Dashboard");
    model.widgets = [widget];
    await addFile({
      fileType: "dashboard",
      content: serializeDashboardContent(model),
    });
    setPinned(true);
    setOpen(false);
    setTimeout(() => setPinned(false), 2000);
  };

  return (
    <div ref={popRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1 h-7 px-2 rounded border border-(--color-border) bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) text-xs text-(--color-text-secondary) hover:text-(--color-text-primary) transition-colors cursor-pointer"
        title="Pin query & result to a Dashboard"
      >
        {pinned ? (
          <Check size={12} className="text-(--color-success)" />
        ) : (
          <LayoutDashboard size={12} className="text-indigo-400" />
        )}
        {!hideText && <span>{pinned ? "Pinned" : "Pin"}</span>}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1.5 z-50 w-64 rounded-xl border border-(--color-border) bg-(--color-bg-secondary) shadow-2xl p-3 space-y-2.5 text-xs">
          <div className="font-semibold text-(--color-text-primary)">
            Pin to Dashboard
          </div>

          <input
            value={widgetTitle}
            onChange={(e) => setWidgetTitle(e.target.value)}
            placeholder="Widget title (optional)"
            className="w-full px-2 py-1 rounded-md bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
          />

          <select
            value={widgetType}
            onChange={(e) => setWidgetType(e.target.value)}
            className="w-full px-2 py-1 rounded-md bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary)"
          >
            <option value="table">Data Table</option>
            <option value="kpi">KPI Card</option>
            <option value="bar">Bar Chart</option>
            <option value="horizontal_bar">Horizontal Bar</option>
            <option value="line">Line Chart</option>
            <option value="area">Area Chart</option>
            <option value="pie">Donut / Pie</option>
            <option value="gauge">Radial Gauge</option>
            <option value="heatmap">Matrix Heatmap</option>
            <option value="scatter">Scatter Plot</option>
            <option value="funnel">Funnel</option>
          </select>

          {widgetType === "kpi" && inferredPreview.valueField && (
            <div className="text-[11px] font-mono text-(--color-text-muted) truncate">
              Value: {inferredPreview.valueField}
            </div>
          )}
          {(widgetType === "bar" ||
            widgetType === "line" ||
            widgetType === "area" ||
            widgetType === "pie") &&
            inferredPreview.xField && (
              <div className="text-[11px] font-mono text-(--color-text-muted) truncate">
                X: {inferredPreview.xField} · Y: {(inferredPreview.yFields || []).join(", ")}
              </div>
            )}

          <div className="space-y-1 max-h-36 overflow-y-auto pt-1 border-t border-(--color-border)">
            {dashboardFiles.map((df) => (
              <button
                key={df.id}
                type="button"
                onClick={() => handlePinExisting(df)}
                className="w-full text-left px-2 py-1.5 rounded-md hover:bg-(--color-bg-tertiary) text-(--color-text-primary) truncate cursor-pointer"
              >
                + {df.name}
              </button>
            ))}
            <button
              type="button"
              onClick={handlePinNew}
              className="w-full text-left px-2 py-1.5 rounded-md bg-(--color-accent)/15 text-(--color-accent) hover:bg-(--color-accent)/25 font-medium cursor-pointer"
            >
              + Create New Dashboard
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
