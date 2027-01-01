import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  RefreshCw,
  Pencil,
  Trash2,
  GitBranch,
  Loader2,
  AlertCircle,
  Copy,
  Maximize2,
  Minimize2,
  X,
  MoreVertical,
  Terminal,
  Info,
  GripVertical,
  Image as ImageIcon,
  Download,
  Check,
  PictureInPicture2,
} from "lucide-react";
import { marked } from "marked";
import { normalizeWidgetLayout, isNonSqlWidget } from "../../utils/dashboardSchema";
import { copyWidgetAsImage, downloadWidgetAsImage } from "../../utils/widgetImageExport";
import { useSharedWidgetState } from "../../hooks/useWidgetSharedState";
import { useDocumentPiP, getRecommendedPiPSize } from "../../hooks/useDocumentPiP";
import FormWidget from "./FormWidget";
import FileUploadWidget from "./FileUploadWidget";
import CountdownWidget from "./CountdownWidget";
import QuizWidget from "./QuizWidget";
import ClockGaugeWidget from "./ClockGaugeWidget";
import HttpfsWidget from "./HttpfsWidget";
import DataInspectorWidget from "./DataInspectorWidget";
import DataSourceWidget from "./DataSourceWidget";
import DebounceSearchWidget from "./DebounceSearchWidget";
import {
  ProfileCardWidget,
  MediaGalleryWidget,
  ReelPlayerWidget,
  TimelineWidget,
  JsonInspectorWidget,
} from "./IntelligenceWidgets";
import { TextMarqueeWidget, DigitalDisplayWidget } from "./TextDisplayWidgets";
import {
  KpiCard,
  StatCard,
  BarChart,
  HorizontalBarChart,
  LineAreaChart,
  PieDonutChart,
  GaugeChart,
  GradeGaugeChart,
  RingGaugeChart,
  HeatmapChart,
  ScatterPlot,
  FunnelChart,
  NetworkGraphChart,
  SankeyFlowChart,
  TreemapChartView,
  TreeChartView,
  RadarChartView,
  BubbleScatterChart,
  CalendarHeatmapChart,
  GeoMapChart,
  MiniDataTable,
} from "./SvgCharts";

const AUTO_COL_CLASSES = {
  1: "lg:col-span-1",
  2: "lg:col-span-2",
  3: "lg:col-span-3",
  4: "lg:col-span-4",
};

const GRID_COL_CLASSES = {
  2: "lg:col-span-2",
  3: "lg:col-span-3",
  4: "lg:col-span-4",
  5: "lg:col-span-5",
  6: "lg:col-span-6",
  7: "lg:col-span-7",
  8: "lg:col-span-8",
  9: "lg:col-span-9",
  10: "lg:col-span-10",
  11: "lg:col-span-11",
  12: "lg:col-span-12",
};

