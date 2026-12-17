import { useState, useRef, useEffect, useMemo } from "react";
import {
  Clock,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Check,
  Calendar,
} from "lucide-react";
import {
  TIME_RANGE_PRESETS,
  resolveTimeRangeBounds,
} from "../../utils/dashboardSchema";

function pad2(n) {
  return String(n).padStart(2, "0");
}

function toInputLocal(isoOrNull) {
  if (!isoOrNull) return "";
  const d = new Date(isoOrNull);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(
    d.getDate()
  )}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function toDayKey(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(
    date.getDate()
  )}`;
}

function parseDayKey(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

function addDaysToKey(key, deltaDays) {
  const d = parseDayKey(key);
  d.setDate(d.getDate() + deltaDays);
  return toDayKey(d);
}

function diffDaysKeys(aKey, bKey) {
  const a = parseDayKey(aKey);
  const b = parseDayKey(bKey);
  return Math.round((b.getTime() - a.getTime()) / (24 * 60 * 60 * 1000));
}

function dayRangeToIso(startKey, endKey) {
  const [sKey, eKey] = startKey <= endKey ? [startKey, endKey] : [endKey, startKey];
  const from = parseDayKey(sKey);
  from.setHours(0, 0, 0, 0);
  const to = parseDayKey(eKey);
  to.setHours(23, 59, 59, 999);
  return { from: from.toISOString(), to: to.toISOString() };
}

function buildCalendarGrid(year, month) {
  const firstOfMonth = new Date(year, month, 1);
  const startDayOfWeek = firstOfMonth.getDay(); // 0 = Sun
  const gridStart = new Date(year, month, 1 - startDayOfWeek);
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart);
    d.setDate(gridStart.getDate() + i);
    cells.push({
      key: toDayKey(d),
      dayNum: d.getDate(),
      inMonth: d.getMonth() === month,
    });
  }
  return cells;
}

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

export default function TimeRangePicker({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const popRef = useRef(null);

  const resolved = resolveTimeRangeBounds(value);
  const [fromInput, setFromInput] = useState(() => toInputLocal(resolved.fromIso));
  const [toInput, setToInput] = useState(() => toInputLocal(resolved.toIso));

  const [viewMonth, setViewMonth] = useState(() => {
    const base = resolved.toIso ? new Date(resolved.toIso) : new Date();
    return { year: base.getFullYear(), month: base.getMonth() };
  });

  // Drag state for calendar selection or shifting an existing selection
  const [dragState, setDragState] = useState(null);
  // dragState: null | { mode: 'select'|'move', anchorKey, currentKey, origStart, origEnd, moved }

  const activeStartKey = !resolved.isAll && resolved.fromDate ? resolved.fromDate : null;
  const activeEndKey = !resolved.isAll && resolved.toDate ? resolved.toDate : null;

  useEffect(() => {
    if (!open) return;
    const r = resolveTimeRangeBounds(value);
    setFromInput(toInputLocal(r.fromIso));
    setToInput(toInputLocal(r.toIso));
    if (r.toIso) {
      const d = new Date(r.toIso);
      if (!Number.isNaN(d.getTime())) {
        setViewMonth({ year: d.getFullYear(), month: d.getMonth() });
      }
    }

    const handleOutside = (e) => {
      if (popRef.current && !popRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open, value]);

  // Commit drag on global mouseup so releasing outside a cell still completes cleanly
  useEffect(() => {
    if (!dragState) return;
    const handleMouseUp = () => {
      let nextStart = dragState.anchorKey;
      let nextEnd = dragState.currentKey;

      if (dragState.mode === "move") {
        if (dragState.moved) {
          const delta = diffDaysKeys(dragState.anchorKey, dragState.currentKey);
          nextStart = addDaysToKey(dragState.origStart, delta);
          nextEnd = addDaysToKey(dragState.origEnd, delta);
        } else {
          // Single click without dragging inside existing range -> select that single day
          nextStart = dragState.anchorKey;
          nextEnd = dragState.anchorKey;
        }
      }

      const { from, to } = dayRangeToIso(nextStart, nextEnd);
      setFromInput(toInputLocal(from));
      setToInput(toInputLocal(to));
      onChange?.({ preset: "custom", from, to });
      setDragState(null);
    };

    window.addEventListener("mouseup", handleMouseUp);
    return () => window.removeEventListener("mouseup", handleMouseUp);
  }, [dragState, onChange]);

  const previewRange = useMemo(() => {
    if (dragState) {
      if (dragState.mode === "move" && dragState.moved) {
        const delta = diffDaysKeys(dragState.anchorKey, dragState.currentKey);
        return {
          start: addDaysToKey(dragState.origStart, delta),
          end: addDaysToKey(dragState.origEnd, delta),
        };
      }
      const [s, e] =
        dragState.anchorKey <= dragState.currentKey
          ? [dragState.anchorKey, dragState.currentKey]
          : [dragState.currentKey, dragState.anchorKey];
      return { start: s, end: e };
    }
    if (activeStartKey && activeEndKey) {
      return activeStartKey <= activeEndKey
        ? { start: activeStartKey, end: activeEndKey }
        : { start: activeEndKey, end: activeStartKey };
    }
    return { start: null, end: null };
  }, [dragState, activeStartKey, activeEndKey]);

  const calendarCells = useMemo(
    () => buildCalendarGrid(viewMonth.year, viewMonth.month),
    [viewMonth]
  );

  const todayKey = toDayKey(new Date());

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

  const handleSelectToday = () => {
    const { from, to } = dayRangeToIso(todayKey, todayKey);
    const now = new Date();
    setViewMonth({ year: now.getFullYear(), month: now.getMonth() });
    setFromInput(toInputLocal(from));
    setToInput(toInputLocal(to));
    onChange?.({ preset: "custom", from, to });
  };

  const handleShiftRange = (direction) => {
    if (resolved.isAll) return;
    // If the selection aligns to whole calendar days (00:00 -> 23:59), shift by whole days
    const fromD = new Date(resolved.fromEpochMs);
    const toD = new Date(resolved.toEpochMs);
    const isWholeDayRange =
      fromD.getHours() === 0 &&
      fromD.getMinutes() === 0 &&
      toD.getHours() === 23 &&
      toD.getMinutes() === 59 &&
      activeStartKey &&
      activeEndKey;

    let nextFromIso;
    let nextToIso;
    if (isWholeDayRange) {
      const spanDays = Math.max(1, diffDaysKeys(activeStartKey, activeEndKey) + 1);
      const delta = direction * spanDays;
      const nextStart = addDaysToKey(activeStartKey, delta);
      const nextEnd = addDaysToKey(activeEndKey, delta);
      const res = dayRangeToIso(nextStart, nextEnd);
      nextFromIso = res.from;
      nextToIso = res.to;
    } else {
      const spanMs = Math.max(60 * 1000, resolved.toEpochMs - resolved.fromEpochMs);
      const nextFrom = new Date(resolved.fromEpochMs + direction * spanMs);
      const nextTo = new Date(resolved.toEpochMs + direction * spanMs);
      nextFromIso = nextFrom.toISOString();
      nextToIso = nextTo.toISOString();
    }

    setFromInput(toInputLocal(nextFromIso));
    setToInput(toInputLocal(nextToIso));
    const focusDate = new Date(nextToIso);
    if (!Number.isNaN(focusDate.getTime())) {
      setViewMonth({ year: focusDate.getFullYear(), month: focusDate.getMonth() });
    }
    onChange?.({ preset: "custom", from: nextFromIso, to: nextToIso });
  };

  const handleDayMouseDown = (key, e) => {
    e.preventDefault();
    const isInsideExisting =
      activeStartKey &&
      activeEndKey &&
      key >= activeStartKey &&
      key <= activeEndKey;

    if (isInsideExisting) {
      setDragState({
        mode: "move",
        anchorKey: key,
        currentKey: key,
        origStart: activeStartKey,
        origEnd: activeEndKey,
        moved: false,
      });
    } else {
      setDragState({
        mode: "select",
        anchorKey: key,
        currentKey: key,
        origStart: null,
        origEnd: null,
        moved: false,
      });
    }
  };

  const handleDayMouseEnter = (key) => {
    if (!dragState) return;
    setDragState((prev) =>
      prev
        ? {
            ...prev,
            currentKey: key,
            moved: prev.moved || key !== prev.anchorKey,
          }
        : null
    );
  };

  const monthLabel = new Date(viewMonth.year, viewMonth.month, 1).toLocaleDateString(
    undefined,
    { month: "long", year: "numeric" }
  );

  return (
    <div ref={popRef} className="relative inline-flex items-center gap-1">
      {!resolved.isAll && (
        <button
          type="button"
          onClick={() => handleShiftRange(-1)}
          className="p-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-secondary) hover:bg-(--color-bg-tertiary) text-(--color-text-secondary) hover:text-(--color-text-primary) cursor-pointer"
          title="Shift selected range backward"
        >
          <ChevronLeft size={12} />
        </button>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-(--color-border) bg-(--color-bg-secondary) hover:bg-(--color-bg-tertiary) text-xs text-(--color-text-primary) cursor-pointer"
        title="Dashboard time range ($__timeFilter, {{__from}}, {{__to}})"
      >
        <Clock size={12} className="text-(--color-accent) shrink-0" />
        <span className="max-w-[260px] truncate">{resolved.label}</span>
        <ChevronDown size={12} className="text-(--color-text-muted) shrink-0" />
      </button>

      {!resolved.isAll && (
        <button
          type="button"
          onClick={() => handleShiftRange(1)}
          className="p-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-secondary) hover:bg-(--color-bg-tertiary) text-(--color-text-secondary) hover:text-(--color-text-primary) cursor-pointer"
          title="Shift selected range forward"
        >
          <ChevronRight size={12} />
        </button>
      )}

      {open && (
        <div className="absolute right-0 top-full mt-1.5 z-50 w-[340px] sm:w-[640px] rounded-xl border border-(--color-border) bg-(--color-bg-primary) shadow-2xl overflow-hidden grid grid-cols-1 sm:grid-cols-12 text-xs">
          {/* Interactive Calendar Picker (Single day, Drag-select, Drag-shift) */}
          <div className="sm:col-span-5 p-3 space-y-2.5 border-b sm:border-b-0 sm:border-r border-(--color-border) select-none">
            <div className="flex items-center justify-between gap-1">
              <div className="flex items-center gap-1.5 font-semibold text-(--color-text-primary)">
                <Calendar size={13} className="text-(--color-accent)" />
                <span>{monthLabel}</span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setViewMonth((m) =>
                      m.month === 0
                        ? { year: m.year - 1, month: 11 }
                        : { year: m.year, month: m.month - 1 }
                    )
                  }
                  className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-secondary) cursor-pointer"
                  title="Previous month"
                >
                  <ChevronLeft size={13} />
                </button>
                <button
                  type="button"
                  onClick={handleSelectToday}
                  className="px-1.5 py-0.5 rounded text-[11px] bg-(--color-bg-secondary) border border-(--color-border) hover:bg-(--color-bg-tertiary) text-(--color-text-primary) cursor-pointer"
                  title="Select Today"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setViewMonth((m) =>
                      m.month === 11
                        ? { year: m.year + 1, month: 0 }
                        : { year: m.year, month: m.month + 1 }
                    )
                  }
                  className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-secondary) cursor-pointer"
                  title="Next month"
                >
                  <ChevronRight size={13} />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-medium text-(--color-text-muted)">
              {WEEKDAYS.map((wd) => (
                <div key={wd} className="py-0.5">
                  {wd}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-0.5">
              {calendarCells.map((cell) => {
                const isStart = previewRange.start === cell.key;
                const isEnd = previewRange.end === cell.key;
                const isInRange =
                  previewRange.start &&
                  previewRange.end &&
                  cell.key >= previewRange.start &&
                  cell.key <= previewRange.end;
                const isToday = cell.key === todayKey;

                let cellStyle = cell.inMonth
                  ? "text-(--color-text-primary) hover:bg-(--color-bg-tertiary)"
                  : "text-(--color-text-muted)/50 hover:bg-(--color-bg-tertiary)/50";

                if (isStart || isEnd) {
                  cellStyle =
                    "bg-(--color-accent) text-white font-semibold hover:bg-(--color-accent-hover)";
                } else if (isInRange) {
                  cellStyle =
                    "bg-(--color-accent)/20 text-(--color-text-primary) hover:bg-(--color-accent)/30";
                }

                return (
                  <button
                    key={cell.key}
                    type="button"
                    onMouseDown={(e) => handleDayMouseDown(cell.key, e)}
                    onMouseEnter={() => handleDayMouseEnter(cell.key)}
                    className={`h-7 rounded text-[11px] flex items-center justify-center transition-colors ${cellStyle} ${
                      isToday && !isStart && !isEnd
                        ? "ring-1 ring-(--color-accent)/70"
                        : ""
                    } ${
                      isInRange ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
                    }`}
                    title={cell.key}
                  >
                    {cell.dayNum}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-1 pt-1">
              <button
                type="button"
                disabled={resolved.isAll}
                onClick={() => handleShiftRange(-1)}
                className="flex-1 inline-flex items-center justify-center gap-1 py-1 rounded border border-(--color-border) bg-(--color-bg-secondary) hover:bg-(--color-bg-tertiary) disabled:opacity-40 text-[11px] text-(--color-text-secondary) cursor-pointer"
                title="Shift range backward"
              >
                <ChevronLeft size={11} />
                Shift
              </button>
              <button
                type="button"
                disabled={resolved.isAll}
                onClick={() => handleShiftRange(1)}
                className="flex-1 inline-flex items-center justify-center gap-1 py-1 rounded border border-(--color-border) bg-(--color-bg-secondary) hover:bg-(--color-bg-tertiary) disabled:opacity-40 text-[11px] text-(--color-text-secondary) cursor-pointer"
                title="Shift range forward"
              >
                Shift
                <ChevronRight size={11} />
              </button>
            </div>
            <div className="text-[10px] text-(--color-text-muted) leading-snug">
              Click a day, drag across dates, or drag a selected range to shift it.
            </div>
          </div>

          {/* Exact From / To Inputs */}
          <form
            onSubmit={handleApplyCustom}
            className="sm:col-span-4 p-3 space-y-2.5 border-b sm:border-b-0 sm:border-r border-(--color-border)"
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
                className="px-2 py-1 rounded-md bg-(--color-bg-secondary) border border-(--color-border) text-(--color-text-primary) font-mono text-[11px] [color-scheme:dark]"
              />
            </label>
            <label className="flex flex-col gap-1 text-(--color-text-secondary)">
              To
              <input
                type="datetime-local"
                value={toInput}
                onChange={(e) => setToInput(e.target.value)}
                className="px-2 py-1 rounded-md bg-(--color-bg-secondary) border border-(--color-border) text-(--color-text-primary) font-mono text-[11px] [color-scheme:dark]"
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
          <div className="sm:col-span-3 p-2 max-h-72 overflow-y-auto space-y-0.5">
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
