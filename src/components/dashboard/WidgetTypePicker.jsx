import { useState, useMemo, useRef, useEffect } from "react";
import {
  ChevronDown,
  Search,
  BarChart3,
  LineChart,
  PieChart,
  Gauge,
  Table,
  Database,
  Map,
  GitBranch,
  FileText,
  SlidersHorizontal,
  Hash,
  Clock,
  Activity,
  Sparkles,
  Calendar,
  ScatterChart,
  Filter,
  Image,
  Video,
  Braces,
  Type,
  Timer,
  CheckSquare,
} from "lucide-react";
import { WIDGET_TYPES, LEGACY_HIDDEN_WIDGET_TYPES } from "../../utils/dashboardSchema";

const CATEGORIES = [
  { id: "all", label: "All" },
  { id: "kpi", label: "KPI & Gauges" },
  { id: "charts", label: "Charts" },
  { id: "flows", label: "Maps & Flows" },
  { id: "tables", label: "Tables & Media" },
  { id: "data", label: "Data & Controls" },
];

const TYPE_META = {
  kpi: { category: "kpi", icon: Hash },
  stat: { category: "kpi", icon: Activity },
  countdown: { category: "kpi", icon: Timer },
  gauge: { category: "kpi", icon: Gauge },
  ring_gauge: { category: "kpi", icon: Gauge },
  grade_gauge: { category: "kpi", icon: Gauge },
  gauge_clock: { category: "kpi", icon: Clock },

  bar: { category: "charts", icon: BarChart3 },
  stacked_bar: { category: "charts", icon: BarChart3 },
  horizontal_bar: { category: "charts", icon: BarChart3 },
  line: { category: "charts", icon: LineChart },
  area: { category: "charts", icon: LineChart },
  pie: { category: "charts", icon: PieChart },
  treemap: { category: "charts", icon: BarChart3 },
  radar: { category: "charts", icon: Activity },
  heatmap: { category: "charts", icon: Calendar },
  calendar: { category: "charts", icon: Calendar },
  scatter: { category: "charts", icon: ScatterChart },
  bubble: { category: "charts", icon: ScatterChart },
  funnel: { category: "charts", icon: Filter },

  geo_map: { category: "flows", icon: Map },
  graph: { category: "flows", icon: GitBranch },
  sankey: { category: "flows", icon: GitBranch },
  tree: { category: "flows", icon: GitBranch },
  radial_tree: { category: "flows", icon: GitBranch },

  table: { category: "tables", icon: Table },
  profile_card: { category: "tables", icon: Sparkles },
  media_gallery: { category: "tables", icon: Image },
  reel_player: { category: "tables", icon: Video },
  timeline: { category: "tables", icon: Clock },
  json_inspector: { category: "tables", icon: Braces },
  text_marquee: { category: "tables", icon: Type },
  digital_display: { category: "tables", icon: Type },
  markdown: { category: "tables", icon: FileText },

  data_source: { category: "data", icon: Database },
  form: { category: "data", icon: SlidersHorizontal },
  quiz: { category: "data", icon: CheckSquare },
  debounce_search: { category: "data", icon: Search },
  file_upload: { category: "data", icon: Database },
  httpfs: { category: "data", icon: Database },
  data_inspector: { category: "data", icon: Database },
};

/**
 * Compact, searchable, categorized Widget Type Picker popover.
 * Replaces the full-height 39-item native <select>.
 */
export default function WidgetTypePicker({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [activeIndex, setActiveIndex] = useState(0);

  const containerRef = useRef(null);
  const searchRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setTimeout(() => searchRef.current?.focus(), 10);
    const onOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [open]);

  const visibleTypes = useMemo(() => {
    return WIDGET_TYPES.filter(
      (t) => !LEGACY_HIDDEN_WIDGET_TYPES.has(t.id) || t.id === value
    );
  }, [value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return visibleTypes.filter((t) => {
      const cat = TYPE_META[t.id]?.category || "tables";
      if (category !== "all" && cat !== category) return false;
      if (!q) return true;
      return (
        t.label.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q) ||
        cat.toLowerCase().includes(q)
      );
    });
  }, [visibleTypes, query, category]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, category, open]);

  const currentType = WIDGET_TYPES.find((t) => t.id === value);
  const CurrentIcon = TYPE_META[value]?.icon || BarChart3;

  const handleSelect = (id) => {
    onChange?.(id);
    setOpen(false);
    setQuery("");
  };

  const handleKeyDown = (e) => {
    if (!open) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % Math.max(1, filtered.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => (i - 1 + Math.max(1, filtered.length)) % Math.max(1, filtered.length));
    } else if (e.key === "Enter" && filtered[activeIndex]) {
      e.preventDefault();
      handleSelect(filtered[activeIndex].id);
    }
  };

  return (
    <div ref={containerRef} className="relative" onKeyDown={handleKeyDown}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) hover:border-(--color-accent)/60 text-xs text-(--color-text-primary) cursor-pointer transition-colors"
      >
        <span className="flex items-center gap-2 min-w-0">
          <CurrentIcon size={13} className="text-(--color-accent) shrink-0" />
          <span className="truncate">{currentType?.label || value}</span>
        </span>
        <ChevronDown size={13} className={`text-(--color-text-muted) shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute left-0 top-full mt-1.5 w-[min(440px,calc(100vw-2.5rem))] rounded-xl border border-(--color-border) bg-(--color-bg-secondary) shadow-2xl z-50 overflow-hidden flex flex-col max-h-[340px]">
          {/* Search Input */}
          <div className="flex items-center gap-2 px-2.5 py-2 border-b border-(--color-border) bg-(--color-bg-primary)">
            <Search size={13} className="text-(--color-text-muted) shrink-0" />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search widget types…"
              className="w-full bg-transparent text-xs text-(--color-text-primary) outline-none placeholder:text-(--color-text-muted)"
            />
          </div>

          {/* Category Pills */}
          <div className="flex items-center gap-1 px-2 py-1.5 border-b border-(--color-border)/70 overflow-x-auto shrink-0">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`px-2 py-0.5 rounded-md text-[10px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  category === cat.id
                    ? "bg-(--color-accent)/15 text-(--color-accent) border border-(--color-accent)/40"
                    : "text-(--color-text-muted) hover:text-(--color-text-primary) border border-transparent hover:bg-(--color-bg-tertiary)"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Compact 2-Column Grid */}
          <div className="flex-1 overflow-y-auto p-1.5 grid grid-cols-2 gap-1">
            {filtered.length === 0 ? (
              <div className="col-span-2 py-6 text-center text-[11px] text-(--color-text-muted)">
                No matching widget types.
              </div>
            ) : (
              filtered.map((t, idx) => {
                const Icon = TYPE_META[t.id]?.icon || BarChart3;
                const isSelected = t.id === value;
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => handleSelect(t.id)}
                    className={`flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-[11px] cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-(--color-accent)/15 border border-(--color-accent)/40 text-(--color-text-primary) font-medium"
                        : isActive
                        ? "bg-(--color-bg-tertiary) border border-transparent text-(--color-text-primary)"
                        : "border border-transparent text-(--color-text-secondary) hover:bg-(--color-bg-tertiary)/70"
                    }`}
                  >
                    <Icon size={13} className={isSelected ? "text-(--color-accent) shrink-0" : "text-(--color-text-muted) shrink-0"} />
                    <span className="truncate">{t.label}</span>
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