export default function WidgetCard({
  widget,
  runtimeState,
  activeFilter = null,
  onSelectFilter,
  layoutMode = "grid",
  compactCards = false,
  showInfoIcon = true,
  zoomPaused = false,
  isEditMode = false,
  isMaximizedView = false,
  isDragging = false,
  isDragOver = false,
  onStartDrag,
  onResize,
  onRefresh,
  onLoadMore,
  onPaginate,
  onRowClick,
  onEdit,
  onDelete,
  onDuplicate,
  onMaximize,
  onCloseMaximize,
  onInspectLineage,
  onOpenInSqlEditor,
  onVisibilityChange,
  parameters = {},
  dashboardWidgets = [],
  dashboardCompute = null,
  onUpdateParameters,
  onExecuteWidgetSql,
  onRunAll,
  onCopyDashboardImage,
  onDownloadDashboardImage,
}) {
  const cardRef = useRef(null);
  const menuRef = useRef(null);
  const contextMenuRef = useRef(null);
  const exportToastTimerRef = useRef(null);
  const [resizeInfo, setResizeInfo] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState(null); // { x, y }
  const [exportingImage, setExportingImage] = useState(false);
  const [exportToast, setExportToast] = useState(null); // { type, message }
  const [tableFilterText, setTableFilterText] = useSharedWidgetState(widget?.id, "tableFilterText", "");
  const [zoomActive, setZoomActive] = useState(false);
  const {
    supported: pipSupported,
    pipWindow,
    isPiPOpen,
    autoPiP,
    setAutoPiP,
    openPiP,
    closePiP,
  } = useDocumentPiP(widget?.id);

  const handleTogglePiP = async () => {
    setContextMenu(null);
    setMenuOpen(false);
    if (isPiPOpen) {
      closePiP();
      return;
    }
    const rect = cardRef.current?.getBoundingClientRect();
    const rec = getRecommendedPiPSize(widget.type);
    const width = rect?.width ? Math.min(Math.max(Math.round(rect.width), 300), 820) : rec.width;
    const height = rect?.height ? Math.min(Math.max(Math.round(rect.height), 200), 620) : rec.height;
    const res = await openPiP({
      width,
      height,
      title: widget.title || "Livy UI Widget",
    });
    if (!res.ok) {
      showExportToast("error", res.reason || "Could not open Picture-in-Picture");
    }
  };

  const effectiveZoomPaused = Boolean(zoomPaused) && !isMaximizedView && !zoomActive;

  const norm = normalizeWidgetLayout(widget);
  const isGridMode = !isMaximizedView && layoutMode === "grid";

  const colClass = isMaximizedView
    ? "col-span-1"
    : isGridMode
    ? GRID_COL_CLASSES[norm.w] || "lg:col-span-6"
    : AUTO_COL_CLASSES[norm.colSpan] || "lg:col-span-1";

  const data = runtimeState?.result || widget.cachedResult || null;
  const loading = Boolean(runtimeState?.loading);
  const error = runtimeState?.error || null;
  const engineLabel =
    runtimeState?.result?.engine ||
    (widget.compute?.engine && widget.compute.engine !== "auto"
      ? widget.compute.engine
      : "auto");

  useEffect(() => {
    const el = cardRef.current;
    if (!el || isMaximizedView || typeof IntersectionObserver === "undefined" || !onVisibilityChange) {
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        const isVisible = entries.some((entry) => entry.isIntersecting);
        onVisibilityChange(widget.id, isVisible);
      },
      { rootMargin: "150px 0px", threshold: 0.01 }
    );
    io.observe(el);
    return () => {
      io.disconnect();
      onVisibilityChange(widget.id, false);
    };
  }, [widget.id, isMaximizedView, onVisibilityChange]);

  useEffect(() => {
    if (!zoomActive) return;
    const handleOutside = (e) => {
      if (cardRef.current && !cardRef.current.contains(e.target)) {
        setZoomActive(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") setZoomActive(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [zoomActive]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [menuOpen]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const handleOutside = (e) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(e.target)) {
        setContextMenu(null);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") setContextMenu(null);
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
  }, [contextMenu]);

  useEffect(() => {
    return () => {
      if (exportToastTimerRef.current) {
        clearTimeout(exportToastTimerRef.current);
      }
    };
  }, []);

  const showExportToast = (type, message) => {
    if (exportToastTimerRef.current) clearTimeout(exportToastTimerRef.current);
    setExportToast({ type, message });
    exportToastTimerRef.current = setTimeout(() => {
      setExportToast(null);
    }, 2600);
  };

  const handleContextMenu = (e) => {
    // Allow native browser context menu with Shift+Right-Click, inside editable/editor nodes, links, or when text is selected
    if (e.shiftKey) return;
    const target = e.target;
    if (target?.closest?.('input, textarea, select, [contenteditable="true"], .monaco-editor, a')) {
      return;
    }
    const selection = typeof window !== "undefined" ? window.getSelection?.()?.toString().trim() : "";
    if (selection) return;

    e.preventDefault();
    e.stopPropagation();
    setMenuOpen(false);

    const menuW = 216;
    const extraPiP = pipSupported && !isMaximizedView ? 32 : 0;
    const menuH = (onCopyDashboardImage || onDownloadDashboardImage ? 156 : 92) + extraPiP;
    const x = Math.min(Math.max(8, e.clientX), Math.max(8, window.innerWidth - menuW - 8));
    const y = Math.min(Math.max(8, e.clientY), Math.max(8, window.innerHeight - menuH - 8));
    setContextMenu({ x, y });
  };

  const handleCopyImage = async () => {
    const node = cardRef.current;
    setContextMenu(null);
    setMenuOpen(false);
    if (!node || exportingImage) return;

    setExportingImage(true);
    try {
      const res = await copyWidgetAsImage(node, widget.title || "widget");
      if (res.ok) {
        if (res.mode === "clipboard") {
          showExportToast("success", res.warning || "Copied as image");
        } else {
          showExportToast("info", res.warning || `Saved ${res.filename}`);
        }
      } else {
        showExportToast("error", res.reason || "Failed to copy image");
      }
    } finally {
      setExportingImage(false);
    }
  };

  const handleDownloadImage = async () => {
    const node = cardRef.current;
    setContextMenu(null);
    setMenuOpen(false);
    if (!node || exportingImage) return;

    setExportingImage(true);
    try {
      const res = await downloadWidgetAsImage(node, widget.title || "widget");
      showExportToast("success", res.warning || `Saved ${res.filename}`);
    } catch (err) {
      showExportToast("error", err?.message || "Failed to download PNG");
    } finally {
      setExportingImage(false);
    }
  };

  const startResize = (axis) => (e) => {
    if (!isEditMode || isMaximizedView || !onResize || !cardRef.current) return;
    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startY = e.clientY;
    const rect = cardRef.current.getBoundingClientRect();
    const startW = norm.w;
    const startH = norm.h;
    const startColSpan = norm.colSpan;

    // 1 grid column width in 12-col grid, or 1 col in 4-col auto mode
    const unitW = isGridMode
      ? Math.max(40, rect.width / Math.max(2, startW))
      : Math.max(120, rect.width / Math.max(1, startColSpan));
    const unitH = 44 + 12; // 44px auto-row + 12px gap

    setResizeInfo({ w: startW, h: startH, colSpan: startColSpan });

    const onPointerMove = (moveEvt) => {
      const dx = moveEvt.clientX - startX;
      const dy = moveEvt.clientY - startY;

      if (isGridMode) {
        const nextW =
          axis === "y"
            ? startW
            : Math.min(12, Math.max(2, Math.round(startW + dx / unitW)));
        const nextH =
          axis === "x"
            ? startH
            : Math.min(16, Math.max(2, Math.round(startH + dy / unitH)));
        setResizeInfo({ w: nextW, h: nextH, colSpan: Math.min(4, Math.max(1, Math.round(nextW / 3))) });
        onResize(widget.id, {
          w: nextW,
          h: nextH,
          colSpan: Math.min(4, Math.max(1, Math.round(nextW / 3))),
          rowSpan: nextH >= 9 ? 2 : 1,
        });
      } else {
        const nextCol =
          axis === "y"
            ? startColSpan
            : Math.min(4, Math.max(1, Math.round(startColSpan + dx / (unitW * 0.7))));
        setResizeInfo({ w: nextCol * 3, h: startH, colSpan: nextCol });
        onResize(widget.id, {
          ...(widget.layout || {}),
          colSpan: nextCol,
          w: nextCol * 3,
        });
      }
    };

    const onPointerUp = () => {
      setResizeInfo(null);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
  };

  const renderContent = () => {
    if (widget.type === "markdown") {
      const html = marked.parse(widget.markdown || widget.sql || "", { breaks: true });
      return (
        <div
          className="prose prose-sm max-w-none text-xs text-(--color-text-secondary) leading-relaxed space-y-1.5 [&_h3]:text-sm [&_h3]:font-semibold [&_h3]:text-(--color-text-primary) [&_code]:font-mono [&_code]:px-1 [&_code]:py-0.5 [&_code]:rounded [&_code]:bg-(--color-bg-tertiary)"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      );
    }

    if (widget.type === "form") {
      return (
        <FormWidget
          widget={widget}
          parameters={parameters}
          dashboardWidgets={dashboardWidgets}
          dashboardCompute={dashboardCompute}
          onUpdateParameters={onUpdateParameters}
          onExecuteSql={onExecuteWidgetSql}
          onRunAll={onRunAll}
        />
      );
    }

    if (widget.type === "file_upload") {
      return (
        <FileUploadWidget
          widget={widget}
          parameters={parameters}
          dashboardCompute={dashboardCompute}
          onUpdateParameters={onUpdateParameters}
          onRunAll={onRunAll}
        />
      );
    }

    if (widget.type === "gauge_clock") {
      return <ClockGaugeWidget mapping={widget.mapping} isMaximizedView={isMaximizedView} />;
    }

    if (widget.type === "httpfs") {
      return (
        <HttpfsWidget
          widget={widget}
          dashboardCompute={dashboardCompute}
          onRunAll={onRunAll}
        />
      );
    }

    if (widget.type === "data_inspector") {
      return (
        <DataInspectorWidget
          widget={widget}
          dashboardCompute={dashboardCompute}
        />
      );
    }

    if (widget.type === "data_source") {
      return (
        <DataSourceWidget
          widget={widget}
          parameters={parameters}
          dashboardCompute={dashboardCompute}
          onUpdateParameters={onUpdateParameters}
          onRunAll={onRunAll}
        />
      );
    }

    if (widget.type === "debounce_search") {
      return (
        <DebounceSearchWidget
          widget={widget}
          parameters={parameters}
          dashboardCompute={dashboardCompute}
          onUpdateParameters={onUpdateParameters}
        />
      );
    }

    if (error) {
      return (
        <div className="flex items-start justify-between gap-2 p-2.5 rounded-lg bg-(--color-error)/10 border border-(--color-error)/30 text-xs text-(--color-error)">
          <div className="flex items-start gap-2 min-w-0">
            <AlertCircle size={14} className="shrink-0 mt-0.5" />
            <span className="break-words">{error}</span>
          </div>
          {onRefresh && (
            <button
              type="button"
              onClick={() => onRefresh(widget)}
              className="px-2 py-0.5 rounded bg-(--color-error)/15 hover:bg-(--color-error)/25 text-(--color-error) font-medium shrink-0 cursor-pointer"
            >
              Retry
            </button>
          )}
        </div>
      );
    }

    if (loading && !data) {
      return (
        <div className="flex items-center justify-center h-full min-h-[100px] gap-2 text-xs text-(--color-text-muted)">
          <Loader2 size={15} className="animate-spin text-(--color-accent)" />
          <span>Running query…</span>
        </div>
      );
    }

    if (widget.type === "text_marquee" && !String(widget.sql || "").trim()) {
      return <TextMarqueeWidget data={null} mapping={widget.mapping} parameters={parameters} />;
    }
    if (widget.type === "digital_display" && !String(widget.sql || "").trim()) {
      return <DigitalDisplayWidget data={null} mapping={widget.mapping} parameters={parameters} />;
    }
    if (widget.type === "quiz" && !String(widget.sql || "").trim()) {
      return <QuizWidget widget={widget} data={null} />;
    }

    if (!data) {
      return (
        <div className="flex flex-col items-center justify-center h-full min-h-[100px] gap-2 text-xs text-(--color-text-muted)">
          <span>Not executed yet</span>
          <button
            type="button"
            onClick={() => onRefresh(widget)}
            className="px-2.5 py-1 rounded-md bg-(--color-bg-tertiary) text-(--color-text-primary) hover:bg-(--color-bg-elevated) border border-(--color-border) cursor-pointer"
          >
            Run Query
          </button>
        </div>
      );
    }

    switch (widget.type) {
      case "kpi":
        return <KpiCard data={data} mapping={widget.mapping} />;
      case "stat":
        return <StatCard data={data} mapping={widget.mapping} />;
      case "countdown":
        return <CountdownWidget widget={widget} data={data} />;
      case "quiz":
        return <QuizWidget widget={widget} data={data} />;
      case "bar":
        return (
          <BarChart
            data={data}
            mapping={widget.mapping}
            zoomPaused={effectiveZoomPaused}
            activeFilter={activeFilter}
            onSelectFilter={(field, value) => onSelectFilter?.(field, value, widget.id)}
          />
        );
      case "stacked_bar":
        return (
          <BarChart
            data={data}
            mapping={widget.mapping}
            stacked={true}
            zoomPaused={effectiveZoomPaused}
            activeFilter={activeFilter}
            onSelectFilter={(field, value) => onSelectFilter?.(field, value, widget.id)}
          />
        );
      case "horizontal_bar":
        return (
          <HorizontalBarChart
            data={data}
            mapping={widget.mapping}
            activeFilter={activeFilter}
            onSelectFilter={(field, value) => onSelectFilter?.(field, value, widget.id)}
          />
        );
      case "line":
        return (
          <LineAreaChart
            data={data}
            mapping={widget.mapping}
            area={false}
            zoomPaused={effectiveZoomPaused}
            activeFilter={activeFilter}
            onSelectFilter={(field, value) => onSelectFilter?.(field, value, widget.id)}
          />
        );
      case "area":
        return (
          <LineAreaChart
            data={data}
            mapping={widget.mapping}
            area={true}
            zoomPaused={effectiveZoomPaused}
            activeFilter={activeFilter}
            onSelectFilter={(field, value) => onSelectFilter?.(field, value, widget.id)}
          />
        );
      case "pie":
        return (
          <PieDonutChart
            data={data}
            mapping={widget.mapping}
            activeFilter={activeFilter}
            onSelectFilter={(field, value) => onSelectFilter?.(field, value, widget.id)}
          />
        );
      case "gauge":
        return <GaugeChart data={data} mapping={widget.mapping} />;
      case "grade_gauge":
        return <GradeGaugeChart data={data} mapping={widget.mapping} />;
      case "ring_gauge":
        return (
          <RingGaugeChart
            data={data}
            mapping={widget.mapping}
            isMaximizedView={isMaximizedView}
            onSelectFilter={(field, value) => onSelectFilter?.(field, value, widget.id)}
          />
        );
      case "heatmap":
        return <HeatmapChart data={data} mapping={widget.mapping} />;
      case "scatter":
        return (
          <ScatterPlot
            data={data}
            mapping={widget.mapping}
            zoomPaused={effectiveZoomPaused}
            onSelectFilter={(field, value) => onSelectFilter?.(field, value, widget.id)}
          />
        );
      case "funnel":
        return (
          <FunnelChart
            data={data}
            mapping={widget.mapping}
            activeFilter={activeFilter}
            onSelectFilter={(field, value) => onSelectFilter?.(field, value, widget.id)}
          />
        );
      case "graph":
        return (
          <NetworkGraphChart
            data={data}
            mapping={widget.mapping}
            zoomPaused={effectiveZoomPaused}
            onSelectFilter={(field, value) => onSelectFilter?.(field, value, widget.id)}
          />
        );
      case "sankey":
        return (
          <SankeyFlowChart
            data={data}
            mapping={widget.mapping}
            zoomPaused={effectiveZoomPaused}
            onSelectFilter={(field, value) => onSelectFilter?.(field, value, widget.id)}
          />
        );
      case "treemap":
        return (
          <TreemapChartView
            data={data}
            mapping={widget.mapping}
            onSelectFilter={(field, value) => onSelectFilter?.(field, value, widget.id)}
          />
        );
      case "tree":
      case "radial_tree":
        return (
          <TreeChartView
            data={data}
            mapping={widget.mapping}
            radial={widget.type === "radial_tree"}
            zoomPaused={effectiveZoomPaused}
            onSelectFilter={(field, value) => onSelectFilter?.(field, value, widget.id)}
          />
        );
      case "radar":
        return <RadarChartView data={data} mapping={widget.mapping} />;
      case "bubble":
        return (
          <BubbleScatterChart
            data={data}
            mapping={widget.mapping}
            zoomPaused={effectiveZoomPaused}
            onSelectFilter={(field, value) => onSelectFilter?.(field, value, widget.id)}
          />
        );
      case "calendar":
        return (
          <CalendarHeatmapChart
            data={data}
            mapping={widget.mapping}
            onSelectFilter={(field, value) => onSelectFilter?.(field, value, widget.id)}
          />
        );
      case "geo_map":
        return (
          <GeoMapChart
            widgetId={widget.id}
            data={data}
            mapping={widget.mapping}
            zoomPaused={effectiveZoomPaused}
            onSelectFilter={(field, value) => onSelectFilter?.(field, value, widget.id)}
          />
        );
      case "profile_card":
        return <ProfileCardWidget data={data} mapping={widget.mapping} />;
      case "media_gallery":
        return <MediaGalleryWidget data={data} mapping={widget.mapping} />;
      case "reel_player":
        return <ReelPlayerWidget widgetId={widget.id} data={data} mapping={widget.mapping} />;
      case "timeline":
        return <TimelineWidget data={data} mapping={widget.mapping} />;
      case "json_inspector":
        return <JsonInspectorWidget widgetId={widget.id} data={data} mapping={widget.mapping} />;
      case "text_marquee":
        return <TextMarqueeWidget data={data} mapping={widget.mapping} parameters={parameters} />;
      case "digital_display":
        return <DigitalDisplayWidget data={data} mapping={widget.mapping} parameters={parameters} />;
      case "table":
      default:
        return (
          <MiniDataTable
            widgetId={widget.id}
            data={data}
            mapping={widget.mapping}
            activeFilter={activeFilter}
            scrollPaused={effectiveZoomPaused}
            rowLimit={parameters?.limit}
            filterText={tableFilterText}
            loadingMore={Boolean(runtimeState?.loadingMore)}
            canLoadMore={Boolean(
              onLoadMore &&
                /page=\{\{\s*[a-zA-Z0-9_]+\s*\}\}/i.test(widget?.sql || "") &&
                runtimeState?.result?.hasMore !== false
            )}
            onLoadMore={onLoadMore ? () => onLoadMore(widget) : undefined}
            onRowClick={widget?.onRowClick && onRowClick ? (row) => onRowClick(widget, row) : undefined}
          />
        );
    }
  };

  return (
    <div
      ref={cardRef}
      data-widget-id={widget.id}
      onContextMenu={handleContextMenu}
      onMouseDown={() => {
        if (zoomPaused && !isMaximizedView && !zoomActive) {
          setZoomActive(true);
        }
      }}
      onMouseLeave={() => {
        if (zoomActive && !isMaximizedView) {
          setZoomActive(false);
        }
      }}
      style={
        isGridMode
          ? norm.x !== undefined && norm.y !== undefined
            ? {
                "--w-col-start": norm.x + 1,
                "--w-col-span": norm.w,
                "--w-row-start": norm.y + 1,
                "--w-row-span": norm.h,
              }
            : { gridRowEnd: `span ${norm.h}` }
          : undefined
      }
      className={`group relative col-span-1 ${
        isMaximizedView
          ? "h-full flex-1 p-4 sm:p-5"
          : `${
              isGridMode && norm.x !== undefined && norm.y !== undefined
                ? "lg:[grid-column:var(--w-col-start)/span_var(--w-col-span)] lg:[grid-row:var(--w-row-start)/span_var(--w-row-span)]"
                : colClass
            } ${compactCards ? "p-2" : norm.h <= 2 ? "px-3 py-2" : "p-3"}`
      } flex flex-col rounded-xl border bg-(--color-bg-secondary) shadow-xs min-w-0 min-h-0 ${
        widget.type === "form" ? "" : "overflow-hidden"
      } transition-shadow ${
        isDragging
          ? "opacity-45 border-(--color-accent)"
          : isDragOver
          ? "border-(--color-accent) ring-2 ring-(--color-accent)/50"
          : resizeInfo
          ? "border-(--color-accent) ring-1 ring-(--color-accent)/40 z-20"
          : zoomActive && zoomPaused && !isMaximizedView
          ? "border-(--color-accent)/70 ring-1 ring-(--color-accent)/30"
          : isEditMode
          ? "border-dashed border-(--color-border) hover:border-(--color-accent)/60"
          : "border-(--color-border)"
      }`}
    >
      {/* Clean Single-Line Grafana-style Panel Header */}
      <div
        onPointerDown={(e) => {
          if (!isEditMode || isMaximizedView) return;
          if (e.target.closest("button, input, select, a")) return;
          onStartDrag?.(e, widget.id);
        }}
        className={`flex items-center justify-between gap-2 pb-1.5 mb-2 border-b border-(--color-border)/60 shrink-0 ${
          isEditMode && !isMaximizedView ? "cursor-grab active:cursor-grabbing select-none" : ""
        }`}
      >
        <div
          className="flex items-center gap-1.5 min-w-0 flex-1"
          title={isEditMode && !isMaximizedView ? `${widget.title || "Panel"} (drag header to reposition)` : widget.title}
        >
          {isEditMode && !isMaximizedView && (
            <GripVertical size={13} className="text-(--color-text-muted) shrink-0" />
          )}
          <h3 className={`${isMaximizedView ? "text-base" : "text-[13px]"} font-semibold text-(--color-text-primary) truncate`}>
            {widget.title || "Untitled Panel"}
          </h3>
          {loading && <Loader2 size={12} className="animate-spin text-(--color-accent) shrink-0" />}
        </div>

        <div className="flex items-center gap-1 shrink-0" ref={menuRef}>
          {widget.type === "table" &&
            widget.mapping?.showFilter !== false &&
            widget.showFilter !== false &&
            data?.rows?.length > 0 && (
            <div className="relative flex items-center mr-0.5">
              <input
                value={tableFilterText}
                onChange={(e) => setTableFilterText(e.target.value)}
                placeholder={widget.mapping?.filterPlaceholder || "Filter (regex)…"}
                title="Filter across all columns (supports Regex)"
                className="px-2 py-0.5 pr-4 rounded bg-(--color-bg-primary) border border-(--color-border) focus:border-(--color-accent) text-[11px] text-(--color-text-primary) w-28 sm:w-36 focus:w-44 outline-none transition-all"
              />
              {tableFilterText && (
                <button
                  type="button"
                  onClick={() => setTableFilterText("")}
                  title="Clear filter"
                  className="absolute right-1.5 text-[11px] text-(--color-text-muted) hover:text-(--color-text-primary) cursor-pointer leading-none"
                >
                  ×
                </button>
              )}
            </div>
          )}

          {!isNonSqlWidget(widget) && (
            <button
              type="button"
              data-no-capture="true"
              onClick={() => onRefresh(widget)}
              disabled={loading}
              className={`${
                isMaximizedView ? "inline-flex" : "hidden group-hover:inline-flex focus:inline-flex"
              } p-1.5 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) hover:text-(--color-text-primary) transition-colors cursor-pointer disabled:opacity-50`}
              title="Refresh Panel"
            >
              <RefreshCw size={isMaximizedView ? 14 : 13} className={loading ? "animate-spin" : ""} />
            </button>
          )}

          {isMaximizedView && !isNonSqlWidget(widget) && onInspectLineage && (
            <button
              type="button"
              data-no-capture="true"
              onClick={() => onInspectLineage(widget.id)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-(--color-bg-tertiary) text-xs text-(--color-text-muted) hover:text-(--color-text-primary) transition-colors cursor-pointer"
              title="Inspect SQL Lineage"
            >
              <GitBranch size={13} />
              <span className="hidden sm:inline">Lineage</span>
            </button>
          )}

          {isMaximizedView && onEdit && (
            <button
              type="button"
              data-no-capture="true"
              onClick={() => onEdit(widget)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-(--color-bg-tertiary) text-xs text-(--color-text-muted) hover:text-(--color-text-primary) transition-colors cursor-pointer"
              title="Edit Panel"
            >
              <Pencil size={13} />
              <span className="hidden sm:inline">Edit</span>
            </button>
          )}

          {!isMaximizedView && !isEditMode && onMaximize && (
            <button
              type="button"
              data-no-capture="true"
              onClick={() => onMaximize(widget)}
              className="hidden group-hover:inline-flex focus:inline-flex p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) hover:text-(--color-text-primary) transition-colors cursor-pointer"
              title="Maximize Panel"
            >
              <Maximize2 size={12} />
            </button>
          )}

          {isMaximizedView && onCloseMaximize && (
            <button
              type="button"
              data-no-capture="true"
              onClick={onCloseMaximize}
              className="inline-flex items-center gap-1.5 ml-1 px-2.5 py-1 rounded-lg bg-(--color-bg-tertiary) hover:bg-(--color-bg-elevated) border border-(--color-border) text-xs font-medium text-(--color-text-primary) transition-colors cursor-pointer"
              title="Close Focus View (Esc)"
            >
              <Minimize2 size={13} />
              <span className="hidden sm:inline">Exit</span>
              <kbd className="hidden md:inline text-[10px] font-mono text-(--color-text-muted) px-1 py-0.2 rounded bg-(--color-bg-primary) border border-(--color-border)">
                Esc
              </kbd>
            </button>
          )}

          {showInfoIcon && (
            <div className="relative group/info" data-no-capture="true">
              <button
                type="button"
                className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) opacity-75 group-hover:opacity-100 hover:text-(--color-text-primary) transition-all cursor-default"
                aria-label="Panel info"
              >
                <Info size={12} />
              </button>
              <div className="pointer-events-none opacity-0 group-hover/info:opacity-100 transition-opacity duration-150 absolute right-0 top-full mt-1 z-50 w-56 rounded-lg border border-(--color-border) bg-(--color-bg-primary) shadow-xl p-2.5 text-[11px] space-y-1.5">
                {widget.description ? (
                  <p
                    className={`text-(--color-text-secondary) leading-snug ${
                      data?.executionTimeMs !== undefined && !isNonSqlWidget(widget)
                        ? "pb-1.5 border-b border-(--color-border)/60"
                        : ""
                    }`}
                  >
                    {widget.description}
                  </p>
                ) : (
                  <p
                    className={`text-(--color-text-muted) italic leading-snug ${
                      data?.executionTimeMs !== undefined && !isNonSqlWidget(widget)
                        ? "pb-1.5 border-b border-(--color-border)/60"
                        : ""
                    }`}
                  >
                    No description added yet. Edit widget to add one.
                  </p>
                )}
                {data?.executionTimeMs !== undefined && !isNonSqlWidget(widget) && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-(--color-text-muted)">Engine</span>
                      <span className="font-mono font-medium text-(--color-text-primary)">{engineLabel.toUpperCase()}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-(--color-text-muted)">Rows</span>
                      <span className="font-mono text-(--color-text-primary)">{data.rowCount ?? data.rows?.length ?? 0}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-(--color-text-muted)">Latency</span>
                      <span className="font-mono text-(--color-success)">{data.executionTimeMs}ms</span>
                    </div>
                    {data.updatedAt && (
                      <div className="flex items-center justify-between pt-0.5 border-t border-(--color-border)/60">
                        <span className="text-(--color-text-muted)">Updated</span>
                        <span className="font-mono text-(--color-text-secondary)">
                          {new Date(data.updatedAt).toLocaleTimeString()}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {isEditMode && (
            <div className="relative" data-no-capture="true">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className={`p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) hover:text-(--color-text-primary) transition-opacity cursor-pointer ${
                  menuOpen ? "opacity-100 bg-(--color-bg-tertiary) text-(--color-text-primary)" : "opacity-75 group-hover:opacity-100"
                }`}
                title="Panel Options"
              >
                <MoreVertical size={14} />
              </button>

              {menuOpen && (
                <div className="absolute right-0 top-full mt-1 z-40 w-48 rounded-xl border border-(--color-border) bg-(--color-bg-primary) shadow-2xl py-1 text-xs">
                  {!isMaximizedView && onMaximize && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onMaximize(widget);
                      }}
                      className="flex items-center gap-2 w-full px-3 py-1.5 text-left text-(--color-text-primary) hover:bg-(--color-bg-tertiary) cursor-pointer"
                    >
                      <Maximize2 size={12} />
                      <span>View (Maximize)</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onEdit(widget);
                    }}
                    className="flex items-center gap-2 w-full px-3 py-1.5 text-left text-(--color-text-primary) hover:bg-(--color-bg-tertiary) cursor-pointer"
                  >
                    <Pencil size={12} />
                    <span>Edit Panel</span>
                  </button>
                  {!isNonSqlWidget(widget) && onOpenInSqlEditor && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenInSqlEditor(widget.sql, widget.title);
                      }}
                      className="flex items-center gap-2 w-full px-3 py-1.5 text-left text-(--color-text-primary) hover:bg-(--color-bg-tertiary) cursor-pointer"
                    >
                      <Terminal size={12} className="text-emerald-400" />
                      <span>Open SQL in Studio</span>
                    </button>
                  )}
                  {!isNonSqlWidget(widget) && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onInspectLineage(widget.id);
                      }}
                      className="flex items-center gap-2 w-full px-3 py-1.5 text-left text-(--color-text-primary) hover:bg-(--color-bg-tertiary) cursor-pointer"
                    >
                      <GitBranch size={12} className="text-indigo-400" />
                      <span>Inspect Lineage</span>
                    </button>
                  )}
                  {!isMaximizedView && onDuplicate && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onDuplicate(widget);
                      }}
                      className="flex items-center gap-2 w-full px-3 py-1.5 text-left text-(--color-text-primary) hover:bg-(--color-bg-tertiary) cursor-pointer"
                    >
                      <Copy size={12} />
                      <span>Duplicate</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleCopyImage}
                    disabled={exportingImage}
                    className="flex items-center gap-2 w-full px-3 py-1.5 text-left text-(--color-text-primary) hover:bg-(--color-bg-tertiary) cursor-pointer disabled:opacity-50"
                  >
                    <ImageIcon size={12} className="text-sky-400" />
                    <span>Copy as Image</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadImage}
                    disabled={exportingImage}
                    className="flex items-center gap-2 w-full px-3 py-1.5 text-left text-(--color-text-primary) hover:bg-(--color-bg-tertiary) cursor-pointer disabled:opacity-50"
                  >
                    <Download size={12} className="text-(--color-text-secondary)" />
                    <span>Download PNG</span>
                  </button>
                  {pipSupported && !isMaximizedView && (
                    <button
                      type="button"
                      onClick={handleTogglePiP}
                      className="flex items-center gap-2 w-full px-3 py-1.5 text-left text-(--color-text-primary) hover:bg-(--color-bg-tertiary) cursor-pointer"
                    >
                      <PictureInPicture2 size={12} className="text-amber-400" />
                      <span>{isPiPOpen ? "Dock from PiP" : "Float in PiP"}</span>
                    </button>
                  )}

                  {!isMaximizedView && onResize && (
                    <div className="px-3 py-1.5 border-t border-b border-(--color-border)/60 my-1">
                      <div className="text-[10px] text-(--color-text-muted) mb-1">
                        Quick Width
                      </div>
                      <div className="grid grid-cols-4 gap-1">
                        {[1, 2, 3, 4].map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => {
                              onResize(widget.id, {
                                ...norm,
                                colSpan: c,
                                w: c * 3,
                              });
                              setMenuOpen(false);
                            }}
                            className={`py-0.5 rounded font-mono text-[11px] cursor-pointer ${
                              norm.colSpan === c
                                ? "bg-(--color-accent) text-white"
                                : "bg-(--color-bg-tertiary) text-(--color-text-secondary) hover:text-(--color-text-primary)"
                            }`}
                          >
                            {c === 1 ? "25%" : c === 2 ? "50%" : c === 3 ? "75%" : "100%"}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {!isMaximizedView && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onDelete(widget.id);
                      }}
                      className="flex items-center gap-2 w-full px-3 py-1.5 text-left text-(--color-error) hover:bg-(--color-error)/10 cursor-pointer"
                    >
                      <Trash2 size={12} />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <div
        className={`flex-1 min-w-0 min-h-0 flex flex-col ${
          widget.type === "form" ? "overflow-visible" : "overflow-hidden"
        }`}
      >
        {isPiPOpen ? (
          <div className="flex flex-col items-center justify-center h-full min-h-[100px] gap-2 rounded-lg border border-dashed border-(--color-border) bg-(--color-bg-primary)/60 text-xs text-(--color-text-muted) p-3 text-center">
            <PictureInPicture2 size={18} className="text-amber-400 opacity-85" />
            <span>Floating in Picture-in-Picture</span>
            <button
              type="button"
              onClick={closePiP}
              className="px-2.5 py-1 rounded-md border border-(--color-border) bg-(--color-bg-secondary) hover:bg-(--color-bg-tertiary) text-(--color-text-primary) font-medium cursor-pointer"
            >
              Bring Back
            </button>
          </div>
        ) : (
          renderContent()
        )}
      </div>

      {/* Live Resize Badge */}
      {resizeInfo && (
        <div className="pointer-events-none absolute bottom-6 right-3 z-30 px-2 py-0.5 rounded-md bg-(--color-accent) text-white font-mono text-[11px] shadow-lg">
          {isGridMode ? `${resizeInfo.w}/12 cols × ${resizeInfo.h}u` : `${resizeInfo.colSpan}/4 cols`}
        </div>
      )}

      {/* Declarative Pagination Bar */}
      {widget?.pagination && onPaginate && !isNonSqlWidget(widget) && (() => {
        const p = widget.pagination;
        const pType = p.type || "cursor";
        const pMode = p.mode || "replace";
        const isLoading = Boolean(runtimeState?.loading || runtimeState?.loadingMore);
        const curVal = parameters?.[p.param];
        const nextToken = p.nextParam ? parameters?.[p.nextParam] : parameters?.next_page_token;
        const prevToken = p.prevParam ? parameters?.[p.prevParam] : parameters?.prev_page_token;
        const hasPrev =
          pType === "cursor"
            ? Boolean(prevToken)
            : pType === "page"
            ? (Number(curVal) || Number(p.start ?? 1)) > Number(p.start ?? 1)
            : (Number(curVal) || 0) > 0;
        const hasNext =
          pType === "cursor" ? Boolean(nextToken) : runtimeState?.result?.hasMore !== false;
        const canFirst = pType === "cursor" ? Boolean(curVal) : hasPrev;
        const statusLabel =
          pType === "cursor"
            ? curVal
              ? `Cursor: ${String(curVal).slice(0, 10)}…`
              : "Page 1"
            : pType === "page"
            ? `Page ${Number(curVal) || Number(p.start ?? 1)}`
            : `Offset ${Number(curVal) || 0}`;

        if (pMode === "append") {
          return (
            <div className="flex items-center justify-center px-3 py-1.5 border-t border-(--color-border)/60 bg-(--color-bg-secondary)/60">
              <button
                type="button"
                disabled={isLoading || !hasNext}
                onClick={() => onPaginate(widget, "next")}
                className="px-3 py-1 text-[11px] rounded-md border border-(--color-border) bg-(--color-bg-primary) text-(--color-text-primary) hover:bg-(--color-bg-tertiary) disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                {isLoading ? "Loading…" : "Load More"}
              </button>
            </div>
          );
        }

        return (
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-t border-(--color-border)/60 bg-(--color-bg-secondary)/60 text-[11px]">
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={isLoading || !canFirst}
                onClick={() => onPaginate(widget, "first")}
                className="px-2 py-0.5 rounded border border-(--color-border) bg-(--color-bg-primary) text-(--color-text-primary) hover:bg-(--color-bg-tertiary) disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                First
              </button>
              <button
                type="button"
                disabled={isLoading || !hasPrev}
                onClick={() => onPaginate(widget, "prev")}
                className="px-2 py-0.5 rounded border border-(--color-border) bg-(--color-bg-primary) text-(--color-text-primary) hover:bg-(--color-bg-tertiary) disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                Prev
              </button>
            </div>
            <span className="text-(--color-text-muted) font-mono truncate">{statusLabel}</span>
            <button
              type="button"
              disabled={isLoading || !hasNext}
              onClick={() => onPaginate(widget, "next")}
              className="px-2.5 py-0.5 rounded border border-(--color-border) bg-(--color-bg-primary) text-(--color-text-primary) hover:bg-(--color-bg-tertiary) disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              {isLoading ? "Loading…" : "Next"}
            </button>
          </div>
        );
      })()}

      {/* Free-Style Edge & Corner Resize Handles (Edit Mode only) */}
      {isEditMode && !isMaximizedView && onResize && (
        <div data-no-capture="true">
          <div
            onPointerDown={startResize("x")}
            title="Drag right edge to resize width"
            className="hidden lg:block absolute top-3 bottom-4 right-0 w-2 cursor-ew-resize opacity-0 group-hover:opacity-100 hover:bg-(--color-accent)/30 rounded-r transition-opacity touch-none"
          />
          {isGridMode && (
            <div
              onPointerDown={startResize("y")}
              title="Drag bottom edge to resize height"
              className="hidden lg:block absolute left-3 right-4 bottom-0 h-2 cursor-ns-resize opacity-0 group-hover:opacity-100 hover:bg-(--color-accent)/30 rounded-b transition-opacity touch-none"
            />
          )}
          <div
            onPointerDown={startResize("xy")}
            title="Drag corner for free-style resize"
            className="hidden lg:flex absolute bottom-1 right-1 w-4 h-4 items-end justify-end cursor-nwse-resize opacity-60 group-hover:opacity-100 touch-none"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" className="text-(--color-accent)">
              <path d="M9 1L1 9M9 5L5 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </div>
        </div>
      )}

      {/* Subtle Export Feedback Toast */}
      {exportToast && (
        <div
          data-no-capture="true"
          className={`pointer-events-none absolute bottom-2.5 right-2.5 z-30 flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium shadow-lg ${
            exportToast.type === "error"
              ? "bg-(--color-bg-primary) border-(--color-error)/50 text-(--color-error)"
              : exportToast.type === "info"
              ? "bg-(--color-bg-primary) border-(--color-accent)/50 text-(--color-text-primary)"
              : "bg-(--color-bg-primary) border-(--color-success)/50 text-(--color-success)"
          }`}
        >
          {exportToast.type === "error" ? (
            <AlertCircle size={12} className="shrink-0" />
          ) : (
            <Check size={12} className="shrink-0" />
          )}
          <span className="truncate max-w-[220px]">{exportToast.message}</span>
        </div>
      )}

      {/* Right-Click Context Menu (Portal to avoid clipping) */}
      {contextMenu &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={contextMenuRef}
            data-no-capture="true"
            role="menu"
            style={{ top: contextMenu.y, left: contextMenu.x }}
            onContextMenu={(e) => e.preventDefault()}
            className="fixed z-[9999] w-52 rounded-xl border border-(--color-border) bg-(--color-bg-primary) shadow-2xl py-1 text-xs"
          >
            <button
              type="button"
              role="menuitem"
              onClick={handleCopyImage}
              disabled={exportingImage}
              className="flex items-center gap-2 w-full px-3 py-1.5 text-left text-(--color-text-primary) hover:bg-(--color-bg-tertiary) transition-colors cursor-pointer disabled:opacity-50"
            >
              {exportingImage ? (
                <Loader2 size={13} className="animate-spin text-(--color-accent) shrink-0" />
              ) : (
                <ImageIcon size={13} className="text-sky-400 shrink-0" />
              )}
              <span>Copy as Image</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={handleDownloadImage}
              disabled={exportingImage}
              className="flex items-center gap-2 w-full px-3 py-1.5 text-left text-(--color-text-primary) hover:bg-(--color-bg-tertiary) transition-colors cursor-pointer disabled:opacity-50"
            >
              <Download size={13} className="text-(--color-text-secondary) shrink-0" />
              <span>Download PNG</span>
            </button>
            {pipSupported && !isMaximizedView && (
              <button
                type="button"
                role="menuitem"
                onClick={handleTogglePiP}
                className="flex items-center gap-2 w-full px-3 py-1.5 text-left text-(--color-text-primary) hover:bg-(--color-bg-tertiary) transition-colors cursor-pointer"
              >
                <PictureInPicture2 size={13} className="text-amber-400 shrink-0" />
                <span>{isPiPOpen ? "Dock from PiP" : "Float in PiP"}</span>
              </button>
            )}
            {(onCopyDashboardImage || onDownloadDashboardImage) && (
              <>
                <div className="my-1 border-t border-(--color-border)/70" />
                {onCopyDashboardImage && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setContextMenu(null);
                      onCopyDashboardImage();
                    }}
                    className="flex items-center gap-2 w-full px-3 py-1.5 text-left text-(--color-text-primary) hover:bg-(--color-bg-tertiary) transition-colors cursor-pointer"
                  >
                    <ImageIcon size={13} className="text-emerald-400 shrink-0" />
                    <span>Copy Full Dashboard</span>
                  </button>
                )}
                {onDownloadDashboardImage && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setContextMenu(null);
                      onDownloadDashboardImage();
                    }}
                    className="flex items-center gap-2 w-full px-3 py-1.5 text-left text-(--color-text-primary) hover:bg-(--color-bg-tertiary) transition-colors cursor-pointer"
                  >
                    <Download size={13} className="text-(--color-text-secondary) shrink-0" />
                    <span>Download Dashboard PNG</span>
                  </button>
                )}
              </>
            )}
          </div>,
          document.body
        )}

      {/* Document Picture-in-Picture Floating Window Portal */}
      {isPiPOpen &&
        pipWindow &&
        !pipWindow.closed &&
        createPortal(
          <div className="flex flex-col h-screen w-screen bg-(--color-bg-secondary) text-(--color-text-primary) overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-(--color-border)/70 bg-(--color-bg-primary) shrink-0">
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <PictureInPicture2 size={13} className="text-amber-400 shrink-0" />
                <span className="text-xs font-semibold truncate">
                  {widget.title || "Untitled Panel"}
                </span>
                {loading && <Loader2 size={11} className="animate-spin text-(--color-accent) shrink-0" />}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setAutoPiP(!autoPiP)}
                  title="Auto-PiP: automatically dock when returning to dashboard and attempt auto-reopen for this widget when leaving (Chromium user-gesture rules apply)"
                  className={`px-1.5 py-0.5 rounded border text-[10px] font-medium cursor-pointer transition-colors ${
                    autoPiP
                      ? "bg-amber-500/20 border-amber-500/40 text-amber-300"
                      : "border-(--color-border) bg-(--color-bg-secondary) text-(--color-text-muted) hover:text-(--color-text-primary)"
                  }`}
                >
                  Auto
                </button>
                {!isNonSqlWidget(widget) && onRefresh && (
                  <button
                    type="button"
                    onClick={() => onRefresh(widget)}
                    disabled={loading}
                    title="Refresh Panel"
                    className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) hover:text-(--color-text-primary) cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={closePiP}
                  title="Dock back to dashboard"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-(--color-border) bg-(--color-bg-secondary) hover:bg-(--color-bg-tertiary) text-[11px] text-(--color-text-primary) cursor-pointer"
                >
                  <Minimize2 size={11} />
                  <span>Dock</span>
                </button>
              </div>
            </div>
            <div
              className={`flex-1 min-w-0 min-h-0 flex flex-col p-3 ${
                widget.type === "form" ? "overflow-visible" : "overflow-hidden"
              }`}
            >
              {renderContent()}
            </div>
          </div>,
          pipWindow.document.body
        )}
    </div>
  );
}
