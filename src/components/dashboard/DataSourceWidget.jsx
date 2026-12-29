import { useEffect, useRef } from "react";
import { UploadCloud, Globe, Database } from "lucide-react";
import { useSharedWidgetState } from "../../hooks/useWidgetSharedState";
import FileUploadWidget from "./FileUploadWidget";
import HttpfsWidget from "./HttpfsWidget";
import DataInspectorWidget from "./DataInspectorWidget";

const MODES = [
  { id: "upload", label: "Upload File", icon: UploadCloud },
  { id: "httpfs", label: "Remote URL / API", icon: Globe },
  { id: "inspect", label: "Inspect / SQL", icon: Database },
];

/**
 * Unified Data Source widget wrapping FileUploadWidget, HttpfsWidget, and
 * DataInspectorWidget behind a single compact mode switcher.
 */
export default function DataSourceWidget({
  widget,
  parameters = {},
  dashboardCompute = null,
  onUpdateParameters,
  onRunAll,
}) {
  const widgetId = widget?.id || null;
  const configuredDefault = (() => {
    const m = String(widget?.dataSourceConfig?.defaultMode || "").toLowerCase();
    if (["upload", "httpfs", "inspect"].includes(m)) return m;
    if (widget?.httpfsConfig?.url) return "httpfs";
    if (widget?.inspectorConfig?.sources) return "inspect";
    return "upload";
  })();

  const [mode, setMode] = useSharedWidgetState(widgetId, "dsMode", configuredDefault);
  const prevDefaultRef = useRef(configuredDefault);

  useEffect(() => {
    if (prevDefaultRef.current !== configuredDefault) {
      prevDefaultRef.current = configuredDefault;
      setMode(configuredDefault);
    }
  }, [configuredDefault, setMode]);

  return (
    <div className="flex flex-col h-full min-h-0 gap-2">
      {/* Compact Mode Switcher Strip */}
      <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) w-fit shrink-0">
        {MODES.map((m) => {
          const Icon = m.icon;
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                active
                  ? "bg-(--color-bg-elevated) text-(--color-text-primary) border border-(--color-border) shadow-xs"
                  : "text-(--color-text-muted) hover:text-(--color-text-primary) border border-transparent"
              }`}
            >
              <Icon size={12} className={active ? "text-(--color-accent)" : ""} />
              <span>{m.label}</span>
            </button>
          );
        })}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
        {mode === "upload" ? (
          <FileUploadWidget
            widget={widget}
            parameters={parameters}
            dashboardCompute={dashboardCompute}
            onUpdateParameters={onUpdateParameters}
            onRunAll={onRunAll}
          />
        ) : mode === "httpfs" ? (
          <HttpfsWidget
            widget={widget}
            dashboardCompute={dashboardCompute}
            onRunAll={onRunAll}
          />
        ) : (
          <DataInspectorWidget
            widget={widget}
            dashboardCompute={dashboardCompute}
          />
        )}
      </div>
    </div>
  );
}
