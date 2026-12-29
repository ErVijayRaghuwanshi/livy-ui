import { useState, useEffect, useRef, useCallback } from "react";
import { Search, X, Loader2, BadgeCheck, User, Check } from "lucide-react";
import { useLivy } from "../../context/LivyContext";
import { runDashboardWidgetQuery } from "../../utils/dashboardRunner";

function formatMetric(val) {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n.toLocaleString() : String(val);
}

/**
 * Interactive debounced SQL/HTTPFS search & entity picker widget.
 * Typing queries only this widget's SQL after `debounceMs` and updates
 * `targetParam` only when the user selects a result.
 */
export default function DebounceSearchWidget({
  widget,
  parameters = {},
  dashboardCompute = null,
  onUpdateParameters,
}) {
  const { hosts, activeHost, activeSessionId, activeSessionState } = useLivy();
  const cfg = widget?.searchConfig || {};

  const queryParam = (cfg.queryParam || "query").trim() || "query";
  const targetParam = (cfg.targetParam || "").trim();
  const valueField = (cfg.valueField || cfg.subtitleField || "value").trim();
  const avatarField = (cfg.avatarField || "avatar_url").trim();
  const titleField = (cfg.titleField || "title").trim();
  const subtitleField = (cfg.subtitleField || "subtitle").trim();
  const badgeField = (cfg.badgeField || "badge").trim();
  const metricField = (cfg.metricField || "metric").trim();
  const placeholder = cfg.placeholder || "Type to search…";
  const debounceMs = Math.max(100, Number(cfg.debounceMs) || 350);
  const minChars = Math.max(0, Number(cfg.minChars ?? 1));
  const autoRun = cfg.autoRunDashboard !== false;

  const [query, setQuery] = useState(() => String(cfg.initialQuery ?? parameters?.[queryParam] ?? ""));
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const reqIdRef = useRef(0);

  const runSearch = useCallback(
    async (term) => {
      const trimmed = String(term || "").trim();
      if (!widget?.sql?.trim() || trimmed.length < minChars) {
        setResults([]);
        setError(null);
        setLoading(false);
        return;
      }

      const myId = ++reqIdRef.current;
      setLoading(true);
      setError(null);

      try {
        const res = await runDashboardWidgetQuery({
          widget: { ...widget, type: "table" },
          parameters: { ...parameters, [queryParam]: trimmed },
          timeRange: { preset: "all", from: null, to: null },
          dashboardCompute,
          hosts,
          activeHost,
          sessionId: activeSessionId,
          sessionState: activeSessionState,
        });
        if (myId !== reqIdRef.current) return;
        const rows = Array.isArray(res?.rows) ? res.rows : [];
        setResults(rows);
        setHighlightIdx(0);
      } catch (err) {
        if (myId !== reqIdRef.current) return;
        setError(err?.message || "Search failed");
        setResults([]);
      } finally {
        if (myId === reqIdRef.current) setLoading(false);
      }
    },
    [
      widget,
      parameters,
      queryParam,
      minChars,
      dashboardCompute,
      hosts,
      activeHost,
      activeSessionId,
      activeSessionState,
    ]
  );

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < minChars) {
      reqIdRef.current++;
      setResults([]);
      setError(null);
      setLoading(false);
      return;
    }
    const timer = setTimeout(() => {
      runSearch(trimmed);
    }, debounceMs);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, debounceMs, minChars]);

  const handleSelect = (row) => {
    if (!row || !targetParam || !onUpdateParameters) return;
    const rawVal = row[valueField] ?? Object.values(row)[0];
    if (rawVal === null || rawVal === undefined || rawVal === "") return;
    onUpdateParameters({ [targetParam]: String(rawVal) }, autoRun);
  };

  const activeTargetVal = targetParam ? String(parameters?.[targetParam] ?? "") : "";

  return (
    <div className="flex flex-col h-full gap-2 min-h-0">
      <div className="relative shrink-0">
        <Search
          size={13}
          className="absolute left-2.5 top-1/2 -translate-y-1/2 text-(--color-text-muted)"
        />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && results.length > 0) {
              e.preventDefault();
              setHighlightIdx((i) => Math.min(results.length - 1, i + 1));
            } else if (e.key === "ArrowUp" && results.length > 0) {
              e.preventDefault();
              setHighlightIdx((i) => Math.max(0, i - 1));
            } else if (e.key === "Enter" && results[highlightIdx]) {
              e.preventDefault();
              handleSelect(results[highlightIdx]);
            } else if (e.key === "Escape") {
              setQuery("");
            }
          }}
          placeholder={placeholder}
          className="w-full pl-8 pr-14 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-xs text-(--color-text-primary) outline-none focus:border-(--color-accent)"
        />
        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
          {loading && <Loader2 size={12} className="animate-spin text-(--color-accent)" />}
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="p-0.5 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) hover:text-(--color-text-primary) cursor-pointer"
              title="Clear search"
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="px-2.5 py-1.5 rounded-md bg-(--color-error)/10 border border-(--color-error)/30 text-[11px] text-(--color-error) truncate shrink-0">
          {error}
        </div>
      )}

      <div className="flex-1 overflow-y-auto space-y-1 pr-0.5 min-h-0">
        {results.length === 0 && !loading && !error ? (
          <div className="flex items-center justify-center h-full text-[11px] text-(--color-text-muted) text-center px-3">
            {query.trim().length < minChars
              ? `Enter at least ${minChars} character(s) to search`
              : "No matching results"}
          </div>
        ) : (
          results.map((row, idx) => {
            const avatar = row[avatarField];
            const title = row[titleField] ?? row[valueField];
            const subtitle = row[subtitleField];
            const badge = row[badgeField];
            const metric = formatMetric(row[metricField]);
            const rowVal = String(row[valueField] ?? "");
            const isSelected = Boolean(activeTargetVal && rowVal === activeTargetVal);
            const isHighlighted = idx === highlightIdx;

            return (
              <button
                key={`${rowVal}-${idx}`}
                type="button"
                onMouseEnter={() => setHighlightIdx(idx)}
                onClick={() => handleSelect(row)}
                className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                  isSelected
                    ? "border-(--color-accent) bg-(--color-accent)/12"
                    : isHighlighted
                      ? "border-(--color-border) bg-(--color-bg-tertiary)/50"
                      : "border-(--color-border)/50 bg-(--color-bg-primary)/60 hover:bg-(--color-bg-tertiary)/40"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {avatar ? (
                    <img
                      src={String(avatar)}
                      alt=""
                      className="w-8 h-8 rounded-full object-cover border border-(--color-border) shrink-0 bg-(--color-bg-secondary)"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-full border border-(--color-border) bg-(--color-bg-tertiary) flex items-center justify-center shrink-0">
                      <User size={14} className="text-(--color-text-muted)" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        dir="auto"
                        className="text-xs font-medium text-(--color-text-primary) truncate"
                      >
                        {title ? String(title) : rowVal}
                      </span>
                      {badge && String(badge).trim() !== "" && (
                        <BadgeCheck size={12} className="text-emerald-400 shrink-0" />
                      )}
                    </div>
                    {subtitle && (
                      <div className="text-[10px] font-mono text-(--color-text-muted) truncate">
                        {String(subtitle).startsWith("@") ? String(subtitle) : `@${subtitle}`}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {metric && (
                    <span className="text-[10px] font-mono text-(--color-text-secondary) px-1.5 py-0.5 rounded bg-(--color-bg-secondary) border border-(--color-border)/70">
                      {metric}
                    </span>
                  )}
                  {isSelected && <Check size={13} className="text-(--color-accent)" />}
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
