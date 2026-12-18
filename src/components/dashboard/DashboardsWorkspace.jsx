import { useState, useMemo, useEffect, useRef } from "react";
import {
  LayoutDashboard,
  Plus,
  Search,
  Trash2,
  PanelLeftClose,
  PanelLeftOpen,
  Edit2,
  Download,
  Upload,
  Copy,
  Sparkles,
} from "lucide-react";
import { useSqlFiles } from "../../context/SqlFilesContext";
import { isDashboardFile } from "../../utils/dashboardSchema";
import { serializeBenchmarkDemoDashboard } from "../../utils/demoBenchmarkDashboard";
import DashboardView from "./DashboardView";

export default function DashboardsWorkspace({
  selectedDashboardId,
  onSelectDashboard,
  onOpenInSqlEditor,
  isLeftBarHidden = false,
  onToggleLeftBar,
}) {
  const { files, addFile, removeFile, renameFile } = useSqlFiles();
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    try {
      const saved = localStorage.getItem("livy-dashboards-sidebar-open");
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });
  const [search, setSearch] = useState("");
  const [showWelcome, setShowWelcome] = useState(() => {
    try {
      return localStorage.getItem("livy-dashboards-show-welcome") === "true";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem("livy-dashboards-show-welcome", String(showWelcome));
    } catch {}
  }, [showWelcome]);

  useEffect(() => {
    const onExternalSelect = () => setShowWelcome(false);
    window.addEventListener("livy-select-dashboard", onExternalSelect);
    return () => window.removeEventListener("livy-select-dashboard", onExternalSelect);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("livy-dashboards-sidebar-open", String(sidebarOpen));
    } catch {}
  }, [sidebarOpen]);
  const [renamingId, setRenamingId] = useState(null);
  const [renameVal, setRenameVal] = useState("");
  const fileInputRef = useRef(null);

  const dashboards = useMemo(
    () => (files || []).filter((f) => isDashboardFile(f)),
    [files]
  );

  const hasBenchmarkDemo = useMemo(
    () =>
      dashboards.some((d) => {
        const name = String(d.name || "").toLowerCase();
        if (name.includes("livy-ui-benchmark-showcase")) return true;
        try {
          const parsed = JSON.parse(d.content || "{}");
          return parsed?.title === "Livy UI Benchmark & Widget Showcase";
        } catch {
          return false;
        }
      }),
    [dashboards]
  );
  const [loadingDemo, setLoadingDemo] = useState(false);

  const filteredDashboards = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return dashboards;
    return dashboards.filter((d) =>
      String(d.name || "").toLowerCase().includes(q)
    );
  }, [dashboards, search]);

  const activeDashboard = useMemo(() => {
    if (showWelcome) return null;
    if (selectedDashboardId) {
      const found = dashboards.find((d) => d.id === selectedDashboardId);
      if (found) return found;
    }
    return dashboards[0] || null;
  }, [dashboards, selectedDashboardId, showWelcome]);

  useEffect(() => {
    if (!showWelcome && activeDashboard && activeDashboard.id !== selectedDashboardId) {
      onSelectDashboard?.(activeDashboard.id);
    }
  }, [activeDashboard, selectedDashboardId, onSelectDashboard, showWelcome]);

  const handleSelectDashboard = (id) => {
    setShowWelcome(false);
    onSelectDashboard?.(id);
  };

  const handleCreate = async () => {
    const created = await addFile({ fileType: "dashboard", open: false });
    if (created?.id) {
      setShowWelcome(false);
      onSelectDashboard?.(created.id);
    }
  };

  const handleLoadBenchmarkDemo = async () => {
    if (hasBenchmarkDemo || loadingDemo) return;
    setLoadingDemo(true);
    try {
      const created = await addFile({
        fileType: "dashboard",
        name: "livy-ui-benchmark-showcase.dashboard.json",
        content: serializeBenchmarkDemoDashboard(),
        open: false,
      });
      if (created?.id) {
        try {
          localStorage.setItem("livy-demo-dashboard-seeded-v1", "1");
        } catch {
          // ignore storage errors
        }
        setShowWelcome(false);
        onSelectDashboard?.(created.id);
      }
    } finally {
      setLoadingDemo(false);
    }
  };

  // Seed a default table-free Benchmark & Widget Showcase dashboard on first visit
  useEffect(() => {
    if (dashboards.length > 0) return;
    try {
      if (localStorage.getItem("livy-demo-dashboard-seeded-v1") === "1") return;
      localStorage.setItem("livy-demo-dashboard-seeded-v1", "1");
    } catch {
      return;
    }
    addFile({
      fileType: "dashboard",
      name: "livy-ui-benchmark-showcase.dashboard.json",
      content: serializeBenchmarkDemoDashboard(),
      open: false,
    });
  }, [dashboards.length, addFile]);

  const handleDuplicate = async (d) => {
    const base = String(d.name || "Dashboard").replace(/\.dashboard\.json$/i, "");
    const created = await addFile({
      fileType: "dashboard",
      name: `${base}_copy.dashboard.json`,
      content: d.content,
      open: false,
    });
    if (created?.id) {
      setShowWelcome(false);
      onSelectDashboard?.(created.id);
    }
  };

  const handleExport = (d) => {
    const blob = new Blob([d.content || "{}"], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = d.name?.toLowerCase().endsWith(".json")
      ? d.name
      : `${d.name || "dashboard"}.dashboard.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      JSON.parse(text);
      const cleanName = file.name.toLowerCase().endsWith(".dashboard.json")
        ? file.name
        : `${file.name.replace(/\.json$/i, "")}.dashboard.json`;
      const created = await addFile({
        fileType: "dashboard",
        name: cleanName,
        content: text,
        open: false,
      });
      if (created?.id) {
        setShowWelcome(false);
        onSelectDashboard?.(created.id);
      }
    } catch {
      // ignore invalid JSON file
    }
  };

  const commitRename = (id) => {
    const clean = renameVal.trim();
    if (clean) {
      const finalName = clean.toLowerCase().endsWith(".dashboard.json")
        ? clean
        : `${clean}.dashboard.json`;
      renameFile(id, finalName);
    }
    setRenamingId(null);
  };

  return (
    <div className="flex flex-1 min-h-0 min-w-0 gap-1.5 overflow-hidden">
      {/* Left Dashboards Sidebar */}
      {sidebarOpen ? (
        <aside className="hidden sm:flex flex-col w-60 shrink-0 rounded-xl border border-(--color-border) bg-(--color-bg-secondary) overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2.5 border-b border-(--color-border)">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-(--color-text-primary)">
              <LayoutDashboard size={14} className="text-indigo-400" />
              <span>Dashboards</span>
              <span className="text-[11px] font-normal text-(--color-text-muted)">
                ({dashboards.length})
              </span>
            </div>
            <div className="flex items-center gap-1">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.dashboard.json"
                onChange={handleImportFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) hover:text-(--color-text-primary) cursor-pointer"
                title="Import Dashboard JSON"
              >
                <Upload size={13} />
              </button>
              <button
                type="button"
                onClick={handleCreate}
                className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) hover:text-(--color-accent) cursor-pointer"
                title="New Dashboard"
              >
                <Plus size={14} />
              </button>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) hover:text-(--color-text-primary) cursor-pointer"
                title="Collapse Dashboards Sidebar"
              >
                <PanelLeftClose size={14} />
              </button>
            </div>
          </div>

          <div className="p-2 border-b border-(--color-border)/60">
            <div className="relative">
              <Search
                size={12}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-(--color-text-muted)"
              />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter dashboards…"
                className="w-full pl-7 pr-2 py-1 rounded-md bg-(--color-bg-primary) border border-(--color-border) text-xs text-(--color-text-primary) outline-none focus:border-(--color-accent)"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
            {filteredDashboards.map((d) => {
              const isActive = activeDashboard?.id === d.id;
              return (
                <div
                  key={d.id}
                  onClick={() => onSelectDashboard?.(d.id)}
                  className={`group flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                    isActive
                      ? "bg-(--color-bg-elevated) text-(--color-text-primary) font-medium border border-(--color-border)"
                      : "text-(--color-text-secondary) hover:bg-(--color-bg-tertiary)/50 hover:text-(--color-text-primary) border border-transparent"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <LayoutDashboard
                      size={13}
                      className={`shrink-0 ${
                        isActive ? "text-indigo-400" : "text-indigo-400/60"
                      }`}
                    />
                    {renamingId === d.id ? (
                      <input
                        autoFocus
                        value={renameVal}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setRenameVal(e.target.value)}
                        onBlur={() => commitRename(d.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") commitRename(d.id);
                          if (e.key === "Escape") setRenamingId(null);
                        }}
                        className="w-full px-1 py-0.5 rounded bg-(--color-bg-primary) border border-(--color-accent) text-xs text-(--color-text-primary) outline-none"
                      />
                    ) : (
                      <span
                        className="truncate"
                        title={d.name}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setRenamingId(d.id);
                          setRenameVal(d.name);
                        }}
                      >
                        {d.name.replace(/\.dashboard\.json$/i, "")}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDuplicate(d);
                      }}
                      className="p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-(--color-text-primary) cursor-pointer"
                      title="Duplicate"
                    >
                      <Copy size={11} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleExport(d);
                      }}
                      className="p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-(--color-text-primary) cursor-pointer"
                      title="Export JSON"
                    >
                      <Download size={11} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setRenamingId(d.id);
                        setRenameVal(d.name);
                      }}
                      className="p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-(--color-text-primary) cursor-pointer"
                      title="Rename"
                    >
                      <Edit2 size={11} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeFile(d.id);
                      }}
                      className="p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-(--color-error) cursor-pointer"
                      title="Delete Dashboard"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>
              );
            })}

            {filteredDashboards.length === 0 && search.trim() !== "" && (
              <div className="text-center py-6 px-2 text-xs text-(--color-text-muted)">
                No dashboards match "{search}".
              </div>
            )}
          </div>
        </aside>
      ) : null}

      {/* Main Dedicated Dashboard Canvas */}
      <div className="flex flex-col flex-1 min-h-0 min-w-0 rounded-xl border border-(--color-border) bg-(--color-bg-primary) shadow-xs overflow-hidden">
        {activeDashboard ? (
          <DashboardView
            key={activeDashboard.id}
            file={activeDashboard}
            dashboards={dashboards}
            sidebarOpen={sidebarOpen}
            onOpenSidebar={() => setSidebarOpen(true)}
            isLeftBarHidden={isLeftBarHidden}
            onToggleLeftBar={() => {
              if (!isLeftBarHidden && sidebarOpen) {
                setSidebarOpen(false);
              }
              onToggleLeftBar?.();
            }}
            onSelectDashboard={handleSelectDashboard}
            onCreateDashboard={handleCreate}
            onCloseDashboard={() => {
              setShowWelcome(true);
              onSelectDashboard?.(null);
            }}
            onOpenInSqlEditor={onOpenInSqlEditor}
          />
        ) : (
          <div className="flex flex-col flex-1 min-h-0 overflow-y-auto p-6 sm:p-10">
            <div className="max-w-4xl w-full mx-auto space-y-6 my-auto">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-(--color-border)">
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-400 shrink-0">
                    <LayoutDashboard size={24} />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-lg font-semibold text-(--color-text-primary)">
                      Dashboards &amp; Visual Analytics
                    </h2>
                    <p className="text-xs text-(--color-text-muted) max-w-lg">
                      Build interactive BI dashboards powered by DuckDB-WASM, Apache Doris, or Spark SQL with drag-and-drop file uploads, cross-filtering, and AST lineage.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {isLeftBarHidden && onToggleLeftBar && (
                    <button
                      type="button"
                      onClick={onToggleLeftBar}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-(--color-border) bg-(--color-bg-secondary) hover:bg-(--color-bg-tertiary) text-(--color-text-primary) text-xs font-medium cursor-pointer"
                      title="Show left navigation bar"
                    >
                      <PanelLeftOpen size={13} />
                      Show Left Bar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-(--color-border) bg-(--color-bg-secondary) hover:bg-(--color-bg-tertiary) text-(--color-text-primary) text-xs font-medium cursor-pointer"
                  >
                    <Upload size={13} />
                    Import JSON
                  </button>
                  <button
                    type="button"
                    disabled={hasBenchmarkDemo || loadingDemo}
                    onClick={handleLoadBenchmarkDemo}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-(--color-accent)/40 bg-(--color-accent)/10 hover:bg-(--color-accent)/20 text-(--color-accent) text-xs font-medium cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-(--color-accent)/10"
                    title={
                      hasBenchmarkDemo
                        ? "Benchmark Demo dashboard is already loaded"
                        : "Create a self-contained demo dashboard showcasing all widgets & Livy UI benchmarks"
                    }
                  >
                    <Sparkles size={13} />
                    {hasBenchmarkDemo ? "Benchmark Demo Loaded" : loadingDemo ? "Loading Demo…" : "Load Benchmark Demo"}
                  </button>
                  <button
                    type="button"
                    onClick={handleCreate}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-(--color-accent) text-white text-xs font-medium hover:bg-(--color-accent-hover) cursor-pointer"
                  >
                    <Plus size={14} />
                    New Dashboard
                  </button>
                </div>
              </div>

              {dashboards.length > 0 ? (
                <div className="space-y-3">
                  <div className="text-xs font-semibold uppercase tracking-wide text-(--color-text-muted)">
                    Your Dashboards ({dashboards.length})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {dashboards.map((d) => {
                      let title = String(d.name || "Dashboard").replace(/\.dashboard\.json$/i, "");
                      let desc = "";
                      let widgetCount = 0;
                      let engine = "auto";
                      try {
                        const parsed = JSON.parse(d.content || "{}");
                        if (parsed.title) title = parsed.title;
                        if (parsed.description) desc = parsed.description;
                        if (Array.isArray(parsed.widgets)) widgetCount = parsed.widgets.length;
                        if (parsed.compute?.engine) engine = parsed.compute.engine;
                      } catch {}
                      return (
                        <div
                          key={d.id}
                          onClick={() => handleSelectDashboard(d.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              handleSelectDashboard(d.id);
                            }
                          }}
                          className="group flex flex-col justify-between p-3.5 rounded-xl border border-(--color-border) bg-(--color-bg-secondary) hover:border-(--color-accent)/60 hover:bg-(--color-bg-tertiary)/40 transition-colors cursor-pointer text-left space-y-2.5"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-(--color-text-primary) truncate">
                                {title}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  removeFile(d.id);
                                }}
                                title="Delete Dashboard"
                                className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-(--color-error)/15 text-(--color-text-muted) hover:text-(--color-error) cursor-pointer transition-opacity"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                            {desc && (
                              <p className="text-[11px] text-(--color-text-muted) line-clamp-2">
                                {desc}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center justify-between text-[10px] font-mono text-(--color-text-muted) pt-1 border-t border-(--color-border)/50">
                            <span>{widgetCount} widgets</span>
                            <span className="px-1.5 py-0.5 rounded bg-(--color-bg-primary) border border-(--color-border) uppercase">
                              {engine}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-10 px-6 rounded-xl border border-dashed border-(--color-border) bg-(--color-bg-secondary)/50 text-center space-y-3">
                  <p className="text-xs text-(--color-text-muted) max-w-md">
                    No dashboards yet. Create a blank dashboard or import a <code className="font-mono">.dashboard.json</code> file from the <code className="font-mono">dashboards/</code> folder.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
