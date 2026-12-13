import { useState, useRef, useEffect } from "react";
import { Clock, ChevronDown, Check } from "lucide-react";
import {
  TIME_RANGE_PRESETS,
  resolveTimeRangeBounds,
} from "../../utils/dashboardSchema";

function toInputLocal(isoOrNull) {
  if (!isoOrNull) return "";
  const d = new Date(isoOrNull);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export default function TimeRangePicker({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const popRef = useRef(null);

  const resolved = resolveTimeRangeBounds(value);
  const [fromInput, setFromInput] = useState(() => toInputLocal(resolved.fromIso));
  const [toInput, setToInput] = useState(() => toInputLocal(resolved.toIso));

  useEffect(() => {
    if (!open) return;
    const r = resolveTimeRangeBounds(value);
    setFromInput(toInputLocal(r.fromIso));
    setToInput(toInputLocal(r.toIso));

    const handleOutside = (e) => {
      if (popRef.current && !popRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open, value]);

  const handlePreset = (presetId) => {
    onChange?.({ preset: presetId, from: null, to: null });
    setOpen(false);
  };

  const handleApplyCustom = (e) => {
    e.preventDefault();
    onChange?.({
      preset: "custom",
      from: fromInput ? new Date(fromInput).toISOString() : null,
      to: toInput ? new Date(toInput).toISOString() : null,
    });
    setOpen(false);
  };

  return (
    <div ref={popRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-(--color-border) bg-(--color-bg-secondary) hover:bg-(--color-bg-tertiary) text-xs text-(--color-text-primary) cursor-pointer"
        title="Dashboard time range ($__timeFilter, {{__from}}, {{__to}})"
      >
        <Clock size={12} className="text-(--color-accent)" />
        <span className="max-w-[170px] truncate">{resolved.label}</span>
        <ChevronDown size={12} className="text-(--color-text-muted)" />
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1.5 z-50 w-[340px] sm:w-[440px] rounded-xl border border-(--color-border) bg-(--color-bg-primary) shadow-2xl overflow-hidden grid grid-cols-1 sm:grid-cols-2 text-xs">
          {/* Absolute Time Range */}
          <form
            onSubmit={handleApplyCustom}
            className="p-3 space-y-2.5 border-b sm:border-b-0 sm:border-r border-(--color-border)"
          >
            <div className="font-semibold text-(--color-text-primary)">
              Absolute time range
            </div>
            <label className="flex flex-col gap-1 text-(--color-text-secondary)">
              From
              <input
                type="datetime-local"
                value={fromInput}
                onChange={(e) => setFromInput(e.target.value)}
                className="px-2 py-1 rounded-md bg-(--color-bg-secondary) border border-(--color-border) text-(--color-text-primary) font-mono text-[11px]"
              />
            </label>
            <label className="flex flex-col gap-1 text-(--color-text-secondary)">
              To
              <input
                type="datetime-local"
                value={toInput}
                onChange={(e) => setToInput(e.target.value)}
                className="px-2 py-1 rounded-md bg-(--color-bg-secondary) border border-(--color-border) text-(--color-text-primary) font-mono text-[11px]"
              />
            </label>
            <button
              type="submit"
              className="w-full py-1.5 rounded-lg bg-(--color-accent) text-white font-medium hover:bg-(--color-accent-hover) cursor-pointer"
            >
              Apply time range
            </button>
            <div className="text-[10px] text-(--color-text-muted) leading-snug pt-1">
              Use <code className="font-mono">$__timeFilter(col)</code> or{" "}
              <code className="font-mono">{`{{__from}}`}</code> in widget SQL.
            </div>
          </form>

          {/* Quick Relative Presets */}
          <div className="p-2 max-h-64 overflow-y-auto space-y-0.5">
            <div className="px-2 py-1 font-semibold text-(--color-text-primary)">
              Quick ranges
            </div>
            {TIME_RANGE_PRESETS.map((p) => {
              const active = resolved.preset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handlePreset(p.id)}
                  className={`flex items-center justify-between w-full px-2 py-1.5 rounded-md text-left cursor-pointer ${
                    active
                      ? "bg-(--color-accent)/15 text-(--color-accent) font-medium"
                      : "text-(--color-text-secondary) hover:bg-(--color-bg-tertiary) hover:text-(--color-text-primary)"
                  }`}
                >
                  <span>{p.label}</span>
                  {active && <Check size={12} />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
