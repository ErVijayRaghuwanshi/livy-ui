import { useState, useMemo, useEffect, useRef } from "react";
import {
  GitBranch,
  Search,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Database,
  Layers,
  LayoutDashboard,
  ExternalLink,
  Copy,
  Check,
  WrapText,
} from "lucide-react";
import Editor from "@monaco-editor/react";
import { buildDashboardLineageGraph, parseWidgetLineage } from "../../utils/lineageParser";
import { useSchema } from "../../context/SchemaContext";
import {
  ensureStandaloneSqlProviders,
  setSqlDialectOverride,
} from "../../utils/sqlLanguageProviders";

function computeConnectedSet(selectedId, edges) {
  if (!selectedId) return new Set();
  const connected = new Set([selectedId]);

  const up = new Set([selectedId]);
  let changed = true;
  while (changed) {
    changed = false;
    edges.forEach((e) => {
      if (up.has(e.to) && !up.has(e.from)) {
        up.add(e.from);
        connected.add(e.from);
        changed = true;
      }
    });
  }

  const down = new Set([selectedId]);
  changed = true;
  while (changed) {
    changed = false;
    edges.forEach((e) => {
      if (down.has(e.from) && !down.has(e.to)) {
        down.add(e.to);
        connected.add(e.to);
        changed = true;
      }
    });
  }

  return connected;
}

const NODE_ACCENT = {
  table: "#10b981",
  cte: "#f59e0b",
  widget: "#6366f1",
};

