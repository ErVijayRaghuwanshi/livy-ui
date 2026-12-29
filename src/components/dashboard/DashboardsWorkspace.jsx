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
  History,
  AlertTriangle,
  Clock,
  X,
} from "lucide-react";

const LAST_OPENED_STORAGE_KEY = "livy-dashboard-last-opened";

function formatLastOpened(ts) {
  if (!ts || !Number.isFinite(Number(ts))) return null;
  const diffSec = Math.max(0, Math.floor((Date.now() - Number(ts)) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(Number(ts)).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}
import { useSqlFiles } from "../../context/SqlFilesContext";
import {
  isDashboardFile,
  getDashboardSearchMeta,
  filterDashboardsByQuery,
  mergeDashboardWidgets,
  parseDashboardContent,
  serializeDashboardContent,
  createBlankDashboard,
} from "../../utils/dashboardSchema";
import { serializeBenchmarkDemoDashboard } from "../../utils/demoBenchmarkDashboard";
import {
  saveDashboardVersion,
  deleteDashboardVersions,
  summarizeDashboardDiff,
} from "../../utils/dashboardVersioning";

function buildUniqueDashboardName(rawName, existingDashboards = []) {
  const base = String(rawName || "dashboard")
    .replace(/\.dashboard\.json$/i, "")
    .replace(/\.json$/i, "")
    .trim() || "dashboard";
  const existingNames = new Set(
    existingDashboards.map((d) => String(d?.name || "").toLowerCase())
  );
  let candidate = `${base}_copy.dashboard.json`;
  let idx = 2;
  while (existingNames.has(candidate.toLowerCase())) {
    candidate = `${base}_copy_${idx++}.dashboard.json`;
  }
  return candidate;
}
import DashboardView from "./DashboardView";
import DashboardVersionModal from "./DashboardVersionModal";
import SidebarPanelHeader from "../SidebarPanelHeader";
import SidebarResizeHandle from "../SidebarResizeHandle";

export default function DashboardsWorkspace({
  selectedDashboardId,
  onSelectDashboard,
  onOpenInSqlEditor,
  isLeftBarHidden = false,
  onToggleLeftBar,
  sidebarOpen: controlledSidebarOpen,
  onToggleSidebar,
}) {
  const { files, addFile, updateContent, removeFile, renameFile } = useSqlFiles();
  const [internalSidebarOpen, setInternalSidebarOpen] = useState(() => {
    try {
      const saved = localStorage.getItem("livy-dashboards-sidebar-open");
      return saved === null ? false : saved === "true";
    } catch {
      return false;
    }
  });
  const isControlled = typeof controlledSidebarOpen === "boolean";
  const sidebarOpen = isControlled ? controlledSidebarOpen : internalSidebarOpen;
  const setSidebarOpen = (valOrFn) => {
    if (isControlled) {
      const next = typeof valOrFn === "function" ? valOrFn(controlledSidebarOpen) : valOrFn;
      if (next !== controlledSidebarOpen) onToggleSidebar?.();
      return;
    }
    setInternalSidebarOpen(valOrFn);
  };
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    try {
      const saved = Number(localStorage.getItem("livy-dashboards-sidebar-width"));
      return Number.isFinite(saved) && saved >= 180 && saved <= 520 ? saved : 240;
    } catch {
      return 240;
    }
  });
  const [isSidebarDragging, setIsSidebarDragging] = useState(false);
  const dragCleanupRef = useRef(null);

  useEffect(() => {
    return () => {
      if (dragCleanupRef.current) {
        dragCleanupRef.current();
        dragCleanupRef.current = null;
      }
    };
  }, []);

  const handleSidebarResizeStart = (e) => {
    e.preventDefault();
    if (dragCleanupRef.current) {
      dragCleanupRef.current();
      dragCleanupRef.current = null;
    }
    const startX = e.clientX;
    const wasCollapsed = !sidebarOpen;
    const startW = wasCollapsed ? 0 : sidebarWidth;
    setIsSidebarDragging(true);
    let latestW = sidebarWidth;
    let dragged = false;
    let didCollapse = wasCollapsed;

    const onMove = (ev) => {
      const deltaX = ev.clientX - startX;
      if (Math.abs(deltaX) > 3) dragged = true;
      const targetWidth = wasCollapsed ? deltaX : startW + deltaX;
      if (targetWidth < 60) {
        didCollapse = true;
        setSidebarOpen(false);
      } else {
        didCollapse = false;
        setSidebarOpen(true);
        latestW = Math.min(600, Math.max(180, targetWidth));
        setSidebarWidth(latestW);
      }
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      dragCleanupRef.current = null;
    };
    const onUp = () => {
      cleanup();
      setIsSidebarDragging(false);
      if (!dragged && wasCollapsed) {
        setSidebarOpen(true);
        didCollapse = false;
      }
      if (!didCollapse) {
        try {
          localStorage.setItem("livy-dashboards-sidebar-width", String(latestW));
        } catch {}
      }
    };
    dragCleanupRef.current = cleanup;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const [search, setSearch] = useState("");
  const [welcomeSearch, setWelcomeSearch] = useState("");
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deletingIds, setDeletingIds] = useState(() => new Set());
  const [isImportDragOver, setIsImportDragOver] = useState(false);
  const [importConflict, setImportConflict] = useState(null);
  const [importCopyName, setImportCopyName] = useState("");
  const [importError, setImportError] = useState(null);
  const [importNotice, setImportNotice] = useState(null);
  const [versionModalId, setVersionModalId] = useState(null);
  const [draftDashboard, setDraftDashboard] = useState(null);
  const [lastOpenedMap, setLastOpenedMap] = useState(() => {
    try {
      const raw = localStorage.getItem(LAST_OPENED_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  });
  const [showWelcome, setShowWelcome] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("mode") === "dashboards" && params.get("dashboard")) {
        return false;
      }
      const saved = localStorage.getItem("livy-dashboards-show-welcome");
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem("livy-dashboards-show-welcome", String(showWelcome));
      window.dispatchEvent(
        new CustomEvent("livy-dashboard-welcome-changed", { detail: { showWelcome } })
      );
    } catch {}
  }, [showWelcome]);

  useEffect(() => {
    const onExternalSelect = () => setShowWelcome(false);
    const onShowWelcome = () => setShowWelcome(true);
    window.addEventListener("livy-select-dashboard", onExternalSelect);
    window.addEventListener("livy-dashboard-show-welcome", onShowWelcome);
    return () => {
      window.removeEventListener("livy-select-dashboard", onExternalSelect);
      window.removeEventListener("livy-dashboard-show-welcome", onShowWelcome);
    };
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

  const dashboardMetas = useMemo(
    () => dashboards.map((d) => getDashboardSearchMeta(d)),
    [dashboards]
  );

  const filteredDashboards = useMemo(
    () => filterDashboardsByQuery(dashboardMetas, search),
    [dashboardMetas, search]
  );

  const filteredWelcomeDashboards = useMemo(
    () => filterDashboardsByQuery(dashboardMetas, welcomeSearch),
    [dashboardMetas, welcomeSearch]
  );

  const activeDashboard = useMemo(() => {
    if (draftDashboard) return draftDashboard;
    if (showWelcome) return null;
    if (selectedDashboardId) {
      const found = dashboards.find((d) => d.id === selectedDashboardId);
      if (found) return found;
    }
    return dashboards[0] || null;
  }, [draftDashboard, dashboards, selectedDashboardId, showWelcome]);

  // Toggleable via the left ActivityBar Dashboards Explorer button (and hidden in fullscreen focus mode).
  const effectiveSidebarOpen = sidebarOpen && !(isLeftBarHidden && activeDashboard);

  useEffect(() => {
    if (!draftDashboard && !showWelcome && activeDashboard && activeDashboard.id !== selectedDashboardId) {
      onSelectDashboard?.(activeDashboard.id);
    }
  }, [draftDashboard, activeDashboard, selectedDashboardId, onSelectDashboard, showWelcome]);

  useEffect(() => {
    if (!activeDashboard?.id || activeDashboard?.isDraft) return;
    const id = activeDashboard.id;
    const now = Date.now();
    setLastOpenedMap((prev) => {
      const next = { ...prev, [id]: now };
      try {
        localStorage.setItem(LAST_OPENED_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, [activeDashboard?.id, activeDashboard?.isDraft]);

  const handleSelectDashboard = (id) => {
    setDraftDashboard(null);
    setShowWelcome(false);
    onSelectDashboard?.(id);
  };

  // Draft-First creation: opens an in-memory blank canvas in Edit Mode without
  // writing Dashboard_N files to storage until the user explicitly saves.
  const handleCreate = () => {
    const content = serializeDashboardContent(createBlankDashboard("Untitled Dashboard"));
    setDraftDashboard({
      id: "__draft__",
      name: "Untitled.dashboard.json",
      content,
      isDraft: true,
    });
    setShowWelcome(false);
  };

  const handleUpdateDraftContent = (content) => {
    setDraftDashboard((prev) => (prev ? { ...prev, content } : prev));
  };

  const handleSaveDraft = async (contentOverride = null) => {
    const rawContent = contentOverride ?? draftDashboard?.content ?? "{}";
    let title = "Untitled Dashboard";
    try {
      const parsed = JSON.parse(rawContent);
      if (parsed?.title) title = String(parsed.title).trim() || title;
    } catch {}
    const slug = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || "dashboard";
    const existingNames = new Set(
      dashboards.map((d) => String(d?.name || "").toLowerCase())
    );
    let fileName = `${slug}.dashboard.json`;
    let idx = 2;
    while (existingNames.has(fileName.toLowerCase())) {
      fileName = `${slug}_${idx++}.dashboard.json`;
    }
    const created = await addFile({
      fileType: "dashboard",
      name: fileName,
      content: rawContent,
      open: false,
    });
    if (created?.id) {
      saveDashboardVersion(created.id, rawContent, {
        message: "Created dashboard",
        source: "create",
      });
      setDraftDashboard(null);
      setShowWelcome(false);
      onSelectDashboard?.(created.id);
    }
  };

  const handleDiscardDraft = () => {
    setDraftDashboard(null);
    setShowWelcome(true);
    onSelectDashboard?.(null);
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

  const handleDuplicate = async (d) => {
    const copyName = buildUniqueDashboardName(d.name || "Dashboard", dashboards);
    const created = await addFile({
      fileType: "dashboard",
      name: copyName,
      content: d.content,
      open: false,
    });
    if (created?.id) {
      saveDashboardVersion(created.id, d.content || "{}", {
        message: `Duplicated from ${d.name}`,
        source: "duplicate",
      });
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
    setImportError(null);
    setImportNotice(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        setImportError(`"${file.name}" must contain a dashboard JSON object.`);
        return;
      }
      const cleanName = file.name.toLowerCase().endsWith(".dashboard.json")
        ? file.name
        : `${file.name.replace(/\.json$/i, "")}.dashboard.json`;
      const incomingTitle = String(parsed?.title || "").trim().toLowerCase();
      let matchedBy = null;
      const existing = dashboards.find((d) => {
        if (String(d.name || "").toLowerCase() === cleanName.toLowerCase()) {
          matchedBy = "filename";
          return true;
        }
        if (!incomingTitle) return false;
        try {
          const ep = JSON.parse(d.content || "{}");
          if (String(ep?.title || "").trim().toLowerCase() === incomingTitle) {
            matchedBy = "title";
            return true;
          }
          return false;
        } catch {
          return false;
        }
      });

      if (existing) {
        const diff = summarizeDashboardDiff(existing.content || "{}", text);
        const isIdentical = (existing.content || "").trim() === text.trim();
        setImportCopyName(buildUniqueDashboardName(cleanName, dashboards));
        setImportConflict({
          existing,
          matchedBy,
          isIdentical,
          diff,
          cleanName,
          text,
          title: parsed?.title || cleanName,
          widgetCount: Array.isArray(parsed?.widgets) ? parsed.widgets.length : 0,
        });
        return;
      }

      const created = await addFile({
        fileType: "dashboard",
        name: cleanName,
        content: text,
        open: false,
      });
      if (created?.id) {
        saveDashboardVersion(created.id, text, {
          message: "Initial import",
          source: "import",
        });
        setShowWelcome(false);
        onSelectDashboard?.(created.id);
      }
    } catch (err) {
      setImportError(`Failed to import "${file.name}": ${err?.message || "Invalid JSON file."}`);
    }
  };

  const requestDeleteDashboard = (d) => {
    let title = String(d.name || "Dashboard").replace(/\.dashboard\.json$/i, "");
    let widgetCount = 0;
    try {
      const parsed = JSON.parse(d.content || "{}");
      if (parsed.title) title = parsed.title;
      if (Array.isArray(parsed.widgets)) widgetCount = parsed.widgets.length;
    } catch {}
    setPendingDelete({ id: d.id, name: d.name, title, widgetCount });
  };

  const confirmDeleteDashboard = async () => {
    if (!pendingDelete?.id) return;
    const targetId = pendingDelete.id;
    setPendingDelete(null);
    setDeletingIds((prev) => {
      const next = new Set(prev);
      next.add(targetId);
      return next;
    });
    await new Promise((r) => setTimeout(r, 280));
    deleteDashboardVersions(targetId);
    setLastOpenedMap((prev) => {
      if (!(targetId in prev)) return prev;
      const next = { ...prev };
      delete next[targetId];
      try {
        localStorage.setItem(LAST_OPENED_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
    await removeFile(targetId);
    setDeletingIds((prev) => {
      const next = new Set(prev);
      next.delete(targetId);
      return next;
    });
  };

  const resolveImportReplace = () => {
    if (!importConflict) return;
    const { existing, text } = importConflict;
    saveDashboardVersion(existing.id, existing.content || "{}", {
      message: "Pre-import backup",
      source: "pre-import",
    });
    updateContent(existing.id, text);
    saveDashboardVersion(existing.id, text, {
      message: "Updated via JSON import",
      source: "import",
    });
    setImportConflict(null);
    setImportNotice(`Replaced "${existing.name}" (backup saved in Version History).`);
    setShowWelcome(false);
    onSelectDashboard?.(existing.id);
  };

  const resolveImportMerge = () => {
    if (!importConflict) return;
    const { existing, text, cleanName } = importConflict;
    const { model: existingModel } = parseDashboardContent(existing.content || "{}");
    const { model: incomingModel } = parseDashboardContent(text);
    const { model: mergedModel, addedCount } = mergeDashboardWidgets(existingModel, incomingModel);
    if (addedCount === 0) {
      setImportConflict(null);
      setImportNotice(`No new widgets to merge from "${cleanName}".`);
      return;
    }
    const mergedText = serializeDashboardContent(mergedModel);
    saveDashboardVersion(existing.id, existing.content || "{}", {
      message: "Pre-merge backup",
      source: "pre-import",
    });
    updateContent(existing.id, mergedText);
    saveDashboardVersion(existing.id, mergedText, {
      message: `Merged ${addedCount} widget${addedCount === 1 ? "" : "s"} from ${cleanName}`,
      source: "merge",
    });
    setImportConflict(null);
    setImportNotice(`Merged ${addedCount} new widget${addedCount === 1 ? "" : "s"} into "${existing.name}".`);
    setShowWelcome(false);
    onSelectDashboard?.(existing.id);
  };

  const resolveImportSaveAsVersion = () => {
    if (!importConflict) return;
    const { existing, text, cleanName } = importConflict;
    saveDashboardVersion(existing.id, existing.content || "{}", {
      message: "Current canvas before imported snapshot",
      source: "pre-import",
    });
    saveDashboardVersion(existing.id, text, {
      message: `Imported snapshot (${cleanName})`,
      source: "import",
    });
    setImportConflict(null);
    setImportNotice(`Saved "${cleanName}" as a new version in Version History.`);
    setVersionModalId(existing.id);
  };

  const resolveImportAsCopy = async () => {
    if (!importConflict) return;
    const { cleanName, text } = importConflict;
    const rawCustom = importCopyName.trim();
    const copyName = rawCustom
      ? rawCustom.toLowerCase().endsWith(".dashboard.json")
        ? rawCustom
        : `${rawCustom.replace(/\.json$/i, "")}.dashboard.json`
      : buildUniqueDashboardName(cleanName, dashboards);
    setImportConflict(null);
    const created = await addFile({
      fileType: "dashboard",
      name: copyName,
      content: text,
      open: false,
    });
    if (created?.id) {
      saveDashboardVersion(created.id, text, {
        message: "Imported as copy",
        source: "import",
      });
      setShowWelcome(false);
      onSelectDashboard?.(created.id);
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
    <div className={`flex flex-1 min-h-0 min-w-0 gap-0 overflow-hidden ${isSidebarDragging ? "select-none" : ""}`}>
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.dashboard.json"
        onChange={handleImportFile}
        className="hidden"
      />
      {/* Left Dashboards Sidebar */}
      {effectiveSidebarOpen && (
        <aside
          style={{ width: `${sidebarWidth}px`, minWidth: "180px", maxWidth: "600px" }}
          className="hidden sm:flex flex-col shrink-0 rounded-xl border border-(--color-border) bg-(--color-bg-secondary) shadow-xs overflow-hidden h-full"
        >
          <SidebarPanelHeader
            title="Dashboards"
            count={dashboards.length}
            icon={LayoutDashboard}
            iconClassName="text-indigo-400"
            actions={
              <>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) hover:text-(--color-text-primary) transition-colors cursor-pointer"
                  title="Import Dashboard JSON"
                >
                  <Upload size={13} />
                </button>
                <button
                  type="button"
                  onClick={handleCreate}
                  className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) hover:text-(--color-accent) transition-colors cursor-pointer"
                  title="New Dashboard"
                >
                  <Plus size={13} />
                </button>
              </>
            }
          />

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
            {filteredDashboards.map((meta) => {
              const d = meta.file;
              const isActive = activeDashboard?.id === d.id;
              return (
                <div
                  key={d.id}
                  onClick={() => handleSelectDashboard(d.id)}
                  className={`group flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                    isActive
                      ? "bg-(--color-bg-elevated) text-(--color-text-primary) font-medium border border-(--color-border)"
                      : "text-(--color-text-secondary) hover:bg-(--color-bg-tertiary)/50 hover:text-(--color-text-primary) border border-transparent"
                  } ${deletingIds.has(d.id) ? "livy-deleting" : ""}`}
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
                      <div className="flex flex-col min-w-0">
                        <span
                          className="truncate"
                          title={meta.title || d.name}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            setRenamingId(d.id);
                            setRenameVal(d.name);
                          }}
                        >
                          {d.name.replace(/\.dashboard\.json$/i, "")}
                        </span>
                        {meta.matchedWidgets.length > 0 && (
                          <span className="truncate text-[9px] text-(--color-text-muted)">
                            Widget: {meta.matchedWidgets.slice(0, 2).join(", ")}
                            {meta.matchedWidgets.length > 2 ? ` +${meta.matchedWidgets.length - 2}` : ""}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 touch-reveal shrink-0">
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
                        requestDeleteDashboard(d);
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
      )}
      <SidebarResizeHandle
        isDragging={isSidebarDragging}
        onPointerDown={handleSidebarResizeStart}
        onDoubleClick={() => {
          setSidebarOpen(true);
          setSidebarWidth(240);
          try {
            localStorage.setItem("livy-dashboards-sidebar-width", "240");
          } catch {}
        }}
        title={!effectiveSidebarOpen ? "Click or drag to expand sidebar" : "Drag to resize sidebar width, double-click to reset"}
        className="hidden sm:flex touch-none"
      />

      {/* Main Dedicated Dashboard Canvas */}
      <div className="flex flex-col flex-1 min-h-0 min-w-0 rounded-xl border border-(--color-border) bg-(--color-bg-primary) shadow-xs overflow-hidden">
        {activeDashboard ? (
          <DashboardView
            key={activeDashboard.id}
            file={activeDashboard}
            isDraft={Boolean(activeDashboard.isDraft)}
            onUpdateDraftContent={handleUpdateDraftContent}
            onSaveDraft={handleSaveDraft}
            onDiscardDraft={handleDiscardDraft}
            dashboards={dashboards}
            sidebarOpen={sidebarOpen}
            onOpenSidebar={() => setSidebarOpen(true)}
            isLeftBarHidden={isLeftBarHidden}
            onToggleLeftBar={() => {
              if (!isLeftBarHidden && sidebarOpen) {
                setSidebarOpen(false);
              } else if (isLeftBarHidden && !sidebarOpen) {
                setSidebarOpen(true);
              }
              onToggleLeftBar?.();
            }}
            onSelectDashboard={handleSelectDashboard}
            onCreateDashboard={handleCreate}
            onCloseDashboard={() => {
              if (activeDashboard.isDraft) {
                handleDiscardDraft();
                return;
              }
              setShowWelcome(true);
              if (isLeftBarHidden) {
                setSidebarOpen(true);
                onToggleLeftBar?.();
              }
              onSelectDashboard?.(null);
            }}
            onOpenInSqlEditor={onOpenInSqlEditor}
          />
        ) : (
          <div className="flex flex-col flex-1 min-h-0 overflow-y-auto p-6 sm:p-10">
            <div className="max-w-5xl w-full mx-auto space-y-6 my-auto">
              <div className="flex items-start gap-3 pb-5 border-b border-(--color-border) min-w-0">
                <div className="p-2.5 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-400 shrink-0">
                  <LayoutDashboard size={24} />
                </div>
                <div className="space-y-1 min-w-0">
                  <h2 className="text-lg font-semibold text-(--color-text-primary)">
                    Dashboards &amp; Visual Analytics
                  </h2>
                  <p className="text-xs text-(--color-text-muted) max-w-2xl">
                    Build interactive BI dashboards powered by DuckDB-WASM, Apache Doris, or Spark SQL with drag-and-drop file uploads, cross-filtering, and AST lineage.
                  </p>
                </div>
              </div>

              {dashboards.length > 0 ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold uppercase tracking-wide text-(--color-text-muted)">
                      Your Dashboards ({dashboards.length})
                    </div>
                    {dashboards.length >= 2 && (
                      <div className="relative w-full sm:w-64">
                        <Search
                          size={12}
                          className="absolute left-2.5 top-1/2 -translate-y-1/2 text-(--color-text-muted)"
                        />
                        <input
                          value={welcomeSearch}
                          onChange={(e) => setWelcomeSearch(e.target.value)}
                          placeholder="Search by title or widget…"
                          className="w-full pl-7 pr-2 py-1 rounded-md bg-(--color-bg-secondary) border border-(--color-border) text-xs text-(--color-text-primary) outline-none focus:border-(--color-accent)"
                        />
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {filteredWelcomeDashboards.length === 0 && welcomeSearch.trim() !== "" && (
                      <div className="col-span-full flex flex-col items-center justify-center py-8 px-4 rounded-xl border border-dashed border-(--color-border) bg-(--color-bg-secondary)/40 text-center space-y-2">
                        <p className="text-xs text-(--color-text-muted)">
                          No dashboards match <span className="text-(--color-text-primary) font-medium">"{welcomeSearch}"</span>.
                        </p>
                        <button
                          type="button"
                          onClick={() => setWelcomeSearch("")}
                          className="text-xs text-(--color-accent) hover:underline cursor-pointer"
                        >
                          Clear search
                        </button>
                      </div>
                    )}
                    {filteredWelcomeDashboards.map((meta) => {
                      const d = meta.file;
                      const { title, description: desc, widgetCount, engine, matchedWidgets } = meta;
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
                          className={`group flex flex-col justify-between p-3.5 rounded-xl border border-(--color-border) bg-(--color-bg-secondary) hover:border-(--color-accent)/60 hover:bg-(--color-bg-tertiary)/40 transition-colors cursor-pointer text-left space-y-2.5 ${
                            deletingIds.has(d.id) ? "livy-deleting" : ""
                          }`}
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-(--color-text-primary) truncate">
                                {title}
                              </span>
                              <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setVersionModalId(d.id);
                                  }}
                                  title="Version History"
                                  className="p-1 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-indigo-400 cursor-pointer"
                                >
                                  <History size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleExport(d);
                                  }}
                                  title="Export JSON"
                                  className="p-1 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-(--color-text-primary) cursor-pointer"
                                >
                                  <Download size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    requestDeleteDashboard(d);
                                  }}
                                  title="Delete Dashboard"
                                  className="p-1 rounded hover:bg-(--color-error)/15 text-(--color-text-muted) hover:text-(--color-error) cursor-pointer"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </div>
                            {desc && (
                              <p className="text-[11px] text-(--color-text-muted) line-clamp-2">
                                {desc}
                              </p>
                            )}
                            {matchedWidgets.length > 0 && (
                              <p className="text-[10px] text-indigo-300/90 truncate pt-0.5">
                                Widget: {matchedWidgets.slice(0, 2).join(", ")}
                                {matchedWidgets.length > 2 ? ` +${matchedWidgets.length - 2}` : ""}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-(--color-text-muted) pt-1 border-t border-(--color-border)/50">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="shrink-0">{widgetCount} widgets</span>
                              {lastOpenedMap[d.id] && (
                                <span
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-(--color-bg-primary) border border-(--color-border)/70 text-[9px] text-(--color-text-muted) shrink-0"
                                  title={`Last opened: ${new Date(Number(lastOpenedMap[d.id])).toLocaleString()}`}
                                >
                                  <Clock size={9} />
                                  {formatLastOpened(lastOpenedMap[d.id])}
                                </span>
                              )}
                            </div>
                            <span className="px-1.5 py-0.5 rounded bg-(--color-bg-primary) border border-(--color-border) uppercase shrink-0">
                              {engine}
                            </span>
                          </div>
                        </div>
                      );
                    })}

                    {/* Import Dashboard JSON CTA Card */}
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsImportDragOver(true);
                      }}
                      onDragLeave={() => setIsImportDragOver(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsImportDragOver(false);
                        const file = e.dataTransfer?.files?.[0];
                        if (file) {
                          handleImportFile({ target: { files: [file], value: "" } });
                        }
                      }}
                      className={`flex flex-col items-center justify-center gap-2 p-4 min-h-[112px] rounded-xl border border-dashed transition-all cursor-pointer text-center ${
                        isImportDragOver
                          ? "border-(--color-accent) bg-(--color-accent)/10 text-(--color-accent)"
                          : "border-(--color-border) bg-(--color-bg-secondary)/40 hover:border-(--color-accent)/60 hover:bg-(--color-bg-tertiary)/40 text-(--color-text-muted) hover:text-(--color-text-primary)"
                      }`}
                    >
                      <div className="p-2 rounded-lg bg-(--color-bg-primary) border border-(--color-border)">
                        <Upload size={16} />
                      </div>
                      <span className="text-xs font-medium">Import Dashboard JSON</span>
                      <span className="text-[10px] opacity-75">Click or drop a .dashboard.json file</span>
                    </button>

                    {/* New Dashboard CTA Card */}
                    <button
                      type="button"
                      onClick={handleCreate}
                      className="flex flex-col items-center justify-center gap-2 p-4 min-h-[112px] rounded-xl border border-dashed border-(--color-border) bg-(--color-bg-secondary)/40 hover:border-indigo-400/60 hover:bg-indigo-500/5 text-(--color-text-muted) hover:text-(--color-text-primary) transition-all cursor-pointer text-center"
                    >
                      <div className="p-2 rounded-lg bg-(--color-bg-primary) border border-(--color-border)">
                        <Plus size={16} />
                      </div>
                      <span className="text-xs font-medium">New Dashboard</span>
                      <span className="text-[10px] opacity-75">Start from a blank canvas</span>
                    </button>

                    {/* Load Benchmark Demo CTA Card (only when demo isn't loaded) */}
                    {!hasBenchmarkDemo && (
                      <button
                        type="button"
                        disabled={loadingDemo}
                        onClick={handleLoadBenchmarkDemo}
                        className="flex flex-col items-center justify-center gap-2 p-4 min-h-[112px] rounded-xl border border-dashed border-(--color-accent)/40 bg-(--color-accent)/5 hover:border-(--color-accent) hover:bg-(--color-accent)/10 text-(--color-accent) transition-all cursor-pointer text-center disabled:opacity-45"
                      >
                        <div className="p-2 rounded-lg bg-(--color-bg-primary) border border-(--color-accent)/30">
                          <Sparkles size={16} />
                        </div>
                        <span className="text-xs font-medium">
                          {loadingDemo ? "Loading Demo…" : "Load Benchmark Demo"}
                        </span>
                        <span className="text-[10px] opacity-75">40 widgets, no DB required</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-10 px-6 rounded-xl border border-dashed border-(--color-border) bg-(--color-bg-secondary)/50 text-center space-y-4">
                  <p className="text-xs text-(--color-text-muted) max-w-md">
                    No dashboards yet. Create a blank dashboard, import a <code className="font-mono">.dashboard.json</code> file, or load the table-free Benchmark &amp; Widget Showcase.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) text-(--color-text-primary) text-xs font-medium cursor-pointer"
                    >
                      <Upload size={13} />
                      Import JSON
                    </button>
                    <button
                      type="button"
                      onClick={handleCreate}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-(--color-accent) text-white text-xs font-medium hover:bg-(--color-accent-hover) cursor-pointer"
                    >
                      <Plus size={13} />
                      New Dashboard
                    </button>
                    {!hasBenchmarkDemo && (
                      <button
                        type="button"
                        disabled={loadingDemo}
                        onClick={handleLoadBenchmarkDemo}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-(--color-accent)/40 bg-(--color-accent)/10 hover:bg-(--color-accent)/20 text-(--color-accent) text-xs font-medium cursor-pointer disabled:opacity-45"
                      >
                        <Sparkles size={13} />
                        {loadingDemo ? "Loading Demo…" : "Load Benchmark Demo"}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => setPendingDelete(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-(--color-border) bg-(--color-bg-secondary) shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-(--color-border)">
              <div className="flex items-center gap-2 text-sm font-semibold text-(--color-text-primary)">
                <AlertTriangle size={16} className="text-rose-400" />
                <span>Delete Dashboard?</span>
              </div>
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs text-(--color-text-secondary)">
              <p>
                Are you sure you want to delete{" "}
                <strong className="text-(--color-text-primary)">{pendingDelete.title}</strong>?
              </p>
              <div className="rounded-lg border border-(--color-border) bg-(--color-bg-primary) px-3 py-2 font-mono text-[11px] text-(--color-text-muted)">
                {pendingDelete.name} • {pendingDelete.widgetCount} widgets
              </div>
              <p className="text-[11px] text-(--color-text-muted)">
                This removes the dashboard and its local version history.
              </p>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPendingDelete(null)}
                  className="px-3 py-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) text-(--color-text-primary) cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmDeleteDashboard}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-medium cursor-pointer"
                >
                  Delete Dashboard
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Duplicate Import Conflict Modal */}
      {importConflict && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => setImportConflict(null)}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-(--color-border) bg-(--color-bg-secondary) shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-(--color-border)">
              <div className="flex items-center gap-2 text-sm font-semibold text-(--color-text-primary)">
                <Upload size={15} className="text-indigo-400" />
                <span>Dashboard Already Exists</span>
                {importConflict.matchedBy && (
                  <span className="px-1.5 py-0.5 rounded bg-(--color-bg-tertiary) text-[10px] font-mono text-(--color-text-muted)">
                    matched by {importConflict.matchedBy}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setImportConflict(null)}
                className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs text-(--color-text-secondary)">
              <p>
                A dashboard matching{" "}
                <strong className="text-(--color-text-primary)">{importConflict.title}</strong> is already loaded.
              </p>

              <div className="rounded-lg border border-(--color-border) bg-(--color-bg-primary) px-3 py-2 space-y-1.5 font-mono text-[11px] text-(--color-text-muted)">
                <div>
                  Existing: <span className="text-(--color-text-secondary)">{importConflict.existing.name}</span> • Incoming: <span className="text-(--color-text-secondary)">{importConflict.widgetCount} widgets</span>
                </div>
                {importConflict.isIdentical ? (
                  <div className="text-emerald-400 font-sans text-[11px]">
                    No changes detected — incoming file is identical to the existing dashboard.
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 text-[10px]">
                    {importConflict.diff?.added?.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400">
                        +{importConflict.diff.added.length} added
                      </span>
                    )}
                    {importConflict.diff?.modified?.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400">
                        ~{importConflict.diff.modified.length} modified
                      </span>
                    )}
                    {importConflict.diff?.removed?.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-400">
                        -{importConflict.diff.removed.length} removed
                      </span>
                    )}
                    {importConflict.diff?.added?.length === 0 &&
                      importConflict.diff?.modified?.length === 0 &&
                      importConflict.diff?.removed?.length === 0 && (
                        <span className="text-(--color-text-muted)">Metadata or layout changed</span>
                      )}
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11px] text-(--color-text-muted)">
                  Copy filename (used when importing as a separate copy)
                </label>
                <input
                  value={importCopyName}
                  onChange={(e) => setImportCopyName(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-xs font-mono text-(--color-text-primary) outline-none focus:border-(--color-accent)"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-(--color-border)/60">
                <button
                  type="button"
                  onClick={() => setImportConflict(null)}
                  className="px-3 py-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) text-(--color-text-primary) cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={resolveImportSaveAsVersion}
                  className="px-3 py-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 font-medium cursor-pointer"
                  title="Keep active canvas unchanged and store incoming JSON in Version History"
                >
                  Save as Version
                </button>
                {!importConflict.isIdentical && importConflict.diff?.added?.length > 0 && (
                  <button
                    type="button"
                    onClick={resolveImportMerge}
                    className="px-3 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 font-medium cursor-pointer"
                    title="Keep existing widgets and append only new widgets from the incoming file"
                  >
                    Merge New Widgets
                  </button>
                )}
                <button
                  type="button"
                  onClick={resolveImportAsCopy}
                  className="px-3 py-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) text-(--color-text-primary) cursor-pointer"
                >
                  Import as Copy
                </button>
                <button
                  type="button"
                  onClick={resolveImportReplace}
                  className="px-3 py-1.5 rounded-lg bg-(--color-accent) hover:bg-(--color-accent-hover) text-white font-medium cursor-pointer"
                  title="Overwrite existing dashboard and save a pre-import backup"
                >
                  Replace Existing
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Import Error / Notice Toast */}
      {(importError || importNotice) && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2.5 max-w-md px-3.5 py-2.5 rounded-xl border shadow-2xl text-xs ${
            importError
              ? "bg-rose-950/90 border-rose-500/40 text-rose-100"
              : "bg-(--color-bg-secondary) border-(--color-border) text-(--color-text-primary)"
          }`}
        >
          {importError ? (
            <AlertTriangle size={14} className="text-rose-400 shrink-0" />
          ) : (
            <History size={14} className="text-indigo-400 shrink-0" />
          )}
          <span className="flex-1">{importError || importNotice}</span>
          <button
            type="button"
            onClick={() => {
              setImportError(null);
              setImportNotice(null);
            }}
            className="p-0.5 rounded hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Dashboard Version History Modal */}
      {versionModalId && (
        <DashboardVersionModal
          dashboard={dashboards.find((d) => d.id === versionModalId) || null}
          onRestore={(id, content) => updateContent(id, content)}
          onClose={() => setVersionModalId(null)}
        />
      )}
    </div>
  );
}
