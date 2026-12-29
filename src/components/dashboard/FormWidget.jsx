import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { CheckCircle2, AlertCircle, RotateCcw, Send, Play, Loader2, ChevronDown, Check, Search } from "lucide-react";
import { useLivy } from "../../context/LivyContext";
import { runDashboardWidgetQuery, safeUrlEncode, safeUrlDecode } from "../../utils/dashboardRunner";
import { isNonSqlWidget } from "../../utils/dashboardSchema";
import { extractTableReferences } from "../../utils/tableCompute";

/**
 * Builds a lightweight SQL query to fetch distinct values for a form parameter
 * from either an explicit `optionsSql`, a `WITH base AS (...)` CTE in a sibling widget,
 * or the first referenced table in sibling widgets.
 */
function buildDynamicOptionsQuery(field, dashboardWidgets = []) {
  if (field?.optionsSql && String(field.optionsSql).trim()) {
    return String(field.optionsSql).trim();
  }
  const fname = String(field?.name || "").trim();
  if (!fname || !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(fname)) return null;

  const placeholder = `{{${fname}}}`;
  const refWidget = (dashboardWidgets || []).find(
    (w) => !isNonSqlWidget(w) && w?.sql && w.sql.includes(placeholder)
  );
  if (!refWidget?.sql) return null;

  const sql = String(refWidget.sql);

  // 1. If the sibling query defines a `WITH base AS (...)` CTE that projects `fname`, query `base`
  const withBaseMatch = sql.match(/WITH\s+base\s+AS\s*\(/i);
  if (withBaseMatch) {
    const startIdx = withBaseMatch.index + withBaseMatch[0].length;
    let depth = 1;
    let pos = startIdx;
    let inSingle = false;
    let inDouble = false;
    while (pos < sql.length && depth > 0) {
      const ch = sql[pos];
      if (ch === "'" && !inDouble) inSingle = !inSingle;
      else if (ch === '"' && !inSingle) inDouble = !inDouble;
      else if (!inSingle && !inDouble) {
        if (ch === "(") depth++;
        else if (ch === ")") depth--;
      }
      pos++;
    }
    if (depth === 0) {
      const baseBody = sql.slice(startIdx, pos - 1);
      if (new RegExp(`\\b${fname}\\b`, "i").test(baseBody)) {
        return `WITH base AS (${baseBody}) SELECT DISTINCT CAST("${fname}" AS VARCHAR) AS val FROM base WHERE "${fname}" IS NOT NULL AND TRIM(CAST("${fname}" AS VARCHAR)) <> '' ORDER BY val LIMIT 100`;
      }
    }
  }

  // 2. Fallback: query the first referenced source table directly
  const tables = extractTableReferences(sql);
  if (tables.length > 0) {
    return `SELECT DISTINCT CAST("${fname}" AS VARCHAR) AS val FROM ${tables[0]} WHERE "${fname}" IS NOT NULL AND TRIM(CAST("${fname}" AS VARCHAR)) <> '' ORDER BY val LIMIT 100`;
  }
  return null;
}

function FormSelect({ value, options = [], onChange, required = false, multiple = false }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const normalized = useMemo(
    () =>
      options.map((opt) => ({
        value: typeof opt === "object" ? String(opt.value) : String(opt),
        label: typeof opt === "object" ? String(opt.label) : String(opt),
      })),
    [options]
  );

  const selectedSet = useMemo(() => {
    if (!multiple) return null;
    const arr = Array.isArray(value)
      ? value.map((v) => String(v))
      : String(value || "")
          .split(",")
          .map((s) => s.trim())
          .filter((s) => s && s !== "ALL");
    return new Set(arr);
  }, [multiple, value]);

  const selectedLabel = useMemo(() => {
    if (!multiple) {
      return normalized.find((o) => o.value === String(value))?.label ?? (value || "Select…");
    }
    const count = selectedSet.size;
    if (count === 0) return "All (Select…)";
    const labels = normalized.filter((o) => selectedSet.has(o.value)).map((o) => o.label);
    const display = labels.length > 0 ? labels : Array.from(selectedSet);
    if (count <= 2) return display.join(", ");
    return `${count} selected (${display.slice(0, 2).join(", ")}…)`;
  }, [multiple, normalized, value, selectedSet]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return normalized;
    return normalized.filter((o) => o.label.toLowerCase().includes(q));
  }, [normalized, query]);

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setQuery("");
        }}
        aria-required={required}
        title={selectedLabel}
        className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary) text-xs text-(--color-text-primary) outline-none focus:border-(--color-accent) cursor-pointer"
      >
        <span className="truncate">{selectedLabel}</span>
        <ChevronDown size={13} className="text-(--color-text-muted) shrink-0" />
      </button>

      {open && (
        <div className="absolute left-0 top-full mt-1 z-50 w-full min-w-[180px] rounded-lg border border-(--color-border) bg-(--color-bg-primary) shadow-xl overflow-hidden">
          {normalized.length > 8 && (
            <div className="p-1.5 border-b border-(--color-border) bg-(--color-bg-secondary)">
              <div className="relative">
                <Search size={11} className="absolute left-2 top-1/2 -translate-y-1/2 text-(--color-text-muted)" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter…"
                  autoFocus
                  className="w-full pl-6 pr-2 py-1 rounded bg-(--color-bg-primary) border border-(--color-border) text-[11px] text-(--color-text-primary) outline-none focus:border-(--color-accent)"
                />
              </div>
            </div>
          )}
          <div className="max-h-52 overflow-y-auto p-1 space-y-0.5">
            {multiple && normalized.length > 0 && (
              <div className="flex items-center justify-between px-2 py-1 mb-0.5 border-b border-(--color-border)/60 text-[10px] text-(--color-text-muted)">
                <button
                  type="button"
                  onClick={() => onChange(normalized.map((o) => o.value).filter((v) => v !== "ALL"))}
                  className="hover:text-(--color-accent) cursor-pointer"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => onChange([])}
                  className="hover:text-(--color-accent) cursor-pointer"
                >
                  Clear ({selectedSet.size})
                </button>
              </div>
            )}
            {filtered.length === 0 ? (
              <div className="px-2 py-1.5 text-[11px] text-(--color-text-muted)">
                No matches
              </div>
            ) : (
              filtered.map((opt) => {
                const isSelected = multiple ? selectedSet.has(opt.value) : opt.value === String(value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      if (!multiple) {
                        onChange(opt.value);
                        setOpen(false);
                        return;
                      }
                      const next = new Set(selectedSet);
                      if (next.has(opt.value)) next.delete(opt.value);
                      else next.add(opt.value);
                      onChange(Array.from(next));
                    }}
                    title={opt.label}
                    className={`flex items-center justify-between gap-2 w-full px-2 py-1.5 rounded text-left text-xs cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-(--color-accent)/15 text-(--color-accent) font-medium"
                        : "text-(--color-text-primary) hover:bg-(--color-bg-tertiary)"
                    }`}
                  >
                    <span className="truncate">{opt.label}</span>
                    {isSelected && <Check size={12} className="shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Interactive custom form widget for dashboards.
 * Supports two modes:
 * - "parameters": updates dashboard template parameters ({{param}}) and optionally refreshes widgets.
 * - "sql_action": executes widget.sql with form field values interpolated, then optionally refreshes widgets.
 */
export default function FormWidget({
  widget,
  parameters = {},
  dashboardWidgets = [],
  dashboardCompute = null,
  onUpdateParameters,
  onExecuteSql,
  onRunAll,
}) {
  const { hosts, activeHost, sessionId, sessionState } = useLivy();
  const cfg = widget?.formConfig || {};
  const mode = cfg.mode === "sql_action" ? "sql_action" : "parameters";
  const fields = useMemo(() => (Array.isArray(cfg.fields) ? cfg.fields : []), [cfg.fields]);
  const autoRun = cfg.autoRunDashboard !== false;
  const submitLabel = cfg.submitLabel || (mode === "sql_action" ? "Submit" : "Apply Filters");
  const resetLabel = cfg.resetLabel || "Reset";
  const showReset = cfg.showReset !== false;
  const buttonAlign = cfg.buttonAlign || "right";
  const columns = String(cfg.columns || "auto");
  const gridColsClass =
    columns === "1"
      ? "grid-cols-1"
      : columns === "2"
      ? "grid-cols-1 sm:grid-cols-2"
      : columns === "3"
      ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
      : columns === "4"
      ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
      : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3";

  const [dynamicOptions, setDynamicOptions] = useState({});
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    const onTablesChanged = () => setRefreshTick((t) => t + 1);
    window.addEventListener("livy-duckdb-tables-changed", onTablesChanged);
    return () => window.removeEventListener("livy-duckdb-tables-changed", onTablesChanged);
  }, []);

  const fetchDynamicOptions = useCallback(async () => {
    if (mode !== "parameters" || fields.length === 0) return;
    const entries = await Promise.all(
      fields.map(async (f) => {
        if (
          !f?.name ||
          (!f.optionsSql &&
            (f.inputType === "checkbox" ||
              f.inputType === "toggle" ||
              f.inputType === "range" ||
              f.inputType === "number" ||
              f.inputType === "button" ||
              f.inputType === "date" ||
              f.inputType === "textarea"))
        ) {
          return [f?.name, null];
        }
        const querySql = buildDynamicOptionsQuery(f, dashboardWidgets);
        if (!querySql) return [f.name, null];
        try {
          const res = await runDashboardWidgetQuery({
            widget: {
              id: `${widget?.id || "form"}_opts_${f.name}`,
              type: "table",
              sql: querySql,
              compute: widget?.compute || dashboardCompute || { engine: "auto" },
            },
            parameters: {},
            timeRange: { preset: "all", from: null, to: null },
            dashboardCompute,
            hosts,
            activeHost,
            sessionId,
            sessionState,
          });
          const rows = Array.isArray(res?.rows) ? res.rows : [];
          const firstKey = res?.fields?.[0]?.name || "val";
          const vals = rows
            .map((r) => String(r[firstKey] ?? Object.values(r)[0] ?? "").trim())
            .filter(Boolean);
          if (vals.length === 0) return [f.name, null];

          // Preserve static leading options like "ALL" if configured
          const merged = [];
          const seen = new Set();
          const leading = Array.isArray(f.options)
            ? f.options.map((o) => (typeof o === "object" ? String(o.value) : String(o)))
            : f.defaultValue
            ? [String(f.defaultValue)]
            : [];
          if (leading.includes("ALL")) {
            merged.push("ALL");
            seen.add("ALL");
          }
          for (const v of vals) {
            if (!seen.has(v)) {
              seen.add(v);
              merged.push(v);
            }
          }
          return [f.name, merged];
        } catch {
          return [f.name, null];
        }
      })
    );
    const next = {};
    for (const [k, v] of entries) {
      if (k && Array.isArray(v) && v.length > 0) next[k] = v;
    }
    setDynamicOptions(next);
  }, [mode, fields, dashboardWidgets, widget?.id, widget?.compute, dashboardCompute, hosts, activeHost, sessionId, sessionState]);

  useEffect(() => {
    fetchDynamicOptions();
  }, [fetchDynamicOptions, refreshTick]);

  const buildInitialValues = useMemo(() => {
    const init = {};
    fields.forEach((f) => {
      if (!f?.name) return;
      if (f.inputType === "multiselect") {
        const raw =
          mode === "parameters" && parameters && parameters[f.name] !== undefined
            ? parameters[f.name]
            : f.defaultValue;
        init[f.name] = Array.isArray(raw)
          ? raw.map(String)
          : String(raw || "")
              .split(",")
              .map((s) => s.trim())
              .filter((s) => s && s !== "ALL");
        return;
      }
      if (mode === "parameters" && parameters && parameters[f.name] !== undefined) {
        const rawParam = String(parameters[f.name]);
        init[f.name] = f.encoding === "urlencode" ? safeUrlDecode(rawParam) : rawParam;
      } else if (f.defaultValue !== undefined && f.defaultValue !== null) {
        init[f.name] = String(f.defaultValue);
      } else {
        init[f.name] = f.inputType === "checkbox" || f.inputType === "toggle" ? "false" : "";
      }
    });
    return init;
  }, [fields, mode, parameters]);

  const [values, setValues] = useState(buildInitialValues);
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState(null); // { type: 'success'|'error', text: string }

  // Sync draft values when dashboard parameters change externally in parameters mode
  useEffect(() => {
    if (mode !== "parameters") return;
    setValues((prev) => {
      const next = { ...prev };
      let changed = false;
      fields.forEach((f) => {
        if (!f?.name) return;
        const paramVal = parameters?.[f.name];
        if (paramVal === undefined) return;
        if (f.inputType === "multiselect") {
          const nextArr = Array.isArray(paramVal)
            ? paramVal.map(String)
            : String(paramVal || "")
                .split(",")
                .map((s) => s.trim())
                .filter((s) => s && s !== "ALL");
          if (JSON.stringify(nextArr) !== JSON.stringify(next[f.name] ?? [])) {
            next[f.name] = nextArr;
            changed = true;
          }
          return;
        }
        const displayParam = f.encoding === "urlencode" ? safeUrlDecode(String(paramVal)) : String(paramVal);
        if (displayParam !== String(next[f.name] ?? "")) {
          next[f.name] = displayParam;
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [fields, mode, parameters]);

  const handleFieldChange = (name, val) => {
    setValues((prev) => ({ ...prev, [name]: val }));
    if (statusMsg) setStatusMsg(null);
  };

  const handleReset = () => {
    const defaults = {};
    fields.forEach((f) => {
      if (!f?.name) return;
      defaults[f.name] =
        f.inputType === "multiselect"
          ? []
          : f.defaultValue !== undefined && f.defaultValue !== null
          ? String(f.defaultValue)
          : f.inputType === "checkbox" || f.inputType === "toggle"
          ? "false"
          : "";
    });
    setValues(defaults);
    setStatusMsg(null);
    if (mode === "parameters" && onUpdateParameters) {
      onUpdateParameters(defaults, autoRun);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatusMsg(null);

    const processedValues = { ...values };
    fields.forEach((f) => {
      if (!f?.name || !(f.name in processedValues)) return;
      if (Array.isArray(processedValues[f.name])) return;
      if (f.encoding === "urlencode") {
        processedValues[f.name] = safeUrlEncode(processedValues[f.name]);
      } else if (f.encoding === "urldecode") {
        processedValues[f.name] = safeUrlDecode(processedValues[f.name]);
      }
    });

    if (mode === "parameters") {
      if (onUpdateParameters) {
        await onUpdateParameters(processedValues, autoRun);
      }
      setStatusMsg({
        type: "success",
        text: autoRun ? "Parameters applied & dashboard refreshed." : "Parameters applied.",
      });
      return;
    }

    // sql_action mode
    if (!onExecuteSql) return;
    setSubmitting(true);
    try {
      await onExecuteSql(widget, processedValues);
      if (autoRun && onRunAll) {
        await onRunAll();
      }
      setStatusMsg({
        type: "success",
        text: autoRun ? "Action executed & dashboard refreshed." : "Action executed.",
      });
    } catch (err) {
      setStatusMsg({
        type: "error",
        text: err?.message || "Failed to execute form action.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (fields.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-xs text-(--color-text-muted) p-3 text-center">
        No form fields configured. Click Edit → Edit Panel to add fields.
      </div>
    );
  }

  const getFieldSpanClass = (field) => {
    const span = String(field?.colSpan || "");
    if (span === "full") return "col-span-full";
    if (span === "2") return "sm:col-span-2";
    if (span === "3") return "sm:col-span-2 lg:col-span-3";
    if (field?.inputType === "textarea") return "sm:col-span-2 lg:col-span-3";
    return "";
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col justify-between h-full gap-3">
      <div className={`grid ${gridColsClass} gap-2.5 items-end`}>
        {fields.map((field, idx) => {
          const fname = field.name || `field_${idx}`;
          const flabel = field.label || fname;
          const val = values[fname] ?? "";
          const inputType = field.inputType || "text";
          const dynOpts = dynamicOptions[fname];
          const spanClass = getFieldSpanClass(field);

          if (inputType === "toggle") {
            const checked = val === "true" || val === "1";
            return (
              <div
                key={fname}
                className={`${spanClass} flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary) text-xs`}
              >
                <span className="truncate font-medium text-(--color-text-primary)">{flabel}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={checked}
                  onClick={() => handleFieldChange(fname, checked ? "false" : "true")}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    checked ? "bg-(--color-accent)" : "bg-(--color-bg-tertiary) border border-(--color-border)"
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                      checked ? "translate-x-4.5" : "translate-x-0.5"
                    }`}
                  />
                </button>
              </div>
            );
          }

          if (inputType === "checkbox") {
            const checked = val === "true" || val === "1";
            return (
              <label
                key={fname}
                className={`${spanClass} flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary) hover:border-(--color-accent)/50 text-xs text-(--color-text-primary) cursor-pointer select-none transition-colors`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => handleFieldChange(fname, e.target.checked ? "true" : "false")}
                  className="accent-(--color-accent) h-3.5 w-3.5 rounded"
                />
                <span className="truncate font-medium">{flabel}</span>
              </label>
            );
          }

          if (inputType === "radio") {
            const opts =
              Array.isArray(dynOpts) && dynOpts.length > 0
                ? dynOpts
                : Array.isArray(field.options)
                ? field.options
                : [];
            return (
              <div key={fname} className={`${spanClass} min-w-0`}>
                <label className="block text-[11px] font-medium text-(--color-text-secondary) mb-1 truncate">
                  {flabel}
                  {field.required && <span className="text-(--color-error) ml-0.5">*</span>}
                </label>
                <div className="flex flex-wrap gap-1 p-1 rounded-lg border border-(--color-border) bg-(--color-bg-primary)">
                  {opts.length === 0 ? (
                    <span className="px-2 py-0.5 text-[11px] text-(--color-text-muted)">No options</span>
                  ) : (
                    opts.map((opt) => {
                      const optVal = typeof opt === "object" ? String(opt.value) : String(opt);
                      const optLabel = typeof opt === "object" ? String(opt.label) : String(opt);
                      const active = String(val) === optVal;
                      return (
                        <button
                          key={optVal}
                          type="button"
                          onClick={() => handleFieldChange(fname, optVal)}
                          className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                            active
                              ? "bg-(--color-accent) text-white shadow-xs"
                              : "text-(--color-text-secondary) hover:bg-(--color-bg-tertiary) hover:text-(--color-text-primary)"
                          }`}
                        >
                          {optLabel}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            );
          }

          if (inputType === "range") {
            const [minOpt, maxOpt, stepOpt] = Array.isArray(field.options) ? field.options : [];
            const min = Number.isFinite(Number(minOpt)) ? Number(minOpt) : 0;
            const max = Number.isFinite(Number(maxOpt)) ? Number(maxOpt) : 100;
            const step = Number.isFinite(Number(stepOpt)) && Number(stepOpt) > 0 ? Number(stepOpt) : 1;
            const numVal = Number.isFinite(Number(val)) && val !== "" ? Number(val) : min;
            return (
              <div key={fname} className={`${spanClass} min-w-0`}>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="font-medium text-(--color-text-secondary) truncate">{flabel}</span>
                  <span className="font-mono text-(--color-accent) font-semibold tabular-nums">{numVal}</span>
                </div>
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={step}
                  value={numVal}
                  onChange={(e) => handleFieldChange(fname, e.target.value)}
                  className="w-full accent-(--color-accent) cursor-pointer"
                />
              </div>
            );
          }

          if (inputType === "button") {
            const clickVal = field.defaultValue !== undefined && field.defaultValue !== "" ? String(field.defaultValue) : "true";
            return (
              <div key={fname} className={`${spanClass} min-w-0`}>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={async () => {
                    const nextValues = { ...values, [fname]: clickVal };
                    setValues(nextValues);
                    if (mode === "parameters" && onUpdateParameters) {
                      await onUpdateParameters(nextValues, autoRun);
                      setStatusMsg({ type: "success", text: `${flabel} applied.` });
                    } else if (mode === "sql_action" && onExecuteSql) {
                      setSubmitting(true);
                      try {
                        await onExecuteSql(widget, nextValues);
                        if (autoRun && onRunAll) await onRunAll();
                        setStatusMsg({ type: "success", text: `${flabel} executed.` });
                      } catch (err) {
                        setStatusMsg({ type: "error", text: err?.message || "Action failed." });
                      } finally {
                        setSubmitting(false);
                      }
                    }
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-(--color-accent)/40 bg-(--color-accent)/12 hover:bg-(--color-accent)/22 text-xs font-medium text-(--color-accent) cursor-pointer transition-colors disabled:opacity-50"
                >
                  <Play size={11} />
                  <span className="truncate">{flabel}</span>
                </button>
              </div>
            );
          }

          if (inputType === "textarea") {
            return (
              <div key={fname} className={spanClass}>
                <label className="block text-[11px] font-medium text-(--color-text-secondary) mb-1">
                  {flabel}
                  {field.required && <span className="text-(--color-error) ml-0.5">*</span>}
                </label>
                <textarea
                  rows={2}
                  value={val}
                  required={Boolean(field.required)}
                  placeholder={field.placeholder || ""}
                  onChange={(e) => handleFieldChange(fname, e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary) text-xs text-(--color-text-primary) outline-none focus:border-(--color-accent)"
                />
              </div>
            );
          }

          if (
            inputType === "select" ||
            inputType === "multiselect" ||
            (inputType === "text" && Array.isArray(dynOpts) && dynOpts.length > 0)
          ) {
            const opts = Array.isArray(dynOpts) && dynOpts.length > 0
              ? dynOpts
              : Array.isArray(field.options)
              ? field.options
              : [];
            return (
              <div key={fname} className={`${spanClass} min-w-0`}>
                <label className="block text-[11px] font-medium text-(--color-text-secondary) mb-1 truncate">
                  {flabel}
                  {field.required && <span className="text-(--color-error) ml-0.5">*</span>}
                </label>
                <FormSelect
                  value={val}
                  options={opts}
                  multiple={inputType === "multiselect"}
                  required={Boolean(field.required)}
                  onChange={(nextVal) => handleFieldChange(fname, nextVal)}
                />
              </div>
            );
          }

          return (
            <div key={fname} className={`${spanClass} min-w-0`}>
              <label className="block text-[11px] font-medium text-(--color-text-secondary) mb-1 truncate">
                {flabel}
                {field.required && <span className="text-(--color-error) ml-0.5">*</span>}
              </label>
              <input
                type={inputType === "number" ? "number" : inputType === "date" ? "date" : "text"}
                step={inputType === "number" ? "any" : undefined}
                value={val}
                required={Boolean(field.required)}
                placeholder={field.placeholder || ""}
                onChange={(e) => handleFieldChange(fname, e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary) text-xs text-(--color-text-primary) outline-none focus:border-(--color-accent)"
              />
            </div>
          );
        })}
      </div>

      <div
        className={`flex flex-wrap items-center gap-2 pt-1.5 border-t border-(--color-border)/60 ${
          buttonAlign === "left" ? "flex-row-reverse justify-end" : "justify-between"
        }`}
      >
        <div className="min-w-0 flex-1">
          {statusMsg && (
            <span
              className={`inline-flex items-center gap-1 text-[11px] ${
                statusMsg.type === "error" ? "text-(--color-error)" : "text-(--color-success)"
              }`}
            >
              {statusMsg.type === "error" ? <AlertCircle size={12} /> : <CheckCircle2 size={12} />}
              <span className="truncate">{statusMsg.text}</span>
            </span>
          )}
        </div>

        <div className={`flex items-center gap-2 shrink-0 ${buttonAlign === "full" ? "w-full" : ""}`}>
          {showReset && (
            <button
              type="button"
              onClick={handleReset}
              disabled={submitting}
              className={`inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-lg border border-(--color-border) bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) text-xs text-(--color-text-secondary) cursor-pointer disabled:opacity-50 transition-colors ${
                buttonAlign === "full" ? "flex-1" : ""
              }`}
            >
              <RotateCcw size={11} />
              {resetLabel}
            </button>
          )}
          <button
            type="submit"
            disabled={submitting}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-lg bg-(--color-accent) hover:bg-(--color-accent-hover) text-white text-xs font-medium cursor-pointer disabled:opacity-60 shadow-xs transition-colors ${
              buttonAlign === "full" ? "flex-1" : ""
            }`}
          >
            {submitting ? (
              <Loader2 size={12} className="animate-spin" />
            ) : mode === "sql_action" ? (
              <Send size={11} />
            ) : (
              <Play size={11} />
            )}
            {submitting ? "Running…" : submitLabel}
          </button>
        </div>
      </div>
    </form>
  );
}
