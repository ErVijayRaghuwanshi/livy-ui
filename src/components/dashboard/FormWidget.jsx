import { useState, useEffect, useMemo } from "react";
import { CheckCircle2, AlertCircle, RotateCcw, Send, Play, Loader2 } from "lucide-react";

/**
 * Interactive custom form widget for dashboards.
 * Supports two modes:
 * - "parameters": updates dashboard template parameters ({{param}}) and optionally refreshes widgets.
 * - "sql_action": executes widget.sql with form field values interpolated, then optionally refreshes widgets.
 */
export default function FormWidget({
  widget,
  parameters = {},
  onUpdateParameters,
  onExecuteSql,
  onRunAll,
}) {
  const cfg = widget?.formConfig || {};
  const mode = cfg.mode === "sql_action" ? "sql_action" : "parameters";
  const fields = useMemo(() => (Array.isArray(cfg.fields) ? cfg.fields : []), [cfg.fields]);
  const autoRun = cfg.autoRunDashboard !== false;
  const submitLabel = cfg.submitLabel || (mode === "sql_action" ? "Submit" : "Apply Filters");
  const resetLabel = cfg.resetLabel || "Reset";

  const buildInitialValues = useMemo(() => {
    const init = {};
    fields.forEach((f) => {
      if (!f?.name) return;
      if (mode === "parameters" && parameters && parameters[f.name] !== undefined) {
        init[f.name] = String(parameters[f.name]);
      } else if (f.defaultValue !== undefined && f.defaultValue !== null) {
        init[f.name] = String(f.defaultValue);
      } else {
        init[f.name] = f.inputType === "checkbox" ? "false" : "";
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
        if (paramVal !== undefined && String(paramVal) !== String(next[f.name] ?? "")) {
          next[f.name] = String(paramVal);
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
        f.defaultValue !== undefined && f.defaultValue !== null
          ? String(f.defaultValue)
          : f.inputType === "checkbox"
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

    if (mode === "parameters") {
      if (onUpdateParameters) {
        await onUpdateParameters(values, autoRun);
      }
      setStatusMsg({
        type: "success",
        text: autoRun ? "Parameters applied & dashboard refreshed." : "Parameters applied.",
      });
      return;
    }

    // sql_action mode
    if (!widget?.sql?.trim()) {
      setStatusMsg({ type: "error", text: "No SQL statement configured for this form." });
      return;
    }
    if (!onExecuteSql) {
      setStatusMsg({ type: "error", text: "SQL execution handler is unavailable." });
      return;
    }

    setSubmitting(true);
    try {
      const res = await onExecuteSql(widget, values);
      const ms = res?.executionTimeMs !== undefined ? ` (${res.executionTimeMs} ms)` : "";
      setStatusMsg({ type: "success", text: `Submitted successfully${ms}.` });
      if (autoRun && onRunAll) {
        await onRunAll();
      }
    } catch (err) {
      setStatusMsg({ type: "error", text: err?.message || "Form submission failed." });
    } finally {
      setSubmitting(false);
    }
  };

  if (fields.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full min-h-[100px] text-center px-3 py-4 text-xs text-(--color-text-muted)">
        <p className="font-medium text-(--color-text-secondary)">No form fields configured</p>
        <p className="mt-1 text-[11px]">
          Click Edit on this widget to add form fields ({mode === "sql_action" ? "SQL Action" : "Parameter"} mode).
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col justify-between h-full gap-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {fields.map((field, idx) => {
          const fname = field.name || `field_${idx}`;
          const flabel = field.label || fname;
          const val = values[fname] ?? "";
          const inputType = field.inputType || "text";

          if (inputType === "checkbox") {
            const checked = val === "true" || val === "1";
            return (
              <label
                key={fname}
                className="flex items-center gap-2 px-2.5 py-2 rounded-lg border border-(--color-border) bg-(--color-bg-primary) text-xs text-(--color-text-primary) cursor-pointer select-none sm:mt-4"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => handleFieldChange(fname, e.target.checked ? "true" : "false")}
                  className="accent-(--color-accent)"
                />
                <span className="truncate font-medium">{flabel}</span>
              </label>
            );
          }

          if (inputType === "textarea") {
            return (
              <div key={fname} className="sm:col-span-2 lg:col-span-3">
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

          if (inputType === "select") {
            const opts = Array.isArray(field.options) ? field.options : [];
            return (
              <div key={fname}>
                <label className="block text-[11px] font-medium text-(--color-text-secondary) mb-1">
                  {flabel}
                  {field.required && <span className="text-(--color-error) ml-0.5">*</span>}
                </label>
                <select
                  value={val}
                  required={Boolean(field.required)}
                  onChange={(e) => handleFieldChange(fname, e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary) text-xs text-(--color-text-primary) outline-none focus:border-(--color-accent)"
                >
                  {opts.map((opt) => {
                    const optVal = typeof opt === "object" ? opt.value : String(opt);
                    const optLabel = typeof opt === "object" ? opt.label : String(opt);
                    return (
                      <option key={optVal} value={optVal}>
                        {optLabel}
                      </option>
                    );
                  })}
                </select>
              </div>
            );
          }

          return (
            <div key={fname}>
              <label className="block text-[11px] font-medium text-(--color-text-secondary) mb-1">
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

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-(--color-border)/60">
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
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleReset}
            disabled={submitting}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-(--color-border) bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) text-xs text-(--color-text-secondary) cursor-pointer disabled:opacity-50"
          >
            <RotateCcw size={11} />
            {resetLabel}
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-(--color-accent) hover:bg-(--color-accent-hover) text-white text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 size={12} className="animate-spin" />
            ) : mode === "sql_action" ? (
              <Send size={11} />
            ) : (
              <Play size={11} />
            )}
            {submitLabel}
          </button>
        </div>
      </div>
    </form>
  );
}
