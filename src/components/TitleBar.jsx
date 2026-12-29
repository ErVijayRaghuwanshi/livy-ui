import { useState, useRef, useEffect, useMemo } from "react";
import { Zap, Search, Sparkles, LayoutDashboard, ChevronDown, Check, Settings, Sun, Moon } from "lucide-react";
import { useLivy } from "../context/LivyContext";
import { useSqlFiles } from "../context/SqlFilesContext";
import { isDashboardFile, getDashboardSearchMeta, filterDashboardsByQuery } from "../utils/dashboardSchema";

const isMac = typeof window !== "undefined" && navigator.platform.toUpperCase().indexOf("MAC") >= 0;

export default function TitleBar({
  onOpenCommandPalette,
  onOpenComputePanel,
  isAiPanelOpen,
  isAiEnabled = false,
  onToggleAiPanel,
  isHiddenOnMobile = false,
  hideCommandPalette = false,
  workspaceMode = "sql",
  theme = "dark",
  onToggleTheme,
  onOpenSettings,
  selectedDashboardId = null,
  onSelectDashboard,
}) {
  const { activeHost, sessionState, isDoris } = useLivy();
  const { files } = useSqlFiles();
  const [dashMenuOpen, setDashMenuOpen] = useState(false);
  const [dashSearch, setDashSearch] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [isDashboardWelcome, setIsDashboardWelcome] = useState(() => {
    try {
      return localStorage.getItem("livy-dashboards-show-welcome") === "true";
    } catch {
      return false;
    }
  });
  const dashMenuRef = useRef(null);

  useEffect(() => {
    const onWelcomeChange = (e) => {
      if (typeof e?.detail?.showWelcome === "boolean") {
        setIsDashboardWelcome(e.detail.showWelcome);
      }
    };
    window.addEventListener("livy-dashboard-welcome-changed", onWelcomeChange);
    return () => window.removeEventListener("livy-dashboard-welcome-changed", onWelcomeChange);
  }, []);

  const dashboards = useMemo(() => {
    return (files || [])
      .filter((f) => isDashboardFile(f))
      .map((f) => getDashboardSearchMeta(f));
  }, [files]);

  const activeDash = useMemo(() => {
    if (isDashboardWelcome || !selectedDashboardId) return null;
    return dashboards.find((d) => d.id === selectedDashboardId) || null;
  }, [dashboards, selectedDashboardId, isDashboardWelcome]);

  const filteredDashboards = useMemo(
    () => filterDashboardsByQuery(dashboards, dashSearch),
    [dashboards, dashSearch]
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [dashSearch, dashMenuOpen]);

  useEffect(() => {
    if (!dashMenuOpen) return;
    const onOutside = (e) => {
      if (dashMenuRef.current && !dashMenuRef.current.contains(e.target)) {
        setDashMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [dashMenuOpen]);

  const stateColors = {
    not_started: "bg-gray-500",
    starting: "bg-yellow-500 animate-pulse",
    idle: "bg-green-500",
    busy: "bg-blue-500 animate-pulse",
    error: "bg-red-500",
    dead: "bg-red-700",
    killed: "bg-red-700",
    shutting_down: "bg-orange-500 animate-pulse",
    success: "bg-green-500",
  };

  return (
    <div
      aria-hidden={isHiddenOnMobile || undefined}
      inert={isHiddenOnMobile || undefined}
      className={`relative flex items-center justify-between px-2.5 sm:px-3 bg-(--color-bg-secondary) border-(--color-border) shrink-0 select-none text-xs text-(--color-text-secondary) z-40 gap-2 transition-[height,opacity] duration-150 ease-out ${
        isHiddenOnMobile
          ? "h-0 opacity-0 border-b-0 pointer-events-none overflow-hidden sm:h-9 sm:opacity-100 sm:border-b sm:pointer-events-auto sm:overflow-visible"
          : "h-10 sm:h-9 border-b opacity-100"
      }`}
    >
      {/* Left: Brand logo & name */}
      <div className="flex items-center gap-1.5 sm:gap-2 font-semibold text-(--color-text-primary) z-10 shrink-0">
        <Zap size={15} className="text-(--color-accent) fill-current shrink-0" />
        <span className="hidden sm:inline tracking-tight text-[12px] font-medium">Livy UI</span>
      </div>

      {/* Center: Command Center Pill (SQL) or Quick Dashboard Switcher (Dashboards); empty on Home */}
      {workspaceMode === "sql" && !hideCommandPalette ? (
        <div className="flex-1 min-w-0 max-w-[460px] sm:absolute sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:px-4 z-10">
          <button
            onClick={onOpenCommandPalette}
            className="flex items-center justify-between w-full h-7 sm:h-6.5 px-2.5 sm:px-3 bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary)/60 border border-(--color-border) hover:border-(--color-accent)/40 rounded-lg text-(--color-text-muted) hover:text-(--color-text-primary) transition-all cursor-pointer shadow-xs"
          >
            <div className="flex items-center gap-1.5 truncate">
              <Search size={12} className="shrink-0 text-(--color-text-muted)" />
              <span className="truncate text-[11px]">
                <span className="sm:hidden">Search or commands…</span>
                <span className="hidden sm:inline">Search files or run commands</span>
              </span>
            </div>
            <span className="hidden sm:inline text-[9px] font-mono bg-(--color-bg-tertiary) px-1.5 py-0.5 rounded border border-(--color-border) text-(--color-text-muted) shrink-0">
              {isMac ? "⌘P" : "Ctrl+P"}
            </span>
          </button>
        </div>
      ) : workspaceMode === "dashboards" ? (
        <div
          ref={dashMenuRef}
          className="relative flex-1 min-w-0 max-w-[420px] sm:absolute sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:px-4 z-50"
        >
          <button
            type="button"
            onClick={() => {
              setDashSearch("");
              setDashMenuOpen((v) => !v);
            }}
            className="flex items-center justify-between w-full h-7 sm:h-6.5 px-2.5 sm:px-3 bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary)/60 border border-(--color-border) hover:border-indigo-400/50 rounded-lg text-(--color-text-primary) transition-all cursor-pointer shadow-xs gap-2"
            title="Switch or search dashboards"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <LayoutDashboard size={12} className="shrink-0 text-indigo-400" />
              <span className="truncate text-[11px] font-medium">
                {activeDash ? activeDash.title : "Switch or search dashboards…"}
              </span>
            </div>
            <ChevronDown size={12} className="shrink-0 text-(--color-text-muted)" />
          </button>

          {dashMenuOpen && (
            <div className="absolute left-0 right-0 sm:left-4 sm:right-4 top-full mt-1.5 rounded-xl border border-(--color-border) bg-(--color-bg-secondary) shadow-2xl overflow-hidden z-50">
              <div className="p-2 border-b border-(--color-border)">
                <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-(--color-bg-primary) border border-(--color-border)">
                  <Search size={12} className="text-(--color-text-muted) shrink-0" />
                  <input
                    autoFocus
                    value={dashSearch}
                    onChange={(e) => setDashSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowDown") {
                        e.preventDefault();
                        setActiveIndex((idx) =>
                          filteredDashboards.length > 0
                            ? (idx + 1) % filteredDashboards.length
                            : 0
                        );
                      } else if (e.key === "ArrowUp") {
                        e.preventDefault();
                        setActiveIndex((idx) =>
                          filteredDashboards.length > 0
                            ? (idx - 1 + filteredDashboards.length) % filteredDashboards.length
                            : 0
                        );
                      } else if (e.key === "Enter") {
                        e.preventDefault();
                        const target = filteredDashboards[activeIndex] || filteredDashboards[0];
                        if (target) {
                          onSelectDashboard?.(target.id);
                          setDashMenuOpen(false);
                        }
                      } else if (e.key === "Escape") {
                        e.preventDefault();
                        setDashMenuOpen(false);
                      }
                    }}
                    placeholder="Filter dashboards or widgets…"
                    className="w-full bg-transparent text-xs text-(--color-text-primary) outline-none"
                  />
                </div>
              </div>
              <div className="max-h-64 overflow-y-auto p-1.5 space-y-0.5">
                {filteredDashboards.length === 0 ? (
                  <div className="py-4 text-center text-[11px] text-(--color-text-muted)">
                    No dashboards found
                  </div>
                ) : (
                  filteredDashboards.map((d, idx) => {
                    const isSelected = d.id === selectedDashboardId && !isDashboardWelcome;
                    const isHighlighted = idx === activeIndex;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => {
                          onSelectDashboard?.(d.id);
                          setDashMenuOpen(false);
                        }}
                        className={`flex items-center justify-between gap-2 w-full px-2.5 py-1.5 rounded-lg text-left text-xs cursor-pointer transition-colors ${
                          isSelected
                            ? "bg-indigo-500/15 text-indigo-300"
                            : isHighlighted
                            ? "bg-(--color-bg-tertiary) text-(--color-text-primary)"
                            : "text-(--color-text-primary) hover:bg-(--color-bg-tertiary)"
                        }`}
                      >
                        <div className="flex flex-col min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <LayoutDashboard size={12} className="shrink-0 text-indigo-400" />
                            <span className="truncate font-medium">{d.title}</span>
                          </div>
                          {d.matchedWidgets.length > 0 && (
                            <span className="pl-5 truncate text-[10px] text-(--color-text-muted)">
                              Widget: {d.matchedWidgets.slice(0, 2).join(", ")}
                              {d.matchedWidgets.length > 2 ? ` +${d.matchedWidgets.length - 2}` : ""}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 text-[10px] font-mono text-(--color-text-muted)">
                          <span>{d.widgetCount}w</span>
                          <span className="px-1 py-0.2 rounded bg-(--color-bg-primary) border border-(--color-border) uppercase">
                            {d.engine}
                          </span>
                          {isSelected && <Check size={12} className="text-indigo-400" />}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      ) : null}

      {/* Right: Mode-appropriate actions */}
      <div className="flex items-center gap-1.5 z-10 shrink-0">
        {workspaceMode === "home" && onToggleTheme && (
          <button
            type="button"
            onClick={onToggleTheme}
            className="flex items-center justify-center p-1.5 rounded-md border border-(--color-border) bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary)/60 text-(--color-text-secondary) hover:text-(--color-text-primary) transition-all cursor-pointer"
            title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          >
            {theme === "dark" ? <Sun size={13} /> : <Moon size={13} />}
          </button>
        )}
        {workspaceMode === "home" && onOpenSettings && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center justify-center p-1.5 rounded-md border border-(--color-border) bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary)/60 text-(--color-text-secondary) hover:text-(--color-text-primary) transition-all cursor-pointer"
            title="Settings"
          >
            <Settings size={13} />
          </button>
        )}
        {isAiEnabled && workspaceMode !== "home" && (
          <button
            onClick={onToggleAiPanel}
            className={`hidden sm:flex items-center justify-center p-1.5 min-h-[28px] sm:min-h-0 rounded-md border transition-all cursor-pointer ${
              isAiPanelOpen
                ? "bg-purple-500/15 text-purple-500 border-purple-500/40 shadow-[0_0_8px_rgba(168,85,247,0.2)]"
                : "bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary)/60 text-(--color-text-secondary) hover:text-(--color-text-primary) border-(--color-border)"
            }`}
            title={isMac ? "Toggle Chat (⌘⇧A)" : "Toggle Chat (Ctrl+Shift+A)"}
          >
            <Sparkles size={13} className={isAiPanelOpen ? "text-purple-500" : "text-(--color-text-muted)"} />
          </button>
        )}
      </div>
    </div>
  );
}
