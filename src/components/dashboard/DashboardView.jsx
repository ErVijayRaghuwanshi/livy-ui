import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { Plus, RefreshCw, Code2, LayoutGrid, GitBranch, Settings, AlertCircle, X, Pencil, Check, PanelLeftOpen, Maximize2, Minimize2, Copy, AlignLeft, CheckCircle2, RotateCcw, History, ArrowUpToLine, Database, Sparkles, Save, Image as ImageIcon, Download, Loader2 } from "lucide-react";
import Editor from "@monaco-editor/react";
import { v4 as uuidv4 } from "uuid";
import { useSqlFiles } from "../../context/SqlFilesContext";
import { useLivy } from "../../context/LivyContext";
import {
  parseDashboardContent,
  serializeDashboardContent,
  createDefaultDashboard,
  normalizeWidgetLayout,
  resolveGridLayout,
  compactGridLayout,
  hasGridGaps,
  moveWidgetToGridPos,
  isNonSqlWidget,
  getDependentWidgets,
  extractExportedParams,
  resolveRowClickParams,
} from "../../utils/dashboardSchema";
import {
  saveDashboardVersion,
  hasUnversionedChanges,
  buildAutoVersionMessage,
} from "../../utils/dashboardVersioning";
import {
  runDashboardWidgetQuery,
  removeParameterFromSql,
  resolveWidgetRowLimit,
} from "../../utils/dashboardRunner";
import { getGlobalDashboardSettings, parseRefreshPresets } from "../../utils/dashboardSettings";
import { resolveHostForEngine } from "../../utils/tableCompute";
import { copyDashboardAsImage, downloadDashboardAsImage } from "../../utils/widgetImageExport";
import WidgetCard from "./WidgetCard";
import WidgetEditorModal from "./WidgetEditorModal";
import DataLineageView from "./DataLineageView";
import DashboardSettingsView from "./DashboardSettingsView";
import TimeRangePicker from "./TimeRangePicker";
import DashboardVersionModal from "./DashboardVersionModal";