export default function DataLineageView({
  dashboardModel,
  initialSelectedWidgetId = null,
  onJumpToWidget,
}) {
  const { tables, columns } = useSchema();
  const [selectedNodeId, setSelectedNodeId] = useState(
    initialSelectedWidgetId ? `widget:${initialSelectedWidgetId}` : null
  );
  const [searchTerm, setSearchTerm] = useState("");
  const [zoom, setZoom] = useState(1);
  const [sqlWordWrap, setSqlWordWrap] = useState(false);

  const canvasRef = useRef(null);
  const dragRef = useRef({ active: false, startX: 0, startY: 0, scrollLeft: 0, scrollTop: 0, moved: false });

  useEffect(() => {
    if (initialSelectedWidgetId) {
      setSelectedNodeId(`widget:${initialSelectedWidgetId}`);
    }
  }, [initialSelectedWidgetId]);

  const graph = useMemo(
    () =>
      buildDashboardLineageGraph(dashboardModel, {
        tablesByDb: tables || {},
        columnsByKey: columns || {},
        skipValidation: true,
      }),
    [dashboardModel, tables, columns]
  );

  const [parseErrorsById, setParseErrorsById] = useState({});

  // Run SQL syntax validation asynchronously one widget per tick so initial render is instant
  useEffect(() => {
    let cancelled = false;
    setParseErrorsById({});
    const widgets = Array.isArray(dashboardModel?.widgets) ? dashboardModel.widgets : [];
    const defaultDb = dashboardModel?.compute?.database || "";
    const defaultEng = dashboardModel?.compute?.engine || "";
    let idx = 0;

    const step = () => {
      if (cancelled || idx >= widgets.length) return;
      const w = widgets[idx++];
      if (w && w.type !== "markdown" && w.type !== "file_upload" && w.sql?.trim()) {
        const res = parseWidgetLineage(w, defaultDb, defaultEng, { skipValidation: false });
        if (!cancelled && res?.parseError) {
          setParseErrorsById((prev) => ({
            ...prev,
            [`widget:${w.id}`]: res.parseError,
          }));
        }
      }
      if (!cancelled && idx < widgets.length) {
        setTimeout(step, 0);
      }
    };

    const timer = setTimeout(step, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [dashboardModel]);

  const positioned = useMemo(() => {
    const colX = [24, 300, 576];
    const nodeW = 210;
    const nodeH = 58;
    const rowGap = 20;

    const layers = [[], [], []];
    graph.nodes.forEach((n) => {
      const l = Math.min(2, Math.max(0, n.layer || 0));
      layers[l].push(n);
    });

    const coords = new Map();
    let maxHeight = 280;

    layers.forEach((layerNodes, layerIdx) => {
      const totalH = layerNodes.length * (nodeH + rowGap);
      if (totalH + 60 > maxHeight) maxHeight = totalH + 60;
      layerNodes.forEach((n, idx) => {
        const asyncErr = parseErrorsById[n.id];
        coords.set(n.id, {
          ...n,
          ...(asyncErr !== undefined ? { parseError: asyncErr } : {}),
          x: colX[layerIdx],
          y: 36 + idx * (nodeH + rowGap),
          w: nodeW,
          h: nodeH,
        });
      });
    });

    return {
      nodes: Array.from(coords.values()),
      coords,
      width: 820,
      height: maxHeight,
    };
  }, [graph, parseErrorsById]);

  const connectedSet = useMemo(
    () => computeConnectedSet(selectedNodeId, graph.edges),
    [selectedNodeId, graph.edges]
  );

  const selectedNode = selectedNodeId ? positioned.coords.get(selectedNodeId) : null;

  useEffect(() => {
    const dashEngine = dashboardModel?.compute?.engine;
    const sub = String(selectedNode?.subtitle || "").toLowerCase();
    const dialect = sub.includes("duckdb")
      ? "duckdb"
      : sub.includes("doris")
      ? "doris"
      : dashEngine && dashEngine !== "auto"
      ? dashEngine
      : "duckdb";
    setSqlDialectOverride(dialect);
    return () => setSqlDialectOverride(null);
  }, [selectedNode, dashboardModel?.compute?.engine]);
  const queryLower = searchTerm.trim().toLowerCase();

  const handlePointerDown = (e) => {
    if (!canvasRef.current) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: canvasRef.current.scrollLeft,
      scrollTop: canvasRef.current.scrollTop,
      moved: false,
    };
  };

  const handlePointerMove = (e) => {
    if (!dragRef.current.active || !canvasRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      dragRef.current.moved = true;
    }
    canvasRef.current.scrollLeft = dragRef.current.scrollLeft - dx;
    canvasRef.current.scrollTop = dragRef.current.scrollTop - dy;
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 gap-3">
      {/* Toolbar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-3 text-xs">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5 font-semibold text-(--color-text-primary)">
            <GitBranch size={14} className="text-indigo-400" />
            <span>SQL AST Data Lineage</span>
          </div>
          <div className="flex items-center gap-2 text-(--color-text-muted)">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              {graph.stats.tableCount} Tables
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              {graph.stats.cteCount} CTEs
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-indigo-500" />
              {graph.stats.widgetCount} Widgets
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-(--color-text-muted)" />
            <input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter nodes…"
              className="pl-7 pr-2.5 py-1 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-primary) w-40"
            />
          </div>
          <div className="flex items-center gap-1 border border-(--color-border) rounded-lg bg-(--color-bg-primary) p-0.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
              className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) cursor-pointer"
              title="Zoom Out"
            >
              <ZoomOut size={13} />
            </button>
            <span className="px-1.5 font-mono text-[11px] text-(--color-text-secondary)">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.6, +(z + 0.15).toFixed(2)))}
              className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) cursor-pointer"
              title="Zoom In"
            >
              <ZoomIn size={13} />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setSelectedNodeId(null);
                if (canvasRef.current) {
                  canvasRef.current.scrollLeft = 0;
                  canvasRef.current.scrollTop = 0;
                }
              }}
              className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) cursor-pointer"
              title="Fit / Reset View"
            >
              <RotateCcw size={13} />
            </button>
          </div>
        </div>
      </div>

      {/* Main DAG + Inspector (independent scroll containers on desktop) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 flex-1 min-h-0">
        <div
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          className="lg:col-span-2 rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-3 overflow-auto min-h-[340px] lg:min-h-0 h-full cursor-grab active:cursor-grabbing"
        >
          {positioned.nodes.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-64 text-xs text-(--color-text-muted) gap-1">
              <GitBranch size={24} className="opacity-40" />
              <span>Add SQL widgets to this dashboard to visualize data lineage.</span>
            </div>
          ) : (
            <svg
              viewBox={`0 0 ${positioned.width} ${positioned.height}`}
              style={{ width: `${Math.round(positioned.width * zoom)}px`, minWidth: "100%" }}
              className="h-auto select-none"
            >
              <defs>
                <marker
                  id="lineage-arrow"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--color-border)" />
                </marker>
                <marker
                  id="lineage-arrow-active"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--color-accent)" />
                </marker>
              </defs>

              {/* Layer Headers */}
              <text x="24" y="18" fontSize="11" fontWeight="600" fill="var(--color-text-muted)">
                SOURCE TABLES
              </text>
              <text x="300" y="18" fontSize="11" fontWeight="600" fill="var(--color-text-muted)">
                CTEs / TRANSFORMS
              </text>
              <text x="576" y="18" fontSize="11" fontWeight="600" fill="var(--color-text-muted)">
                DASHBOARD WIDGETS
              </text>

              {/* Edges with directional arrowheads */}
              {graph.edges.map((edge, idx) => {
                const a = positioned.coords.get(edge.from);
                const b = positioned.coords.get(edge.to);
                if (!a || !b) return null;
                const x1 = a.x + a.w;
                const y1 = a.y + a.h / 2;
                const x2 = b.x - 4;
                const y2 = b.y + b.h / 2;
                const mx = (x1 + x2) / 2;
                const isHighlighted =
                  !selectedNodeId || (connectedSet.has(edge.from) && connectedSet.has(edge.to));
                const useAccent = Boolean(selectedNodeId && isHighlighted);
                return (
                  <path
                    key={idx}
                    d={`M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`}
                    fill="none"
                    stroke={useAccent ? "var(--color-accent)" : "var(--color-border)"}
                    strokeWidth={useAccent ? 2.4 : 1.5}
                    opacity={isHighlighted ? 1 : 0.25}
                    markerEnd={`url(#${useAccent ? "lineage-arrow-active" : "lineage-arrow"})`}
                  />
                );
              })}

              {/* Nodes */}
              {positioned.nodes.map((node) => {
                const isSelected = selectedNodeId === node.id;
                const isConnected = !selectedNodeId || connectedSet.has(node.id);
                const matchesSearch =
                  !queryLower || node.title.toLowerCase().includes(queryLower);
                const opacity = isConnected && matchesSearch ? 1 : 0.28;
                const strokeColor = isSelected
                  ? "var(--color-accent)"
                  : node.parseError
                  ? "var(--color-error)"
                  : "var(--color-border)";
                const barColor = NODE_ACCENT[node.kind] || "var(--color-accent)";

                const shortTitle =
                  node.title.length > 23 ? `${node.title.slice(0, 22)}…` : node.title;
                const shortSub =
                  node.subtitle.length > 25 ? `${node.subtitle.slice(0, 24)}…` : node.subtitle;

                return (
                  <g
                    key={node.id}
                    onClick={() => {
                      if (dragRef.current.moved) return;
                      setSelectedNodeId((prev) => (prev === node.id ? null : node.id));
                    }}
                    className="cursor-pointer"
                    opacity={opacity}
                  >
                    <rect
                      x={node.x}
                      y={node.y}
                      width={node.w}
                      height={node.h}
                      rx={10}
                      fill="var(--color-bg-primary)"
                      stroke={strokeColor}
                      strokeWidth={isSelected ? 2 : 1}
                    />
                    <rect
                      x={node.x}
                      y={node.y + 8}
                      width={4}
                      height={node.h - 16}
                      rx={2}
                      fill={barColor}
                    />
                    <text
                      x={node.x + 14}
                      y={node.y + 22}
                      fontSize="12"
                      fontWeight="600"
                      fill="var(--color-text-primary)"
                    >
                      {shortTitle}
                    </text>
                    <text
                      x={node.x + 14}
                      y={node.y + 42}
                      fontSize="11"
                      fill="var(--color-text-muted)"
                    >
                      {shortSub}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        {/* Lineage Inspector */}
        <div className="rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-4 space-y-3 overflow-y-auto min-h-[300px] lg:min-h-0 h-full">
          <div className="flex items-center justify-between border-b border-(--color-border) pb-2">
            <h3 className="text-sm font-semibold text-(--color-text-primary)">
              Lineage Inspector
            </h3>
            {selectedNode && (
              <button
                type="button"
                onClick={() => setSelectedNodeId(null)}
                className="text-xs text-(--color-accent) hover:underline cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          {!selectedNode ? (
            <p className="text-xs text-(--color-text-muted) leading-relaxed">
              Click any table, CTE, or widget node in the DAG to highlight its upstream sources and downstream dependents, inspect SQL definitions, and view column-level projections.
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="flex items-start gap-2">
                {selectedNode.kind === "table" ? (
                  <Database size={15} className="text-emerald-400 shrink-0 mt-0.5" />
                ) : selectedNode.kind === "cte" ? (
                  <Layers size={15} className="text-amber-400 shrink-0 mt-0.5" />
                ) : (
                  <LayoutDashboard size={15} className="text-indigo-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-sm text-(--color-text-primary) break-all">
                    {selectedNode.title}
                  </div>
                  <div className="text-(--color-text-muted) flex items-center gap-1.5 mt-0.5">
                    <span>{selectedNode.subtitle}</span>
                    {selectedNode.kind === "table" && selectedNode.verified && (
                      <CheckCircle2 size={12} className="text-(--color-success)" />
                    )}
                  </div>
                </div>
              </div>

              {selectedNode.kind === "widget" && onJumpToWidget && (
                <button
                  type="button"
                  onClick={() =>
                    onJumpToWidget(selectedNode.id.replace(/^widget:/, ""))
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-(--color-accent)/15 text-(--color-accent) hover:bg-(--color-accent)/25 font-medium cursor-pointer"
                >
                  <ExternalLink size={12} />
                  Edit Widget in BI Canvas
                </button>
              )}

              {selectedNode.parseError && (
                <div className="flex items-start gap-1.5 p-2 rounded-lg bg-(--color-error)/10 border border-(--color-error)/30 text-(--color-error)">
                  <AlertTriangle size={13} className="shrink-0 mt-0.5" />
                  <span>{selectedNode.parseError}</span>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-medium text-(--color-text-secondary)">
                    SQL / Definition
                  </span>
                  {selectedNode.sql && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setSqlWordWrap((v) => !v)}
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] cursor-pointer transition-colors ${
                          sqlWordWrap
                            ? "bg-(--color-accent)/15 border-(--color-accent)/40 text-(--color-accent)"
                            : "bg-(--color-bg-primary) border-(--color-border) text-(--color-text-secondary) hover:bg-(--color-bg-tertiary)"
                        }`}
                        title={sqlWordWrap ? "Disable word wrap (enable horizontal scroll)" : "Enable word wrap"}
                      >
                        <WrapText size={10} />
                        Wrap
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(selectedNode.sql);
                        }}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-(--color-border) bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) text-[10px] text-(--color-text-secondary) cursor-pointer"
                        title="Copy SQL"
                      >
                        <Copy size={10} />
                        Copy
                      </button>
                    </div>
                  )}
                </div>
                {selectedNode.sql ? (
                  <div
                    style={{
                      height: `${Math.max(
                        100,
                        selectedNode.sql.split("\n").length * 18 + 24
                      )}px`,
                    }}
                    className="rounded-lg border border-(--color-border) overflow-hidden bg-(--color-bg-primary)"
                  >
                    <Editor
                      height="100%"
                      language="sql"
                      theme={
                        typeof document !== "undefined" &&
                        document.documentElement.classList.contains("light")
                          ? "light"
                          : "vs-dark"
                      }
                      value={selectedNode.sql}
                      onMount={(_editor, monaco) => {
                        ensureStandaloneSqlProviders(monaco);
                      }}
                      options={{
                        readOnly: true,
                        minimap: { enabled: false },
                        fontSize: 11,
                        lineHeight: 18,
                        lineNumbers: "on",
                        lineNumbersMinChars: 3,
                        wordWrap: sqlWordWrap ? "on" : "off",
                        scrollbar: {
                          horizontal: "auto",
                          vertical: "hidden",
                          alwaysConsumeMouseWheel: false,
                          horizontalScrollbarSize: 8,
                        },
                        folding: true,
                        scrollBeyondLastLine: false,
                        automaticLayout: true,
                        renderLineHighlight: "none",
                        overviewRulerLanes: 0,
                      }}
                    />
                  </div>
                ) : (
                  <div className="p-2.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) font-mono text-[11px] text-(--color-text-muted)">
                    —
                  </div>
                )}
              </div>

              <div>
                <div className="font-medium text-(--color-text-secondary) mb-1.5">
                  {selectedNode.kind === "table" ? "Catalog Columns" : "Projected Columns"} (
                  {selectedNode.projections?.length || 0})
                </div>
                {!selectedNode.projections || selectedNode.projections.length === 0 ? (
                  <div className="text-(--color-text-muted)">No columns extracted.</div>
                ) : (
                  <div className="space-y-1">
                    {selectedNode.projections.map((p, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-(--color-bg-primary) border border-(--color-border)/60 font-mono text-[11px]"
                      >
                        <span className="text-(--color-text-primary) truncate">{p.alias}</span>
                        <span className="text-(--color-text-muted) truncate max-w-[140px]">
                          {p.expression}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