export default function DashboardView({
  file,
  isDraft = false,
  onUpdateDraftContent,
  onSaveDraft,
  onDiscardDraft,
  dashboards = [],
  sidebarOpen = true,
  onOpenSidebar,
  isLeftBarHidden = false,
  onToggleLeftBar,
  onSelectDashboard,
  onCloseDashboard,
  onOpenInSqlEditor,
}) {
  const { updateContent } = useSqlFiles();
  const { hosts, activeHost, sessionId, sessionState, isServerReachable } = useLivy();

  const [subTab, setSubTab] = useState("bi"); // "bi" | "lineage" | "ops" | "settings"
  const [globalSettings, setGlobalSettings] = useState(() => getGlobalDashboardSettings());

  useEffect(() => {
    const onSettingsChanged = (e) => {
      setGlobalSettings(e?.detail || getGlobalDashboardSettings());
    };
    window.addEventListener("livy-dashboard-settings-changed", onSettingsChanged);
    return () => window.removeEventListener("livy-dashboard-settings-changed", onSettingsChanged);
  }, []);
  const [isEditMode, setIsEditMode] = useState(Boolean(isDraft));
  const editSnapshotRef = useRef(null);
  const [showJsonSource, setShowJsonSource] = useState(false);
  const [runtimeByWidget, setRuntimeByWidget] = useState({});
  const [editingWidget, setEditingWidget] = useState(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [showVersionHistory, setShowVersionHistory] = useState(false);
  const [versionTick, setVersionTick] = useState(0);
  const [deleteToast, setDeleteToast] = useState(null);
  const [maximizedWidget, setMaximizedWidget] = useState(null);
  const [dashboardContextMenu, setDashboardContextMenu] = useState(null); // { x, y }
  const [exportingDashboard, setExportingDashboard] = useState(false);
  const [exportToast, setExportToast] = useState(null); // { type, message }
  const dashboardMenuRef = useRef(null);
  const exportToastTimerRef = useRef(null);

  useEffect(() => {
    if (!maximizedWidget) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") setMaximizedWidget(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [maximizedWidget]);

  useEffect(() => {
    if (!dashboardContextMenu) return;
    const close = () => setDashboardContextMenu(null);
    const handleOutside = (e) => {
      if (dashboardMenuRef.current && !dashboardMenuRef.current.contains(e.target)) {
        setDashboardContextMenu(null);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") setDashboardContextMenu(null);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [dashboardContextMenu]);

  useEffect(() => {
    return () => {
      if (exportToastTimerRef.current) clearTimeout(exportToastTimerRef.current);
    };
  }, []);

  const showDashboardExportToast = useCallback((type, message) => {
    if (exportToastTimerRef.current) clearTimeout(exportToastTimerRef.current);
    setExportToast({ type, message });
    exportToastTimerRef.current = setTimeout(() => setExportToast(null), 3000);
  }, []);

  const [lineageFocusWidgetId, setLineageFocusWidgetId] = useState(null);
  const [lastRefreshedAt, setLastRefreshedAt] = useState(null);
  const [refreshProgress, setRefreshProgress] = useState(null);
  const [draggedWidgetId, setDraggedWidgetId] = useState(null);
  const [dragOverWidgetId, setDragOverWidgetId] = useState(null);
  const [dropPreview, setDropPreview] = useState(null);
  const [crossFilter, setCrossFilter] = useState(null);
  const dragOverRef = useRef(null);
  const dropPreviewRef = useRef(null);
  const gridRef = useRef(null);

  const { model, error: parseError } = useMemo(
    () => parseDashboardContent(file?.content),
    [file?.content]
  );

  const [refreshSec, setRefreshSec] = useState(
    () => Number(model.refreshIntervalSec ?? globalSettings.defaultRefreshIntervalSec ?? 0) || 0
  );
  const refreshPresets = useMemo(
    () => parseRefreshPresets(globalSettings.refreshIntervalPresets),
    [globalSettings.refreshIntervalPresets]
  );

  const [titleDraft, setTitleDraft] = useState(model.title);
  const [paramValues, setParamValues] = useState(model.parameters || {});
  const paramValuesRef = useRef(paramValues);
  paramValuesRef.current = paramValues;
  const [timeRange, setTimeRange] = useState(
    model.timeRange || { preset: "all", from: null, to: null }
  );
  const [addingParam, setAddingParam] = useState(false);
  const [newParamKey, setNewParamKey] = useState("");
  const [newParamVal, setNewParamVal] = useState("");
  const [paramsDirty, setParamsDirty] = useState(false);
  const [jsonCopied, setJsonCopied] = useState(false);

  useEffect(() => {
    setTitleDraft(model.title);
    setParamValues(model.parameters || {});
    setTimeRange(model.timeRange || { preset: "all", from: null, to: null });
    setRefreshSec(model.refreshIntervalSec || 0);
  }, [file?.id, model.title, model.parameters, model.timeRange, model.refreshIntervalSec]);

  const getDashboardTimeRangeLabel = useCallback(() => {
    if (!timeRange?.preset || timeRange.preset === "all") return "All time";
    if (timeRange.preset === "custom" && timeRange.from && timeRange.to) {
      return `${timeRange.from} – ${timeRange.to}`;
    }
    return String(timeRange.preset);
  }, [timeRange]);

  const handleCopyDashboardImage = useCallback(async () => {
    setDashboardContextMenu(null);
    const gridEl = gridRef.current;
    if (!gridEl || exportingDashboard) return;
    setExportingDashboard(true);
    try {
      const res = await copyDashboardAsImage(gridEl, {
        title: titleDraft || model.title || "Dashboard",
        timeRangeLabel: getDashboardTimeRangeLabel(),
      });
      if (res.ok) {
        if (res.mode === "clipboard") {
          showDashboardExportToast("success", res.warning || "Copied dashboard as image");
        } else {
          showDashboardExportToast("info", res.warning || `Saved ${res.filename}`);
        }
      } else {
        showDashboardExportToast("error", res.reason || "Failed to copy dashboard");
      }
    } finally {
      setExportingDashboard(false);
    }
  }, [exportingDashboard, titleDraft, model.title, getDashboardTimeRangeLabel, showDashboardExportToast]);

  const handleDownloadDashboardImage = useCallback(async () => {
    setDashboardContextMenu(null);
    const gridEl = gridRef.current;
    if (!gridEl || exportingDashboard) return;
    setExportingDashboard(true);
    try {
      const res = await downloadDashboardAsImage(gridEl, {
        title: titleDraft || model.title || "Dashboard",
        timeRangeLabel: getDashboardTimeRangeLabel(),
      });
      showDashboardExportToast("success", res.warning || `Saved ${res.filename}`);
    } catch (err) {
      showDashboardExportToast("error", err?.message || "Failed to download dashboard PNG");
    } finally {
      setExportingDashboard(false);
    }
  }, [exportingDashboard, titleDraft, model.title, getDashboardTimeRangeLabel, showDashboardExportToast]);

  const handleDashboardContextMenu = useCallback(
    (e) => {
      if (subTab !== "bi" || showJsonSource || !gridRef.current) return;
      if (e.shiftKey) return;
      const target = e.target;
      if (target?.closest?.('[data-widget-id], input, textarea, select, button, a, [contenteditable="true"], .monaco-editor')) {
        return;
      }
      const selection = typeof window !== "undefined" ? window.getSelection?.()?.toString().trim() : "";
      if (selection) return;

      e.preventDefault();
      e.stopPropagation();
      const menuW = 212;
      const menuH = 92;
      const x = Math.min(Math.max(8, e.clientX), Math.max(8, window.innerWidth - menuW - 8));
      const y = Math.min(Math.max(8, e.clientY), Math.max(8, window.innerHeight - menuH - 8));
      setDashboardContextMenu({ x, y });
    },
    [subTab, showJsonSource]
  );

  const commitModel = useCallback(
    (nextModel) => {
      const serialized = serializeDashboardContent(nextModel);
      if (isDraft) {
        onUpdateDraftContent?.(serialized);
        return;
      }
      if (!file?.id) return;
      updateContent(file.id, serialized);
    },
    [isDraft, onUpdateDraftContent, file?.id, updateContent]
  );

  const handleAddDataSourceWidget = () => {
    const newWidget = {
      id: uuidv4(),
      title: "Data Source",
      type: "data_source",
      sql: "",
      dataSourceConfig: { defaultMode: "upload" },
      compute: {
        engine: model?.compute?.engine === "auto" ? "duckdb" : model?.compute?.engine || "duckdb",
        hostId: null,
        database: "",
      },
      mapping: {},
      layout: { colSpan: 4, rowSpan: 1 },
    };
    commitModel({ ...model, widgets: [...(model.widgets || []), newWidget] });
  };

  const handleLoadSampleWidgets = () => {
    const sample = createDefaultDashboard(model.title || "Analytics Dashboard");
    commitModel({
      ...model,
      parameters: sample.parameters,
      widgets: sample.widgets,
    });
  };

  const commitTitle = () => {
    const clean = titleDraft.trim() || "Untitled Dashboard";
    if (clean !== model.title) {
      commitModel({ ...model, title: clean });
    }
  };

  const autoRanKeyRef = useRef(null);
  const visibleIdsRef = useRef(new Set());
  const queryVersionRef = useRef(0);
  const fetchedVersionRef = useRef({});
  const isDrainingRef = useRef(false);
  const activeTimeRangeRef = useRef(null);
  const activeComputeRef = useRef(model?.compute || null);
  activeComputeRef.current = model?.compute || null;
  const widgetsRef = useRef(model.widgets || []);
  widgetsRef.current = model.widgets || [];
  const prevWidgetSigMapRef = useRef({});
  const pageTrackerRef = useRef({});
  const runtimeRef = useRef(runtimeByWidget);
  runtimeRef.current = runtimeByWidget;

  const runWidget = useCallback(
    async (widget, overrideTimeRange = null, overrideCompute = null) => {
      if (!widget || isNonSqlWidget(widget)) return;
      const pageMatch = String(widget.sql || "").match(/page=\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/i);
      const initPage = pageMatch ? Math.max(1, Number(paramValuesRef.current?.[pageMatch[1]]) || 1) : 1;
      pageTrackerRef.current[widget.id] = { page: initPage, exhausted: false, loadingMore: false };

      setRuntimeByWidget((prev) => ({
        ...prev,
        [widget.id]: { ...(prev[widget.id] || {}), loading: true, loadingMore: false, error: null },
      }));
      try {
        const result = await runDashboardWidgetQuery({
          widget,
          parameters: paramValuesRef.current,
          timeRange: overrideTimeRange || timeRange,
          dashboardCompute: overrideCompute || activeComputeRef.current || model?.compute || null,
          hosts,
          activeHost,
          sessionId,
          sessionState,
        });
        setRuntimeByWidget((prev) => ({
          ...prev,
          [widget.id]: { loading: false, loadingMore: false, error: null, result },
        }));
        const exported = extractExportedParams(widget, result, paramValuesRef.current);
        if (exported) {
          const nextExported = { ...paramValuesRef.current, ...exported };
          paramValuesRef.current = nextExported;
          setParamValues(nextExported);
        }
        setLastRefreshedAt(new Date().toLocaleTimeString());
      } catch (err) {
        setRuntimeByWidget((prev) => ({
          ...prev,
          [widget.id]: {
            ...(prev[widget.id] || {}),
            loading: false,
            loadingMore: false,
            error: err?.message || "Query execution failed",
          },
        }));
      }
    },
    [paramValues, timeRange, model?.compute, hosts, activeHost, sessionId, sessionState]
  );

  const loadMoreWidgetRows = useCallback(
    async (widget) => {
      if (!widget || isNonSqlWidget(widget)) return;
      const pageParam =
        widget?.pagination?.param ||
        String(widget.sql || "").match(/page=\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/i)?.[1];
      if (!pageParam) return;

      const currentRuntime = runtimeRef.current?.[widget.id];
      const prevResult = currentRuntime?.result || widget.cachedResult;
      const prevRows = Array.isArray(prevResult?.rows) ? prevResult.rows : [];
      const rowLimit = resolveWidgetRowLimit(paramValuesRef.current);
      if (prevRows.length >= rowLimit) return;

      const tracker = pageTrackerRef.current[widget.id] || {
        page: Math.max(1, Number(paramValuesRef.current?.[pageParam]) || 1),
        exhausted: false,
        loadingMore: false,
      };
      if (tracker.loadingMore || tracker.exhausted) return;

      const nextPage = tracker.page + 1;
      pageTrackerRef.current[widget.id] = { ...tracker, loadingMore: true };
      setRuntimeByWidget((prev) => ({
        ...prev,
        [widget.id]: { ...(prev[widget.id] || {}), loadingMore: true },
      }));

      try {
        const nextRes = await runDashboardWidgetQuery({
          widget,
          parameters: { ...paramValuesRef.current, [pageParam]: String(nextPage) },
          timeRange,
          dashboardCompute: activeComputeRef.current || model?.compute || null,
          hosts,
          activeHost,
          sessionId,
          sessionState,
        });
        const newRows = Array.isArray(nextRes?.rows) ? nextRes.rows : [];
        const combined = [...prevRows, ...newRows].slice(0, rowLimit);
        const exhausted = newRows.length === 0 || combined.length >= rowLimit;
        pageTrackerRef.current[widget.id] = {
          page: nextPage,
          exhausted,
          loadingMore: false,
        };
        setRuntimeByWidget((prev) => ({
          ...prev,
          [widget.id]: {
            loading: false,
            loadingMore: false,
            error: null,
            result: {
              ...(prevResult || nextRes),
              fields: prevResult?.fields?.length ? prevResult.fields : nextRes?.fields || [],
              rows: combined,
              rowCount: combined.length,
              hasMore: !exhausted,
              executionTimeMs: nextRes?.executionTimeMs ?? prevResult?.executionTimeMs,
              updatedAt: nextRes?.updatedAt || new Date().toISOString(),
            },
          },
        }));
      } catch {
        pageTrackerRef.current[widget.id] = { ...tracker, loadingMore: false };
        setRuntimeByWidget((prev) => ({
          ...prev,
          [widget.id]: { ...(prev[widget.id] || {}), loadingMore: false },
        }));
      }
    },
    [timeRange, model?.compute, hosts, activeHost, sessionId, sessionState]
  );

  const runWidgetRef = useRef(runWidget);
  runWidgetRef.current = runWidget;

  const drainVisibleQueue = useCallback(async () => {
    if (isDrainingRef.current) return;
    isDrainingRef.current = true;
    try {
      while (true) {
        const targetVersion = queryVersionRef.current;
        if (targetVersion <= 0) break;

        const visibleSqlWidgets = (widgetsRef.current || []).filter(
          (w) =>
            !isNonSqlWidget(w) &&
            (visibleIdsRef.current.has(w.id) || (w.exportParams && typeof w.exportParams === "object"))
        );
        const nextWidget = visibleSqlWidgets.find(
          (w) => (fetchedVersionRef.current[w.id] || 0) < targetVersion
        );
        if (!nextWidget) break;

        const doneCount = visibleSqlWidgets.filter(
          (w) => (fetchedVersionRef.current[w.id] || 0) >= targetVersion
        ).length;
        setRefreshProgress({ done: doneCount, total: visibleSqlWidgets.length });

        fetchedVersionRef.current[nextWidget.id] = targetVersion;
        await runWidgetRef.current(nextWidget, activeTimeRangeRef.current, activeComputeRef.current);
      }
    } finally {
      isDrainingRef.current = false;
      setRefreshProgress(null);
    }
  }, []);

  const runAllWidgets = useCallback(
    async (overrideTimeRange = null, overrideCompute = null) => {
      setParamsDirty(false);
      queryVersionRef.current += 1;
      activeTimeRangeRef.current = overrideTimeRange || null;
      if (overrideCompute !== null) {
        activeComputeRef.current = overrideCompute;
      }
      await drainVisibleQueue();
    },
    [drainVisibleQueue]
  );

  const handleWidgetVisibilityChange = useCallback(
    (widgetId, isVisible) => {
      if (isVisible) {
        visibleIdsRef.current.add(widgetId);
        if (
          queryVersionRef.current > 0 &&
          (fetchedVersionRef.current[widgetId] || 0) < queryVersionRef.current
        ) {
          drainVisibleQueue();
        }
      } else {
        visibleIdsRef.current.delete(widgetId);
      }
    },
    [drainVisibleQueue]
  );

  useEffect(() => {
    queryVersionRef.current = 0;
    fetchedVersionRef.current = {};
    prevWidgetSigMapRef.current = {};
    autoRanKeyRef.current = null;
  }, [file?.id]);

  useEffect(() => {
    if (!file?.id) return;
    const dashEngine = model?.compute?.engine;
    const effectiveEngine =
      dashEngine && dashEngine !== "auto"
        ? dashEngine
        : activeHost?.type || activeHost?.engine || "spark";
    const hasDuckdbWidgets = (model.widgets || []).some(
      (w) => !isNonSqlWidget(w) && w.compute?.engine === "duckdb"
    );
    const isReady =
      effectiveEngine === "duckdb" || hasDuckdbWidgets
        ? true
        : effectiveEngine === "doris"
        ? isServerReachable !== false
        : sessionState === "idle" && sessionId !== null;
    if (!isReady) return;

    const runKey = `${file.id}:${effectiveEngine}:${activeHost?.id || "default"}`;
    if (autoRanKeyRef.current === runKey) return;
    autoRanKeyRef.current = runKey;

    if (globalSettings.autoRunOnOpen !== false) {
      const nextSigMap = {};
      (model.widgets || []).forEach((w) => {
        nextSigMap[w.id] = `${w.sql || ""}::${w.type || ""}::${w.compute?.engine || ""}`;
      });
      prevWidgetSigMapRef.current = nextSigMap;
      runAllWidgets();
      // Fallback: if IntersectionObserver hasn't marked any widgets visible yet, seed visible SQL widgets
      setTimeout(() => {
        if (visibleIdsRef.current.size === 0 && (widgetsRef.current || []).length > 0) {
          widgetsRef.current.forEach((w) => {
            if (!isNonSqlWidget(w)) visibleIdsRef.current.add(w.id);
          });
          drainVisibleQueue();
        }
      }, 60);
    }
  }, [file?.id, model?.compute?.engine, activeHost?.id, activeHost?.type, activeHost?.engine, isServerReachable, sessionState, sessionId, runAllWidgets, drainVisibleQueue, globalSettings.autoRunOnOpen]);

  // Auto-run newly added or SQL-modified widgets (e.g. from AI Chat refinements)
  useEffect(() => {
    if (!file?.id || queryVersionRef.current <= 0 || globalSettings.autoRunOnOpen === false) return;
    const prevMap = prevWidgetSigMapRef.current || {};
    const nextMap = {};
    let hasChanged = false;
    (model.widgets || []).forEach((w) => {
      const sig = `${w.sql || ""}::${w.type || ""}::${w.compute?.engine || ""}`;
      nextMap[w.id] = sig;
      if (!isNonSqlWidget(w) && prevMap[w.id] !== sig) {
        delete fetchedVersionRef.current[w.id];
        visibleIdsRef.current.add(w.id);
        hasChanged = true;
      }
    });
    prevWidgetSigMapRef.current = nextMap;
    if (hasChanged) {
      drainVisibleQueue();
    }
  }, [file?.id, model.widgets, drainVisibleQueue, globalSettings.autoRunOnOpen]);

  useEffect(() => {
    if (!refreshSec || refreshSec <= 0) return;
    const timer = setInterval(() => {
      runAllWidgets();
    }, refreshSec * 1000);
    return () => clearInterval(timer);
  }, [refreshSec, runAllWidgets]);

  const handleSaveWidget = (nextWidget, versionMeta = null) => {
    const prevContent = file?.content || "{}";
    const existingIdx = (model.widgets || []).findIndex((w) => w.id === nextWidget.id);
    const nextWidgets =
      existingIdx >= 0
        ? model.widgets.map((w, idx) => (idx === existingIdx ? nextWidget : w))
        : [...(model.widgets || []), nextWidget];
    const nextModel = { ...model, widgets: nextWidgets };
    const nextContent = serializeDashboardContent(nextModel);
    commitModel(nextModel);
    if (file?.id && versionMeta?.saveVersion) {
      saveDashboardVersion(file.id, prevContent, {
        message: `Pre-edit backup (${nextWidget.title || "widget"})`,
        source: "pre-edit",
      });
      saveDashboardVersion(file.id, nextContent, {
        message:
          versionMeta.versionMessage ||
          buildAutoVersionMessage(prevContent, nextContent, `Edited "${nextWidget.title || "widget"}"`),
        source: "widget-edit",
      });
      setVersionTick((t) => t + 1);
    }
    setIsEditorOpen(false);
    setEditingWidget(null);
  };

  const handleDeleteWidget = (widgetId) => {
    const prevContent = file?.content || "{}";
    const target = (model.widgets || []).find((w) => w.id === widgetId);
    const remaining = (model.widgets || []).filter((w) => w.id !== widgetId);
    if (file?.id) {
      saveDashboardVersion(file.id, prevContent, {
        message: `Pre-delete backup (before removing "${target?.title || "widget"}")`,
        source: "pre-delete",
      });
      setVersionTick((t) => t + 1);
    }
    commitModel({
      ...model,
      widgets: remaining,
    });
    const gapInfo = layoutMode === "grid" ? hasGridGaps(remaining) : { hasGaps: false, gapRows: 0 };
    setDeleteToast({
      widgetTitle: target?.title || "Widget",
      prevContent,
      hasGaps: gapInfo.hasGaps,
      gapRows: gapInfo.gapRows,
    });
  };

  const handleUndoDelete = () => {
    if (!deleteToast?.prevContent || !file?.id) return;
    updateContent(file.id, deleteToast.prevContent);
    setDeleteToast(null);
  };

  const handleCompactGrid = () => {
    const compacted = compactGridLayout(model.widgets || []);
    commitModel({ ...model, widgets: compacted });
    setDeleteToast(null);
  };

  const handleMoveWidget = (widgetId, delta) => {
    const list = [...(model.widgets || [])];
    const idx = list.findIndex((w) => w.id === widgetId);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= list.length) return;
    const [item] = list.splice(idx, 1);
    list.splice(target, 0, item);
    commitModel({ ...model, widgets: list });
  };

  const handleReorderWidgets = (sourceId, targetId) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const list = [...(model.widgets || [])];
    const fromIdx = list.findIndex((w) => w.id === sourceId);
    const toIdx = list.findIndex((w) => w.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [item] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, item);
    commitModel({ ...model, widgets: list });
  };

  const layoutMode = model.layoutMode === "auto" ? "auto" : "grid";

  const resolvedWidgets = useMemo(
    () => (layoutMode === "grid" ? resolveGridLayout(model.widgets || []) : model.widgets || []),
    [layoutMode, model.widgets]
  );

  const gridGapInfo = useMemo(
    () => (layoutMode === "grid" ? hasGridGaps(resolvedWidgets) : { hasGaps: false, gapRows: 0 }),
    [layoutMode, resolvedWidgets]
  );

  const isUnversioned = useMemo(
    () => hasUnversionedChanges(file?.id, file?.content || ""),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [file?.id, file?.content, versionTick]
  );

  const finishEditSession = () => {
    if (
      file?.id &&
      editSnapshotRef.current !== null &&
      editSnapshotRef.current !== (file?.content ?? "")
    ) {
      saveDashboardVersion(file.id, file.content || "{}", {
        message: buildAutoVersionMessage(
          editSnapshotRef.current,
          file.content || "{}",
          "Edit session checkpoint"
        ),
        source: "auto-edit",
      });
      setVersionTick((t) => t + 1);
    }
    editSnapshotRef.current = null;
    setIsEditMode(false);
    setShowJsonSource(false);
    if (paramsDirty) runAllWidgets();
  };

  const engineHosts = useMemo(() => {
    const targetEngine = model?.compute?.engine || "auto";
    if (targetEngine === "auto") return [];
    const matched = (hosts || []).filter((h) => {
      const hEngine = String(h?.type || h?.engine || "spark").toLowerCase();
      return hEngine === targetEngine;
    });
    if (targetEngine === "duckdb" && matched.length <= 1) return [];
    return matched;
  }, [hosts, model?.compute?.engine]);

  // Broadcast active dashboard compute so StatusBar reflects the actual consumed engine/instance
  useEffect(() => {
    const rawEngine = model?.compute?.engine || "auto";
    const resolvedHost =
      rawEngine !== "auto"
        ? resolveHostForEngine(rawEngine, hosts, model?.compute?.hostId) || null
        : activeHost || null;
    try {
      window.dispatchEvent(
        new CustomEvent("livy-dashboard-compute-changed", {
          detail: {
            dashboardId: file?.id || null,
            engine: rawEngine,
            host: resolvedHost,
            database: model?.compute?.database || "",
            overrideWidgets: Boolean(model?.compute?.overrideWidgets),
          },
        })
      );
    } catch {}
  }, [file?.id, model?.compute, hosts, activeHost]);

  useEffect(() => {
    return () => {
      try {
        window.dispatchEvent(
          new CustomEvent("livy-dashboard-compute-changed", { detail: null })
        );
      } catch {}
    };
  }, []);

  const handleStartPanelDrag = useCallback(
    (e, sourceId) => {
      if (!isEditMode || !sourceId) return;
      e.preventDefault();
      setDraggedWidgetId(sourceId);
      dragOverRef.current = null;
      dropPreviewRef.current = null;

      const gridEl = gridRef.current;
      const isDesktopGrid = layoutMode === "grid" && gridEl && window.innerWidth >= 1024;
      const sourceWidget = resolvedWidgets.find((w) => w.id === sourceId);
      const sourceNorm = sourceWidget ? normalizeWidgetLayout(sourceWidget) : null;
      const cardEl = e.currentTarget?.closest?.("[data-widget-id]");
      const grabOffsetX = cardEl ? e.clientX - cardEl.getBoundingClientRect().left : 40;

      const onPointerMove = (moveEvt) => {
        if (isDesktopGrid && gridEl && sourceNorm) {
          const rect = gridEl.getBoundingClientRect();
          const gap = 12;
          const colStep = (rect.width + gap) / 12;
          const rowStep = 44 + gap;
          const relX = moveEvt.clientX - rect.left - grabOffsetX;
          const relY = moveEvt.clientY - rect.top - 16;
          const targetX = Math.min(
            12 - sourceNorm.w,
            Math.max(0, Math.round(relX / colStep))
          );
          const targetY = Math.max(0, Math.round(relY / rowStep));
          const nextPreview = {
            x: targetX,
            y: targetY,
            w: sourceNorm.w,
            h: sourceNorm.h,
          };
          dropPreviewRef.current = nextPreview;
          setDropPreview(nextPreview);
          return;
        }

        const els = document.elementsFromPoint(moveEvt.clientX, moveEvt.clientY);
        const targetCard = els.find((el) => el.getAttribute?.("data-widget-id"));
        const targetId = targetCard?.getAttribute("data-widget-id") || null;
        if (targetId && targetId !== sourceId) {
          dragOverRef.current = targetId;
          setDragOverWidgetId(targetId);
        } else {
          dragOverRef.current = null;
          setDragOverWidgetId(null);
        }
      };

      const onPointerUp = () => {
        if (isDesktopGrid && dropPreviewRef.current) {
          const { x, y } = dropPreviewRef.current;
          const nextWidgets = moveWidgetToGridPos(resolvedWidgets, sourceId, x, y);
          commitModel({ ...model, widgets: nextWidgets });
        } else {
          const targetId = dragOverRef.current;
          if (targetId && targetId !== sourceId) {
            handleReorderWidgets(sourceId, targetId);
          }
        }
        setDraggedWidgetId(null);
        setDragOverWidgetId(null);
        setDropPreview(null);
        dragOverRef.current = null;
        dropPreviewRef.current = null;
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
      };

      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);
    },
    [isEditMode, layoutMode, resolvedWidgets, model, commitModel, handleReorderWidgets]
  );

  const handleResizeWidget = (widgetId, nextLayout) => {
    const base = layoutMode === "grid" ? resolvedWidgets : model.widgets || [];
    const nextWidgets = base.map((w) =>
      w.id === widgetId
        ? { ...w, layout: { ...(w.layout || {}), ...nextLayout } }
        : w
    );
    commitModel({
      ...model,
      widgets: layoutMode === "grid" ? resolveGridLayout(nextWidgets, widgetId) : nextWidgets,
    });
  };

  const handleDuplicateWidget = (widget) => {
    const copy = {
      ...widget,
      id: uuidv4(),
      title: `${widget.title || "Widget"} (Copy)`,
    };
    const list = [...(model.widgets || [])];
    const idx = list.findIndex((w) => w.id === widget.id);
    list.splice(idx >= 0 ? idx + 1 : list.length, 0, copy);
    commitModel({ ...model, widgets: list });
  };

  const handleSelectFilter = useCallback(
    (field, value, sourceWidgetId) => {
      if (!field) return;
      const isSame =
        crossFilter &&
        crossFilter.field === field &&
        String(crossFilter.value) === String(value);
      const nextFilter = isSame ? null : { field, value, sourceWidgetId };
      setCrossFilter(nextFilter);

      // Re-run any widgets whose SQL binds {{field}}
      if (nextFilter) {
        const nextParams = { ...paramValues, [field]: String(value) };
        const pattern = new RegExp(`(\\{\\{\\s*${field}\\s*\\}\\}|\\$\\{${field}\\}|\\$${field}\\b)`);
        (model.widgets || []).forEach((w) => {
          if (!isNonSqlWidget(w) && pattern.test(w.sql || "")) {
            runDashboardWidgetQuery({
              widget: w,
              parameters: nextParams,
              hosts,
              activeHost,
              sessionId,
              sessionState,
            })
              .then((result) =>
                setRuntimeByWidget((prev) => ({
                  ...prev,
                  [w.id]: { loading: false, error: null, result },
                }))
              )
              .catch(() => {});
          }
        });
      }
    },
    [crossFilter, paramValues, model.widgets, hosts, activeHost, sessionId, sessionState]
  );

  const handleParamChange = (key, val) => {
    const nextParams = { ...paramValues, [key]: val };
    paramValuesRef.current = nextParams;
    setParamValues(nextParams);
    setParamsDirty(true);
    commitModel({ ...model, parameters: nextParams });
  };

  const runWidgetsForParams = useCallback(
    async (changedKeys = []) => {
      const deps = getDependentWidgets(widgetsRef.current || [], changedKeys);
      if (deps.length === 0) return;
      await Promise.all(
        deps.map((w) => runWidgetRef.current(w, activeTimeRangeRef.current, activeComputeRef.current))
      );
    },
    []
  );

  const handleBatchParamChange = useCallback(
    async (partialParams = {}, shouldRunAll = false) => {
      const prevParams = paramValuesRef.current || {};
      const changedKeys = Object.keys(partialParams || {}).filter(
        (k) => String(prevParams[k] ?? "") !== String(partialParams[k] ?? "")
      );
      const nextParams = { ...prevParams, ...partialParams };
      paramValuesRef.current = nextParams;
      setParamValues(nextParams);
      setParamsDirty(!shouldRunAll);
      commitModel({ ...model, parameters: nextParams });
      if (shouldRunAll) {
        if (changedKeys.length > 0) {
          await runWidgetsForParams(changedKeys);
        } else {
          await runAllWidgets();
        }
      }
    },
    [model, commitModel, runAllWidgets, runWidgetsForParams]
  );

  const handlePaginateWidget = useCallback(
    async (widget, direction) => {
      const cfg = widget?.pagination;
      if (!cfg || typeof cfg !== "object") return;
      const type = cfg.type || "cursor";
      const mode = cfg.mode || "replace";

      if (mode === "append" && direction === "next") {
        await loadMoreWidgetRows(widget);
        return;
      }

      const paramName = cfg.param;
      if (!paramName) return;
      const cur = paramValuesRef.current || {};

      let nextVal = null;
      if (type === "cursor") {
        if (direction === "first") nextVal = "";
        else if (direction === "next") nextVal = String(cur[cfg.nextParam || "next_page_token"] ?? "");
        else if (direction === "prev") nextVal = String(cur[cfg.prevParam || "prev_page_token"] ?? "");
        if (direction !== "first" && !nextVal) return;
      } else if (type === "page") {
        const start = Number(cfg.start ?? 1);
        const currentPage = Math.max(start, Number(cur[paramName]) || start);
        if (direction === "first") nextVal = String(start);
        else if (direction === "next") nextVal = String(currentPage + 1);
        else if (direction === "prev") nextVal = String(Math.max(start, currentPage - 1));
      } else if (type === "offset") {
        const step = Number(cfg.limitParam ? cur[cfg.limitParam] : cfg.step) || Number(cfg.step) || 25;
        const currentOffset = Math.max(0, Number(cur[paramName]) || 0);
        if (direction === "first") nextVal = "0";
        else if (direction === "next") nextVal = String(currentOffset + step);
        else if (direction === "prev") nextVal = String(Math.max(0, currentOffset - step));
      }

      if (nextVal === null) return;
      await handleBatchParamChange({ [paramName]: nextVal }, true);
    },
    [handleBatchParamChange, loadMoreWidgetRows]
  );

  const handleWidgetRowClick = useCallback(
    async (widget, row) => {
      const cfg = widget?.onRowClick;
      if (!cfg) return;
      const updates = resolveRowClickParams(cfg, row);
      if (!updates) return;
      await handleBatchParamChange(updates, cfg.autoRun !== false);
    },
    [handleBatchParamChange]
  );

  const handleExecuteWidgetSql = useCallback(
    async (widgetObj, formValues = {}) => {
      return runDashboardWidgetQuery({
        widget: widgetObj,
        parameters: { ...paramValuesRef.current, ...formValues },
        timeRange,
        dashboardCompute: activeComputeRef.current || model?.compute || null,
        hosts,
        activeHost,
        sessionId,
        sessionState,
      });
    },
    [timeRange, model?.compute, hosts, activeHost, sessionId, sessionState]
  );

  const handleAddParam = (e) => {
    e.preventDefault();
    const cleanKey = newParamKey.trim().replace(/[^a-zA-Z0-9_]/g, "");
    if (!cleanKey) return;
    const nextParams = { ...paramValues, [cleanKey]: newParamVal };
    setParamValues(nextParams);
    commitModel({ ...model, parameters: nextParams });
    setNewParamKey("");
    setNewParamVal("");
    setAddingParam(false);
  };

  const handleRemoveParam = (key) => {
    const nextParams = { ...paramValues };
    delete nextParams[key];
    setParamValues(nextParams);
    setParamsDirty(true);
    if (crossFilter && crossFilter.field === key) {
      setCrossFilter(null);
    }
    const nextWidgets = (model.widgets || []).map((w) =>
      isNonSqlWidget(w) || !w.sql
        ? w
        : { ...w, sql: removeParameterFromSql(w.sql, key) }
    );
    commitModel({ ...model, parameters: nextParams, widgets: nextWidgets });
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-(--color-bg-primary) overflow-hidden">
      {/* Frozen Grafana-style Top Toolbar */}
      <div
        onContextMenu={handleDashboardContextMenu}
        className="shrink-0 relative z-30 flex flex-wrap items-center justify-between gap-2 px-3 sm:px-5 pt-3 pb-2.5 border-b border-(--color-border) bg-(--color-bg-primary)"
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {isEditMode ? (
            <input
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.currentTarget.blur();
                }
              }}
              title="Click to rename dashboard"
              className="min-w-[180px] flex-1 max-w-xl text-[15px] font-semibold text-(--color-text-primary) bg-transparent border border-transparent hover:border-(--color-border) focus:border-(--color-accent) rounded px-1.5 -ml-1.5 py-0.5 outline-none truncate"
            />
          ) : (
            <h1
              title={model.description ? `${model.title} — ${model.description}` : model.title}
              className="min-w-0 text-[15px] font-semibold text-(--color-text-primary) truncate"
            >
              {titleDraft}
            </h1>
          )}
          {isDraft && (
            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-semibold shrink-0">
              Draft
            </span>
          )}
          {refreshProgress ? (
            <span
              className="hidden sm:inline-flex items-center gap-1 text-[11px] font-mono text-(--color-accent) shrink-0"
              title={`Refreshing panel ${refreshProgress.done + 1} of ${refreshProgress.total}`}
            >
              {refreshProgress.done + 1}/{refreshProgress.total}
            </span>
          ) : lastRefreshedAt ? (
            <span
              className="hidden sm:inline-flex items-center gap-1 text-[11px] text-(--color-text-muted) shrink-0"
              title={`Last refreshed at ${lastRefreshedAt}`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-(--color-success)" />
              {lastRefreshedAt}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {/* Compute Selector + Grafana-style Time Range Picker + Compact Split Refresh */}
          {subTab === "bi" && !showJsonSource && (
            <>
              <select
                value={model?.compute?.engine || "auto"}
                onChange={(e) => {
                  const nextEngine = e.target.value;
                  const nextCompute = {
                    ...(model?.compute || {}),
                    engine: nextEngine,
                    overrideWidgets: nextEngine !== "auto",
                    hostId: null,
                  };
                  activeComputeRef.current = nextCompute;
                  commitModel({ ...model, compute: nextCompute });
                  runAllWidgets(null, nextCompute);
                }}
                className="px-1.5 py-1 rounded-lg bg-(--color-bg-secondary) border border-(--color-border) text-(--color-text-primary) text-[11px] outline-none cursor-pointer hover:border-(--color-accent)/60"
                title="Dashboard Compute Engine (overrides widget defaults when not Auto)"
              >
                <option value="auto">Auto</option>
                <option value="spark">⚡ Spark</option>
                <option value="doris">🐬 Doris</option>
                <option value="duckdb">🦆 DuckDB</option>
              </select>
              {engineHosts.length > 0 && (
                <select
                  value={model?.compute?.hostId || ""}
                  onChange={(e) => {
                    const nextHostId = e.target.value || null;
                    const currentEngine = model?.compute?.engine || "auto";
                    const nextCompute = {
                      ...(model?.compute || {}),
                      overrideWidgets: currentEngine !== "auto",
                      hostId: nextHostId,
                    };
                    activeComputeRef.current = nextCompute;
                    commitModel({ ...model, compute: nextCompute });
                    runAllWidgets(null, nextCompute);
                  }}
                  className="px-1.5 py-1 rounded-lg bg-(--color-bg-secondary) border border-(--color-border) text-(--color-text-primary) text-[11px] outline-none cursor-pointer hover:border-(--color-accent)/60 max-w-[160px] truncate"
                  title="Select target instance/connection for this dashboard"
                >
                  <option value="">Default Instance</option>
                  {engineHosts.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name || h.url || h.id}
                    </option>
                  ))}
                </select>
              )}
              <TimeRangePicker
                value={timeRange}
                onChange={(nextRange) => {
                  setTimeRange(nextRange);
                  commitModel({ ...model, timeRange: nextRange });
                  runAllWidgets(nextRange);
                }}
              />
              <div className="inline-flex items-center rounded-lg border border-(--color-border) bg-(--color-bg-secondary) overflow-hidden text-[11px]">
                <button
                  type="button"
                  onClick={() => runAllWidgets()}
                  disabled={Boolean(refreshProgress)}
                  className="flex items-center justify-center p-1.5 text-(--color-text-primary) hover:bg-(--color-bg-tertiary) cursor-pointer disabled:opacity-60 border-r border-(--color-border)"
                  title={
                    refreshProgress
                      ? `Refreshing ${refreshProgress.done + 1}/${refreshProgress.total}`
                      : "Refresh all panels"
                  }
                >
                  <RefreshCw size={13} className={refreshProgress ? "animate-spin" : ""} />
                </button>
                <select
                  value={refreshSec}
                  onChange={(e) => {
                    const sec = Number(e.target.value) || 0;
                    setRefreshSec(sec);
                    commitModel({ ...model, refreshIntervalSec: sec });
                  }}
                  className="px-1 py-1 bg-transparent text-(--color-text-secondary) hover:text-(--color-text-primary) outline-none cursor-pointer"
                  title="Auto-refresh interval"
                >
                  <option value={0}>Off</option>
                  {refreshPresets.map((p) => (
                    <option key={p.sec} value={p.sec}>
                      {p.label}
                    </option>
                  ))}
                  {refreshSec > 0 && !refreshPresets.some((p) => p.sec === refreshSec) && (
                    <option value={refreshSec}>{refreshSec}s</option>
                  )}
                </select>
              </div>
            </>
          )}

          {/* Compact Icon-based View Switcher (anchored after Refresh so switching to Lineage/Settings stays stable) */}
          <div className="inline-flex items-center p-0.5 rounded-lg bg-(--color-bg-secondary) border border-(--color-border)">
            <button
              type="button"
              onClick={() => setSubTab("bi")}
              className={`flex items-center justify-center p-1.5 rounded-md cursor-pointer transition-colors ${
                subTab === "bi"
                  ? "bg-(--color-bg-elevated) text-(--color-text-primary) shadow-xs"
                  : "text-(--color-text-muted) hover:text-(--color-text-primary)"
              }`}
              title="Canvas"
            >
              <LayoutGrid size={13} />
            </button>
            <button
              type="button"
              onClick={() => setSubTab("lineage")}
              className={`flex items-center justify-center p-1.5 rounded-md cursor-pointer transition-colors ${
                subTab === "lineage"
                  ? "bg-(--color-bg-elevated) text-(--color-text-primary) shadow-xs"
                  : "text-(--color-text-muted) hover:text-(--color-text-primary)"
              }`}
              title="Data Lineage"
            >
              <GitBranch size={13} />
            </button>
            <button
              type="button"
              onClick={() => setSubTab("settings")}
              className={`flex items-center justify-center p-1.5 rounded-md cursor-pointer transition-colors ${
                subTab === "settings"
                  ? "bg-(--color-bg-elevated) text-(--color-text-primary) shadow-xs"
                  : "text-(--color-text-muted) hover:text-(--color-text-primary)"
              }`}
              title="Dashboard & Global Settings"
            >
              <Settings size={13} />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!isEditMode) {
                editSnapshotRef.current = file?.content ?? null;
                setIsEditMode(true);
              } else {
                finishEditSession();
              }
            }}
            className={`inline-flex items-center justify-center p-1.5 rounded-lg border cursor-pointer transition-colors ${
              isEditMode
                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-400"
                : "bg-(--color-bg-secondary) border-(--color-border) text-(--color-text-secondary) hover:text-(--color-text-primary)"
            }`}
            title={isEditMode ? "Done editing (auto-saves version checkpoint)" : "Edit dashboard (add, drag, resize panels)"}
          >
            {isEditMode ? <Check size={13} /> : <Pencil size={13} />}
          </button>

          <button
            type="button"
            onClick={() => setShowVersionHistory(true)}
            className="relative inline-flex items-center justify-center p-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-secondary) text-(--color-text-secondary) hover:text-(--color-text-primary) cursor-pointer transition-colors"
            title={isUnversioned ? "Version History (unversioned changes)" : "Version History & Checkpoints"}
          >
            <History size={13} />
            {isUnversioned && (
              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-amber-400 ring-2 ring-(--color-bg-primary)" />
            )}
          </button>

          {onToggleLeftBar && (
            <button
              type="button"
              onClick={onToggleLeftBar}
              className={`inline-flex items-center justify-center p-1.5 rounded-lg border cursor-pointer transition-colors ${
                isLeftBarHidden
                  ? "bg-(--color-accent)/15 border-(--color-accent)/40 text-(--color-accent)"
                  : "bg-(--color-bg-secondary) border-(--color-border) text-(--color-text-secondary) hover:text-(--color-text-primary)"
              }`}
              title={isLeftBarHidden ? "Exit full-width focus mode (show left navigation bar)" : "Full-width focus mode (hide left navigation bar)"}
            >
              {isLeftBarHidden ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            </button>
          )}

          {onCloseDashboard && (
            <button
              type="button"
              onClick={onCloseDashboard}
              className="inline-flex items-center justify-center p-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-secondary) hover:bg-(--color-bg-tertiary) text-(--color-text-muted) hover:text-(--color-text-primary) cursor-pointer transition-colors"
              title="Close dashboard & return to Welcome screen"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Dedicated Edit Mode Sub-bar (keeps top toolbar fixed with zero shifting) */}
      {isEditMode && (
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 sm:px-5 py-1.5 border-b border-(--color-border) bg-(--color-bg-secondary)/60 text-xs">
          <div className="flex items-center gap-2 text-(--color-text-secondary)">
            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-400">
              <Pencil size={11} />
              Edit Mode
            </span>
            <span className="hidden sm:inline text-(--color-text-muted)">
              Drag, resize, or edit panels. Click the title above to rename.
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {subTab === "bi" && !showJsonSource && (
              <div className="inline-flex items-center p-0.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border)">
                <button
                  type="button"
                  onClick={() => commitModel({ ...model, layoutMode: "grid" })}
                  className={`px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
                    layoutMode === "grid"
                      ? "bg-(--color-bg-elevated) text-(--color-text-primary) font-medium"
                      : "text-(--color-text-muted) hover:text-(--color-text-primary)"
                  }`}
                  title="12-column free-style Grid layout"
                >
                  Grid
                </button>
                <button
                  type="button"
                  onClick={() => commitModel({ ...model, layoutMode: "auto" })}
                  className={`px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
                    layoutMode === "auto"
                      ? "bg-(--color-bg-elevated) text-(--color-text-primary) font-medium"
                      : "text-(--color-text-muted) hover:text-(--color-text-primary)"
                  }`}
                  title="Responsive Auto-flow layout"
                >
                  Auto
                </button>
              </div>
            )}

            {subTab === "bi" && !showJsonSource && layoutMode === "grid" && (
              <button
                type="button"
                onClick={handleCompactGrid}
                disabled={!gridGapInfo.hasGaps}
                className={`flex items-center gap-1 px-2 py-1 rounded-lg border cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                  gridGapInfo.hasGaps
                    ? "bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25"
                    : "bg-(--color-bg-primary) border-(--color-border) text-(--color-text-secondary)"
                }`}
                title={
                  gridGapInfo.hasGaps
                    ? `Close empty vertical space (${gridGapInfo.gapRows} gap row${gridGapInfo.gapRows === 1 ? "" : "s"})`
                    : "No empty gaps detected in grid"
                }
              >
                <ArrowUpToLine size={12} />
                Compact
              </button>
            )}

            {subTab === "bi" && !showJsonSource && (
              <button
                type="button"
                onClick={() => {
                  setEditingWidget(null);
                  setIsEditorOpen(true);
                }}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-(--color-accent) text-white font-medium hover:bg-(--color-accent-hover) cursor-pointer"
              >
                <Plus size={12} />
                Add Panel
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowJsonSource((v) => !v)}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg border cursor-pointer ${
                showJsonSource
                  ? "bg-(--color-bg-elevated) border-(--color-accent) text-(--color-text-primary)"
                  : "bg-(--color-bg-primary) border-(--color-border) text-(--color-text-secondary) hover:text-(--color-text-primary)"
              }`}
              title="Toggle raw dashboard JSON"
            >
              <Code2 size={12} />
              JSON
            </button>

            {isDraft && (
              <button
                type="button"
                onClick={() => onSaveDraft?.(file?.content)}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium cursor-pointer"
                title="Save this draft as a .dashboard.json file"
              >
                <Save size={12} />
                Save Dashboard
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (isDraft) {
                  onDiscardDraft?.();
                  return;
                }
                if (
                  editSnapshotRef.current !== null &&
                  file?.id &&
                  editSnapshotRef.current !== file?.content
                ) {
                  updateContent(file.id, editSnapshotRef.current);
                }
                editSnapshotRef.current = null;
                setIsEditMode(false);
                setShowJsonSource(false);
                setParamsDirty(false);
              }}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-secondary) hover:text-(--color-error) hover:border-(--color-error)/40 font-medium cursor-pointer transition-colors"
              title={isDraft ? "Discard this unsaved draft" : "Discard all edits made in this edit session"}
            >
              <RotateCcw size={12} />
              Discard
            </button>

            <button
              type="button"
              onClick={finishEditSession}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 font-medium hover:bg-emerald-500/25 cursor-pointer"
            >
              <Check size={12} />
              Done
            </button>
          </div>
        </div>
      )}

      {/* Scrollable Dashboard Content */}
      <div
        onContextMenu={handleDashboardContextMenu}
        className="flex flex-col flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-2 sm:px-2.5 py-2.5 space-y-3"
      >
      {parseError && (
        <div className="flex items-center gap-2 p-2.5 rounded-lg border border-(--color-error)/40 bg-(--color-error)/10 text-xs text-(--color-error)">
          <AlertCircle size={14} />
          <span>Dashboard JSON parse warning: {parseError}</span>
        </div>
      )}

      {showJsonSource ? (
        <div className="flex flex-col flex-1 min-h-[420px] rounded-xl border border-(--color-border) bg-(--color-bg-secondary) overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-(--color-border) bg-(--color-bg-secondary) text-xs">
            <div className="flex items-center gap-2">
              <span className="font-mono text-(--color-text-muted)">{file?.name}</span>
              {parseError ? (
                <span className="inline-flex items-center gap-1 text-(--color-error)">
                  <AlertCircle size={12} />
                  Invalid JSON
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-(--color-success)">
                  <CheckCircle2 size={12} />
                  Valid JSON
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  try {
                    const formatted = JSON.stringify(JSON.parse(file?.content || "{}"), null, 2) + "\n";
                    updateContent(file.id, formatted);
                  } catch {}
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-(--color-bg-tertiary) hover:bg-(--color-bg-elevated) text-(--color-text-primary) border border-(--color-border) cursor-pointer"
                title="Format JSON (2-space indent)"
              >
                <AlignLeft size={12} />
                Format
              </button>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(file?.content || "");
                  setJsonCopied(true);
                  setTimeout(() => setJsonCopied(false), 1500);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-(--color-bg-tertiary) hover:bg-(--color-bg-elevated) text-(--color-text-primary) border border-(--color-border) cursor-pointer"
                title="Copy Dashboard JSON"
              >
                {jsonCopied ? <Check size={12} className="text-(--color-success)" /> : <Copy size={12} />}
                {jsonCopied ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
          <div className="flex-1 min-h-[380px]">
            <Editor
              height="100%"
              language="json"
              theme={
                typeof document !== "undefined" &&
                document.documentElement.classList.contains("light")
                  ? "light"
                  : "vs-dark"
              }
              value={file?.content || ""}
              onChange={(val) => updateContent(file.id, val ?? "")}
              options={{
                minimap: { enabled: false },
                fontSize: 12,
                tabSize: 2,
                wordWrap: "on",
                folding: true,
                formatOnPaste: true,
                scrollBeyondLastLine: false,
                automaticLayout: true,
              }}
            />
          </div>
        </div>
      ) : subTab === "lineage" ? (
        <DataLineageView
          dashboardModel={model}
          initialSelectedWidgetId={lineageFocusWidgetId}
          onJumpToWidget={(widgetId) => {
            setSubTab("bi");
            setIsEditMode(true);
            const found = (model.widgets || []).find((w) => w.id === widgetId);
            if (found) {
              setEditingWidget(found);
              setIsEditorOpen(true);
            }
          }}
        />
      ) : subTab === "settings" ? (
        <DashboardSettingsView
          model={model}
          paramValues={paramValues}
          onCommitModel={(nextModel) => commitModel(nextModel)}
          onAddParam={(cleanKey, val) => {
            const nextParams = { ...paramValues, [cleanKey]: val };
            setParamValues(nextParams);
            setParamsDirty(true);
            commitModel({ ...model, parameters: nextParams });
          }}
          onChangeParam={(key, val) => handleParamChange(key, val)}
          onRemoveParam={(key) => handleRemoveParam(key)}
          onClearCachedResults={() => {
            const cleanedWidgets = (model.widgets || []).map((w) => {
              const { cachedResult, ...rest } = w;
              return rest;
            });
            commitModel({ ...model, widgets: cleanedWidgets });
          }}
        />
      ) : (
        <>
          {/* Slim Variable & Cross-Filter Strip (only rendered when needed) */}
          {(crossFilter || Object.keys(paramValues).length > 0 || isEditMode) && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {crossFilter && (
                <div
                  title={`Cross-filtering table widgets & queries using {{${crossFilter.field}}}`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-(--color-accent)/15 border border-(--color-accent)/40 text-(--color-accent)"
                >
                  <span className="font-mono">
                    {crossFilter.field} = {String(crossFilter.value)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCrossFilter(null)}
                    className="hover:text-white cursor-pointer"
                    title="Clear cross-filter"
                  >
                    <X size={11} />
                  </button>
                </div>
              )}

              {Object.entries(paramValues).map(([key, val]) => (
                <div
                  key={key}
                  className="inline-flex items-center rounded-md border border-(--color-border) bg-(--color-bg-secondary) overflow-hidden"
                >
                  <span className="px-2 py-1 text-[11px] font-mono text-(--color-text-muted) bg-(--color-bg-tertiary)/60 border-r border-(--color-border)">
                    {key}
                  </span>
                  <input
                    value={val}
                    onChange={(e) => handleParamChange(key, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.currentTarget.blur();
                        runAllWidgets();
                      }
                    }}
                    title="Edit variable and press Enter to refresh panels"
                    style={{ width: `${Math.max(5, String(val ?? "").length + 2)}ch` }}
                    className="min-w-[3.5rem] max-w-[12rem] px-2 py-1 bg-transparent text-(--color-text-primary) font-mono outline-none"
                  />
                  {isEditMode && (
                    <button
                      type="button"
                      onClick={() => handleRemoveParam(key)}
                      className="pr-1.5 text-(--color-text-muted) hover:text-(--color-error) cursor-pointer"
                      title={`Remove {{${key}}}`}
                    >
                      <X size={11} />
                    </button>
                  )}
                </div>
              ))}

              {paramsDirty && (
                <button
                  type="button"
                  onClick={() => runAllWidgets()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-(--color-accent) text-white font-medium hover:bg-(--color-accent-hover) cursor-pointer"
                  title="Apply updated variable values and refresh panels"
                >
                  <RefreshCw size={11} />
                  Apply
                </button>
              )}

              {isEditMode && (addingParam ? (
                <form onSubmit={handleAddParam} className="inline-flex items-center gap-1.5">
                  <input
                    autoFocus
                    value={newParamKey}
                    onChange={(e) => setNewParamKey(e.target.value)}
                    placeholder="var"
                    className="w-20 px-2 py-1 rounded-md bg-(--color-bg-secondary) border border-(--color-border) text-(--color-text-primary) font-mono"
                  />
                  <input
                    value={newParamVal}
                    onChange={(e) => setNewParamVal(e.target.value)}
                    placeholder="value"
                    className="w-20 px-2 py-1 rounded-md bg-(--color-bg-secondary) border border-(--color-border) text-(--color-text-primary) font-mono"
                  />
                  <button
                    type="submit"
                    className="px-2 py-1 rounded-md bg-(--color-accent) text-white cursor-pointer"
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddingParam(false)}
                    className="px-1.5 py-1 rounded-md bg-(--color-bg-tertiary) text-(--color-text-muted) cursor-pointer"
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setAddingParam(true)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-(--color-bg-secondary) text-(--color-text-muted) hover:text-(--color-text-primary) border border-dashed border-(--color-border) cursor-pointer"
                  title="Add template variable {{var}}"
                >
                  <Plus size={11} />
                  Variable
                </button>
              ))}
            </div>
          )}

          {/* Empty Canvas Onboarding State */}
          {resolvedWidgets.length === 0 ? (
            <div className="flex flex-col items-center justify-center min-h-[340px] px-6 py-12 rounded-xl border-2 border-dashed border-(--color-border) bg-(--color-bg-secondary)/30 text-center space-y-4">
              <div className="p-3 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-400">
                <LayoutGrid size={24} />
              </div>
              <div className="space-y-1 max-w-md">
                <h3 className="text-sm font-semibold text-(--color-text-primary)">
                  {isDraft ? "Start designing your draft dashboard" : "This dashboard is empty"}
                </h3>
                <p className="text-xs text-(--color-text-muted)">
                  Add a visualization panel, attach a Data Source (upload a file, sync a URL, or inspect a table), or let Copilot build it for you.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setEditingWidget(null);
                    setIsEditorOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-(--color-accent) hover:bg-(--color-accent-hover) text-white text-xs font-medium cursor-pointer"
                >
                  <Plus size={13} />
                  Add Panel
                </button>
                <button
                  type="button"
                  onClick={handleAddDataSourceWidget}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 text-xs font-medium cursor-pointer"
                >
                  <Database size={13} />
                  Add Data Source
                </button>
                <button
                  type="button"
                  onClick={() =>
                    window.dispatchEvent(
                      new CustomEvent("livy-open-copilot-with-context", {
                        detail: {
                          prompt: `Help me design a dashboard titled "${model.title || "Untitled Dashboard"}". Start by inspecting available tables or adding a data_source widget.`,
                        },
                      })
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-purple-500/40 bg-purple-500/10 hover:bg-purple-500/20 text-purple-300 text-xs font-medium cursor-pointer"
                >
                  <Sparkles size={13} />
                  Design with Copilot
                </button>
                <button
                  type="button"
                  onClick={handleLoadSampleWidgets}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) text-(--color-text-secondary) text-xs cursor-pointer"
                >
                  Load Sample Demo
                </button>
              </div>
            </div>
          ) : (
          /* Responsive Auto or 12-Column 2D Grafana Grid */
          <div
            ref={gridRef}
            className={
              layoutMode === "grid"
                ? "grid grid-cols-1 lg:grid-cols-12 lg:auto-rows-[44px] gap-3 relative"
                : "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
            }
          >
            {layoutMode === "grid" && dropPreview && (
              <div
                style={{
                  "--w-col-start": dropPreview.x + 1,
                  "--w-col-span": dropPreview.w,
                  "--w-row-start": dropPreview.y + 1,
                  "--w-row-span": dropPreview.h,
                }}
                className="hidden lg:block pointer-events-none lg:[grid-column:var(--w-col-start)/span_var(--w-col-span)] lg:[grid-row:var(--w-row-start)/span_var(--w-row-span)] rounded-xl border-2 border-dashed border-(--color-accent) bg-(--color-accent)/10 z-10"
              />
            )}
            {resolvedWidgets.map((widget) => (
              <WidgetCard
                key={widget.id}
                widget={widget}
                runtimeState={runtimeByWidget[widget.id]}
                activeFilter={crossFilter}
                onSelectFilter={handleSelectFilter}
                layoutMode={layoutMode}
                compactCards={Boolean(globalSettings.compactCards)}
                showInfoIcon={globalSettings.showWidgetInfoIcon !== false}
                zoomPaused={Boolean(globalSettings.pausePanelZoom)}
                isEditMode={isEditMode}
                isDragging={draggedWidgetId === widget.id}
                isDragOver={dragOverWidgetId === widget.id && draggedWidgetId !== widget.id}
                onStartDrag={handleStartPanelDrag}
                onResize={handleResizeWidget}
                onRefresh={runWidget}
                onLoadMore={loadMoreWidgetRows}
                onPaginate={handlePaginateWidget}
                onRowClick={handleWidgetRowClick}
                onMove={handleMoveWidget}
                onDuplicate={handleDuplicateWidget}
                onMaximize={(w) => setMaximizedWidget(w)}
                onEdit={(w) => {
                  setEditingWidget(w);
                  setIsEditorOpen(true);
                }}
                onOpenInSqlEditor={onOpenInSqlEditor}
                onDelete={handleDeleteWidget}
                onVisibilityChange={handleWidgetVisibilityChange}
                onInspectLineage={(widgetId) => {
                  setLineageFocusWidgetId(widgetId);
                  setSubTab("lineage");
                }}
                parameters={paramValues}
                dashboardWidgets={resolvedWidgets}
                dashboardCompute={model?.compute}
                onUpdateParameters={handleBatchParamChange}
                onExecuteWidgetSql={handleExecuteWidgetSql}
                onRunAll={runAllWidgets}
                onCopyDashboardImage={handleCopyDashboardImage}
                onDownloadDashboardImage={handleDownloadDashboardImage}
              />
            ))}
          </div>
          )}
        </>
      )}

      {/* Maximized Widget Focus Modal */}
      {maximizedWidget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-5"
          onClick={() => setMaximizedWidget(null)}
        >
          <div
            className={`w-[96vw] h-[88vh] max-w-[1600px] flex flex-col rounded-xl shadow-2xl ${
              maximizedWidget.type === "form" ? "overflow-visible" : "overflow-hidden"
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <WidgetCard
              widget={maximizedWidget}
              runtimeState={runtimeByWidget[maximizedWidget.id]}
              activeFilter={crossFilter}
              onSelectFilter={handleSelectFilter}
              isMaximizedView={true}
              zoomPaused={false}
              onCloseMaximize={() => setMaximizedWidget(null)}
              onRefresh={runWidget}
              onLoadMore={loadMoreWidgetRows}
              onPaginate={handlePaginateWidget}
              onRowClick={handleWidgetRowClick}
              onEdit={(w) => {
                setMaximizedWidget(null);
                setEditingWidget(w);
                setIsEditorOpen(true);
              }}
              onInspectLineage={(widgetId) => {
                setMaximizedWidget(null);
                setLineageFocusWidgetId(widgetId);
                setSubTab("lineage");
              }}
              parameters={paramValues}
              dashboardWidgets={resolvedWidgets}
              dashboardCompute={model?.compute}
              onUpdateParameters={handleBatchParamChange}
              onExecuteWidgetSql={handleExecuteWidgetSql}
              onRunAll={runAllWidgets}
            />
          </div>
        </div>
      )}

      <WidgetEditorModal
        isOpen={isEditorOpen}
        widget={editingWidget}
        parameters={paramValues}
        timeRange={timeRange}
        onClose={() => {
          setIsEditorOpen(false);
          setEditingWidget(null);
        }}
        onSave={handleSaveWidget}
      />

      {deleteToast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-3.5 py-2 rounded-xl border border-(--color-border) bg-(--color-bg-secondary) shadow-2xl text-xs text-(--color-text-primary)">
          <span>
            Removed <strong className="font-medium">&ldquo;{deleteToast.widgetTitle}&rdquo;</strong>
          </span>
          <button
            type="button"
            onClick={handleUndoDelete}
            className="px-2 py-0.5 rounded-md border border-(--color-border) bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) text-(--color-text-primary) font-medium cursor-pointer"
          >
            Undo
          </button>
          {deleteToast.hasGaps && (
            <button
              type="button"
              onClick={handleCompactGrid}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 font-medium cursor-pointer"
            >
              <ArrowUpToLine size={11} />
              Compact gaps
            </button>
          )}
          <button
            type="button"
            onClick={() => setDeleteToast(null)}
            className="p-0.5 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) cursor-pointer"
            title="Dismiss"
          >
            <X size={12} />
          </button>
        </div>
      )}

      {exportToast && (
        <div
          data-no-capture="true"
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 px-3.5 py-2 rounded-xl border bg-(--color-bg-secondary) shadow-2xl text-xs font-medium ${
            exportToast.type === "error"
              ? "border-(--color-error)/50 text-(--color-error)"
              : exportToast.type === "info"
              ? "border-(--color-accent)/50 text-(--color-text-primary)"
              : "border-(--color-success)/50 text-(--color-success)"
          }`}
        >
          {exportToast.type === "error" ? (
            <AlertCircle size={13} className="shrink-0" />
          ) : (
            <Check size={13} className="shrink-0" />
          )}
          <span>{exportToast.message}</span>
        </div>
      )}

      {dashboardContextMenu &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={dashboardMenuRef}
            data-no-capture="true"
            role="menu"
            style={{ top: dashboardContextMenu.y, left: dashboardContextMenu.x }}
            onContextMenu={(e) => e.preventDefault()}
            className="fixed z-[9999] w-52 rounded-xl border border-(--color-border) bg-(--color-bg-primary) shadow-2xl py-1 text-xs"
          >
            <button
              type="button"
              role="menuitem"
              onClick={handleCopyDashboardImage}
              disabled={exportingDashboard}
              className="flex items-center gap-2 w-full px-3 py-1.5 text-left text-(--color-text-primary) hover:bg-(--color-bg-tertiary) transition-colors cursor-pointer disabled:opacity-50"
            >
              {exportingDashboard ? (
                <Loader2 size={13} className="animate-spin text-(--color-accent) shrink-0" />
              ) : (
                <ImageIcon size={13} className="text-emerald-400 shrink-0" />
              )}
              <span>Copy Dashboard as Image</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={handleDownloadDashboardImage}
              disabled={exportingDashboard}
              className="flex items-center gap-2 w-full px-3 py-1.5 text-left text-(--color-text-primary) hover:bg-(--color-bg-tertiary) transition-colors cursor-pointer disabled:opacity-50"
            >
              <Download size={13} className="text-(--color-text-secondary) shrink-0" />
              <span>Download Dashboard PNG</span>
            </button>
          </div>,
          document.body
        )}

      {showVersionHistory && (
        <DashboardVersionModal
          dashboard={file}
          onRestore={(id, content) => {
            updateContent(id, content);
            setVersionTick((t) => t + 1);
          }}
          onClose={() => {
            setShowVersionHistory(false);
            setVersionTick((t) => t + 1);
          }}
        />
      )}
      </div>
    </div>
  );
}
