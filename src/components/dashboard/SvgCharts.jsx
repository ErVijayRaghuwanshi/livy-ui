import { useMemo, useState, useCallback, useRef, useEffect } from "react";
import {
  useSharedWidgetState,
  getSharedWidgetValue,
  setSharedWidgetValue,
} from "../../hooks/useWidgetSharedState";
import EChartBox, { ECHART_PALETTE } from "./EChartBox";
import GeoMapManagerModal from "./GeoMapManagerModal";
import TileGeoMap from "./TileGeoMap";
import {
  listInstalledMaps,
  ensureMapRegistered,
  getGeoJsonMap,
  installPresetMap,
} from "../../utils/geoMapRegistry";

import { getGlobalDashboardSettings } from "../../utils/dashboardSettings";
import { resolveActiveChartTheme, getThemePalette } from "../../utils/chartThemes";

const CHART_PALETTE = ECHART_PALETTE;

function useGlobalChartPalette() {
  const [palette, setPalette] = useState(() => {
    const s = getGlobalDashboardSettings();
    return getThemePalette(resolveActiveChartTheme(s.activeChartTheme, s.customChartThemes));
  });
  useEffect(() => {
    const onSettingsChanged = (e) => {
      const s = e?.detail || getGlobalDashboardSettings();
      setPalette(getThemePalette(resolveActiveChartTheme(s.activeChartTheme, s.customChartThemes)));
    };
    window.addEventListener("livy-dashboard-settings-changed", onSettingsChanged);
    return () => window.removeEventListener("livy-dashboard-settings-changed", onSettingsChanged);
  }, []);
  return palette;
}

function formatNumber(val) {
  if (val === null || val === undefined || val === "") return "—";
  const num = Number(val);
  if (Number.isNaN(num)) return String(val);
  if (Math.abs(num) >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
  if (Math.abs(num) >= 1_000) return num.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return Number.isInteger(num) ? String(num) : num.toFixed(2);
}

function formatAxisLabel(raw) {
  const s = String(raw ?? "");
  const dateMatch = /^\d{4}-(\d{2}-\d{2})(?:[T\s].*)?$/.exec(s);
  if (dateMatch) return dateMatch[1];
  return s.length > 14 ? `${s.slice(0, 13)}…` : s;
}

export function KpiCard({ data, mapping = {} }) {
  const rows = data?.rows || [];
  const fields = data?.fields || [];
  const firstRow = rows[0] || {};
  const valueKey = mapping.valueField || fields[0]?.name || Object.keys(firstRow)[0];
  const deltaKey = mapping.deltaField || fields[1]?.name;

  const rawValue = valueKey ? firstRow[valueKey] : null;
  const deltaValue = deltaKey ? firstRow[deltaKey] : null;
  const isNegative = typeof deltaValue === "string" && deltaValue.trim().startsWith("-");

  const sparkPoints = useMemo(() => {
    if (rows.length < 2 || !valueKey) return "";
    const vals = rows.slice(0, 20).map((r) => Number(r[valueKey]) || 0);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || 1;
    const w = 72;
    const h = 28;
    return vals
      .map((v, i) => {
        const x = 2 + (i / (vals.length - 1)) * (w - 4);
        const y = h - 4 - ((v - min) / span) * (h - 8);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  }, [rows, valueKey]);

  return (
    <div className="flex items-center justify-between h-full py-0.5 gap-3 min-w-0">
      <div className="flex flex-col justify-center gap-0.5 min-w-0">
        <div className="text-3xl sm:text-4xl font-semibold tracking-tight text-(--color-text-primary) tabular-nums truncate leading-tight">
          {formatNumber(rawValue)}
        </div>
        {deltaValue !== null && deltaValue !== undefined && String(deltaValue).trim() !== "" && (
          <div
            className={`text-xs font-medium ${
              isNegative ? "text-(--color-error)" : "text-(--color-success)"
            }`}
          >
            {String(deltaValue)}
          </div>
        )}
      </div>

      {sparkPoints && (
        <svg width="72" height="28" viewBox="0 0 72 28" className="shrink-0">
          <polyline
            fill="none"
            stroke="var(--color-accent)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={sparkPoints}
          />
        </svg>
      )}
    </div>
  );
}

const STAT_SIZE_CLASSES = {
  sm: "text-xl sm:text-2xl",
  md: "text-2xl sm:text-3xl",
  lg: "text-3xl sm:text-4xl",
  xl: "text-4xl sm:text-[42px]",
  "2xl": "text-5xl sm:text-[52px]",
};

const STAT_COLORS = {
  default: {
    text: "text-(--color-text-primary)",
    bg: "",
    stroke: "var(--color-accent)",
  },
  emerald: {
    text: "text-emerald-400",
    bg: "bg-emerald-500/12 border border-emerald-500/30",
    stroke: "#34d399",
  },
  amber: {
    text: "text-amber-400",
    bg: "bg-amber-500/12 border border-amber-500/30",
    stroke: "#fbbf24",
  },
  rose: {
    text: "text-rose-400",
    bg: "bg-rose-500/12 border border-rose-500/30",
    stroke: "#fb7185",
  },
  blue: {
    text: "text-sky-400",
    bg: "bg-sky-500/12 border border-sky-500/30",
    stroke: "#38bdf8",
  },
  indigo: {
    text: "text-indigo-400",
    bg: "bg-indigo-500/12 border border-indigo-500/30",
    stroke: "#818cf8",
  },
};

export function StatCard({ data, mapping = {} }) {
  const rows = data?.rows || [];
  const fields = data?.fields || [];
  const firstRow = rows[0] || {};
  const valueKey = mapping.valueField || fields[0]?.name || Object.keys(firstRow)[0];
  const deltaKey = mapping.deltaField || fields[1]?.name;

  const rawValue = valueKey ? firstRow[valueKey] : null;
  const numericVal = rawValue !== null && rawValue !== undefined && rawValue !== "" ? Number(rawValue) : NaN;
  const deltaValue = deltaKey ? firstRow[deltaKey] : null;
  const isNegative = typeof deltaValue === "string" && deltaValue.trim().startsWith("-");

  const valueSize = mapping.valueSize || "xl";
  const align = mapping.align || "left";
  const colorMode = mapping.colorMode === "background" ? "background" : "value";
  const prefix = mapping.prefix || "";
  const suffix = mapping.suffix || "";

  const activeColorKey = useMemo(() => {
    const base = mapping.baseColor && STAT_COLORS[mapping.baseColor] ? mapping.baseColor : "default";
    const list = Array.isArray(mapping.thresholds) ? mapping.thresholds : [];
    if (Number.isNaN(numericVal) || list.length === 0) return base;
    const sorted = [...list]
      .filter((t) => t && t.value !== "" && t.value !== null && t.value !== undefined && Number.isFinite(Number(t.value)))
      .sort((a, b) => Number(b.value) - Number(a.value));
    for (const t of sorted) {
      if (numericVal >= Number(t.value)) {
        return STAT_COLORS[t.color] ? t.color : base;
      }
    }
    return base;
  }, [numericVal, mapping.baseColor, mapping.thresholds]);

  const palette = STAT_COLORS[activeColorKey] || STAT_COLORS.default;
  const sizeClass = STAT_SIZE_CLASSES[valueSize] || STAT_SIZE_CLASSES.xl;
  const alignClass =
    align === "center"
      ? "items-center text-center justify-center"
      : align === "right"
      ? "items-end text-right justify-end"
      : "items-start text-left justify-start";

  const sparkPoints = useMemo(() => {
    if (rows.length < 2 || !valueKey) return "";
    const vals = rows.slice(0, 20).map((r) => Number(r[valueKey]) || 0);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || 1;
    const w = 72;
    const h = 28;
    return vals
      .map((v, i) => {
        const x = 2 + (i / (vals.length - 1)) * (w - 4);
        const y = h - 4 - ((v - min) / span) * (h - 8);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  }, [rows, valueKey]);

  return (
    <div
      className={`flex items-center justify-between h-full gap-3 min-w-0 rounded-lg transition-colors ${
        colorMode === "background" && palette.bg ? `${palette.bg} px-3 py-1.5` : "py-0.5"
      }`}
    >
      <div className={`flex flex-col justify-center gap-0.5 min-w-0 flex-1 ${alignClass}`}>
        <div className={`flex items-baseline gap-1.5 min-w-0 max-w-full ${align === "center" ? "justify-center" : align === "right" ? "justify-end" : ""}`}>
          {prefix && (
            <span className="text-sm font-medium text-(--color-text-muted) shrink-0">{prefix}</span>
          )}
          <span className={`${sizeClass} font-bold tracking-tight tabular-nums truncate leading-none ${palette.text}`}>
            {formatNumber(rawValue)}
          </span>
          {suffix && (
            <span className="text-xs sm:text-sm font-medium text-(--color-text-muted) shrink-0">{suffix}</span>
          )}
        </div>
        {deltaValue !== null && deltaValue !== undefined && String(deltaValue).trim() !== "" && (
          <div
            className={`text-xs font-medium ${
              isNegative ? "text-(--color-error)" : "text-(--color-success)"
            }`}
          >
            {String(deltaValue)}
          </div>
        )}
      </div>

      {sparkPoints && (
        <svg width="72" height="28" viewBox="0 0 72 28" className="shrink-0">
          <polyline
            fill="none"
            stroke={palette.stroke}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={sparkPoints}
          />
        </svg>
      )}
    </div>
  );
}

export function BarChart({ data, mapping = {}, stacked = false, zoomPaused = false, activeFilter = null, onSelectFilter }) {
  const rows = data?.rows || [];
  const fields = data?.fields || [];
  const xKey = mapping.xField || fields[0]?.name || "";
  const yKeys = useMemo(
    () =>
      Array.isArray(mapping.yFields) && mapping.yFields.length > 0
        ? mapping.yFields
        : [fields[1]?.name || fields[0]?.name || ""],
    [mapping.yFields, fields]
  );

  const items = useMemo(() => rows.slice(0, 30), [rows]);

  const getOption = useCallback(
    (tokens) => {
      const categories = items.map((r) => String(r[xKey] ?? ""));
      const seriesMaxes = yKeys.map((yk) =>
        Math.max(1, ...items.map((r) => Math.max(0, Number(r[yk]) || 0)))
      );
      const useDualAxis =
        !stacked &&
        yKeys.length === 2 &&
        Math.max(seriesMaxes[0], seriesMaxes[1]) /
          Math.max(1, Math.min(seriesMaxes[0], seriesMaxes[1])) >=
          5;

      return {
        tooltip: {
          trigger: "axis",
          axisPointer: { type: "shadow" },
          backgroundColor: tokens.bgPrimary,
          borderColor: tokens.border,
          textStyle: { color: tokens.textPrimary, fontSize: 11 },
        },
        legend:
          yKeys.length > 1
            ? {
                bottom: 0,
                textStyle: { color: tokens.textMuted, fontSize: 11 },
                itemWidth: 10,
                itemHeight: 10,
              }
            : undefined,
        grid: {
          top: 12,
          left: 44,
          right: useDualAxis ? 44 : 12,
          bottom:
            yKeys.length > 1
              ? categories.length > 8
                ? 58
                : 42
              : categories.length > 8
              ? 44
              : 28,
        },
        dataZoom:
          items.length > 6
            ? [{ type: "inside", xAxisIndex: 0, zoomOnMouseWheel: true, moveOnMouseMove: true }]
            : undefined,
        xAxis: {
          type: "category",
          data: categories,
          axisLine: { lineStyle: { color: tokens.border } },
          axisLabel: {
            color: tokens.textMuted,
            fontSize: 10,
            formatter: (v) => formatAxisLabel(v),
            rotate: categories.length > 8 ? 25 : 0,
          },
        },
        yAxis: useDualAxis
          ? [
              {
                type: "value",
                splitLine: { lineStyle: { color: tokens.border, type: "dashed" } },
                axisLabel: { color: tokens.textMuted, fontSize: 10, formatter: formatNumber },
              },
              {
                type: "value",
                splitLine: { show: false },
                axisLabel: { color: tokens.textMuted, fontSize: 10, formatter: formatNumber },
              },
            ]
          : {
              type: "value",
              splitLine: { lineStyle: { color: tokens.border, type: "dashed" } },
              axisLabel: { color: tokens.textMuted, fontSize: 10, formatter: formatNumber },
            },
        series: yKeys.map((yk, sIdx) => ({
          name: yk,
          type: "bar",
          stack: stacked ? "total" : undefined,
          yAxisIndex: useDualAxis ? sIdx : 0,
          barMaxWidth: 34,
          itemStyle: { borderRadius: stacked ? (sIdx === yKeys.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]) : [4, 4, 0, 0] },
          data: items.map((r) => {
            const val = Number(r[yk]) || 0;
            const label = String(r[xKey] ?? "");
            const dimmed =
              activeFilter &&
              activeFilter.field === xKey &&
              String(activeFilter.value) !== label;
            return {
              value: val,
              itemStyle: { opacity: dimmed ? 0.25 : 0.92 },
            };
          }),
        })),
      };
    },
    [items, xKey, yKeys, activeFilter]
  );

  if (items.length === 0 || !xKey || !yKeys[0]) {
    return (
      <div className="flex items-center justify-center h-full min-h-[120px] text-xs text-(--color-text-muted)">
        No data rows to display
      </div>
    );
  }

  return (
    <EChartBox
      getOption={getOption}
      zoomPaused={zoomPaused}
      onPointClick={(params) => {
        if (params?.name !== undefined) onSelectFilter?.(xKey, params.name);
      }}
    />
  );
}

export function LineAreaChart({ data, mapping = {}, area = false, zoomPaused = false, activeFilter = null, onSelectFilter }) {
  const rows = data?.rows || [];
  const fields = data?.fields || [];
  const xKey = mapping.xField || fields[0]?.name || "";
  const yKeys = useMemo(
    () =>
      Array.isArray(mapping.yFields) && mapping.yFields.length > 0
        ? mapping.yFields
        : [fields[1]?.name || fields[0]?.name || ""],
    [mapping.yFields, fields]
  );

  const items = useMemo(() => rows.slice(0, 200), [rows]);

  const getOption = useCallback(
    (tokens) => {
      const categories = items.map((r) => String(r[xKey] ?? ""));
      return {
        tooltip: {
          trigger: "axis",
          backgroundColor: tokens.bgPrimary,
          borderColor: tokens.border,
          textStyle: { color: tokens.textPrimary, fontSize: 11 },
        },
        legend:
          yKeys.length > 1
            ? {
                bottom: 0,
                textStyle: { color: tokens.textMuted, fontSize: 11 },
                itemWidth: 10,
                itemHeight: 10,
              }
            : undefined,
        grid: {
          top: 12,
          left: 44,
          right: 14,
          bottom: yKeys.length > 1 ? 42 : 24,
        },
        dataZoom:
          items.length > 5
            ? [{ type: "inside", xAxisIndex: 0, zoomOnMouseWheel: true, moveOnMouseMove: true, throttle: 50 }]
            : undefined,
        xAxis: {
          type: "category",
          boundaryGap: false,
          data: categories,
          axisLine: { lineStyle: { color: tokens.border } },
          axisLabel: {
            color: tokens.textMuted,
            fontSize: 10,
            formatter: (v) => formatAxisLabel(v),
          },
        },
        yAxis: {
          type: "value",
          splitLine: { lineStyle: { color: tokens.border, type: "dashed" } },
          axisLabel: { color: tokens.textMuted, fontSize: 10, formatter: formatNumber },
        },
        series: yKeys.map((yk, sIdx) => ({
          name: yk,
          type: "line",
          smooth: 0.25,
          symbolSize: 5,
          lineStyle: { width: 2 },
          areaStyle: area ? { opacity: 0.16 } : undefined,
          data: items.map((r) => ({
            value: Number(r[yk]) || 0,
            itemStyle:
              activeFilter &&
              activeFilter.field === xKey &&
              String(activeFilter.value) !== String(r[xKey] ?? "")
                ? { opacity: 0.25 }
                : undefined,
          })),
        })),
      };
    },
    [items, xKey, yKeys, area, activeFilter]
  );

  if (items.length === 0 || !xKey || !yKeys[0]) {
    return (
      <div className="flex items-center justify-center h-full min-h-[120px] text-xs text-(--color-text-muted)">
        No data rows to display
      </div>
    );
  }

  return (
    <EChartBox
      getOption={getOption}
      zoomPaused={zoomPaused}
      onPointClick={(params) => {
        if (params?.name !== undefined) onSelectFilter?.(xKey, params.name);
      }}
    />
  );
}

export function PieDonutChart({ data, mapping = {}, activeFilter = null, onSelectFilter }) {
  const rows = data?.rows || [];
  const fields = data?.fields || [];
  const xKey = mapping.xField || fields[0]?.name || "";
  const yKey =
    (Array.isArray(mapping.yFields) && mapping.yFields[0]) ||
    fields[1]?.name ||
    fields[0]?.name ||
    "";

  const slices = useMemo(
    () =>
      rows
        .slice(0, 10)
        .map((r) => ({
          name: String(r[xKey] ?? "Other"),
          value: Math.max(0, Number(r[yKey]) || 0),
        }))
        .filter((s) => s.value > 0),
    [rows, xKey, yKey]
  );

  const getOption = useCallback(
    (tokens) => ({
      tooltip: {
        trigger: "item",
        backgroundColor: tokens.bgPrimary,
        borderColor: tokens.border,
        textStyle: { color: tokens.textPrimary, fontSize: 11 },
        formatter: (p) => {
          const pct = p.percent > 0 && p.percent < 1 ? "<1%" : `${Math.round(p.percent)}%`;
          return `${p.name}: <b>${formatNumber(p.value)}</b> (${pct})`;
        },
      },
      legend: {
        type: "scroll",
        orient: "vertical",
        right: 4,
        top: "middle",
        textStyle: { color: tokens.textPrimary, fontSize: 11 },
        itemWidth: 10,
        itemHeight: 10,
        pageTextStyle: { color: tokens.textMuted },
      },
      series: [
        {
          type: "pie",
          radius: ["46%", "74%"],
          center: ["30%", "50%"],
          avoidLabelOverlap: true,
          label: { show: false },
          itemStyle: { borderColor: tokens.bgPrimary, borderWidth: 1.5 },
          data: slices.map((s) => {
            const dimmed =
              activeFilter &&
              activeFilter.field === xKey &&
              String(activeFilter.value) !== s.name;
            return {
              ...s,
              itemStyle: { opacity: dimmed ? 0.28 : 1 },
            };
          }),
        },
      ],
    }),
    [slices, activeFilter, xKey]
  );

  if (slices.length === 0) {
    return (
      <div className="flex items-center justify-center h-full min-h-[120px] text-xs text-(--color-text-muted)">
        No numeric data for Pie/Donut
      </div>
    );
  }

  return (
    <EChartBox
      getOption={getOption}
      onPointClick={(params) => {
        if (params?.name !== undefined) onSelectFilter?.(xKey, params.name);
      }}
    />
  );
}

export function GaugeChart({ data, mapping = {} }) {
  const rows = data?.rows || [];
  const fields = data?.fields || [];
  const firstRow = rows[0] || {};
  const valueKey = mapping.valueField || fields[0]?.name || Object.keys(firstRow)[0];
  const rawVal = Number(valueKey ? firstRow[valueKey] : 0) || 0;
  const min = Number(mapping.min ?? 0);
  const max = Number(mapping.max ?? 100) || 100;
  const suffix = mapping.suffix ?? "%";

  const getOption = useCallback(
    (tokens) => ({
      series: [
        {
          type: "gauge",
          startAngle: 200,
          endAngle: -20,
          min,
          max,
          radius: "92%",
          center: ["50%", "62%"],
          progress: { show: true, width: 10, roundCap: true },
          pointer: { show: false },
          axisLine: {
            roundCap: true,
            lineStyle: {
              width: 10,
              color: [[1, tokens.border]],
            },
          },
          axisTick: { show: false },
          splitLine: { show: false },
          axisLabel: { show: false },
          itemStyle: {
            color:
              (rawVal - min) / (max - min || 1) >= 0.8
                ? tokens.error
                : (rawVal - min) / (max - min || 1) >= 0.5
                ? tokens.warning
                : tokens.success,
          },
          detail: {
            valueAnimation: true,
            offsetCenter: [0, "-4%"],
            fontSize: 20,
            fontWeight: 600,
            color: tokens.textPrimary,
            formatter: `{value}${suffix}`,
          },
          data: [{ value: Number(rawVal.toFixed(2)) }],
        },
      ],
    }),
    [rawVal, min, max, suffix]
  );

  return <EChartBox getOption={getOption} className="w-full h-full min-h-[120px]" />;
}

export function GradeGaugeChart({ data, mapping = {} }) {
  const rows = data?.rows || [];
  const fields = data?.fields || [];
  const firstRow = rows[0] || {};
  const valueKey = mapping.valueField || fields[0]?.name || Object.keys(firstRow)[0];
  const rawVal = Number(valueKey ? firstRow[valueKey] : 0) || 0;
  const min = Number(mapping.min ?? 0);
  const max = Number(mapping.max ?? 100) || 100;
  const suffix = mapping.suffix ?? "%";

  const getOption = useCallback(
    (tokens) => {
      const ratio = (rawVal - min) / (max - min || 1);
      const gradeLabel =
        ratio >= 0.85 ? "Excellent" : ratio >= 0.65 ? "Good" : ratio >= 0.4 ? "Fair" : "Poor";
      return {
        series: [
          {
            type: "gauge",
            startAngle: 180,
            endAngle: 0,
            center: ["50%", "76%"],
            radius: "108%",
            min,
            max,
            splitNumber: 4,
            axisLine: {
              lineStyle: {
                width: 7,
                color: [
                  [0.4, "#ef4444"],
                  [0.65, "#f59e0b"],
                  [0.85, "#38bdf8"],
                  [1, "#10b981"],
                ],
              },
            },
            pointer: {
              icon: "path://M12.8,0.7l12,40.1H0.7L12.8,0.7z",
              length: "14%",
              width: 8,
              offsetCenter: [0, "-56%"],
              itemStyle: { color: "auto" },
            },
            axisTick: {
              length: 5,
              lineStyle: { color: "auto", width: 1.2 },
            },
            splitLine: {
              length: 10,
              lineStyle: { color: "auto", width: 2 },
            },
            axisLabel: {
              color: tokens.textMuted,
              fontSize: 9,
              distance: -24,
              rotate: "tangential",
              formatter: (val) => {
                const r = (val - min) / (max - min || 1);
                if (Math.abs(r - 0.25) < 0.13) return "Poor";
                if (Math.abs(r - 0.5) < 0.13) return "Fair";
                if (Math.abs(r - 0.75) < 0.13) return "Good";
                return "";
              },
            },
            title: {
              offsetCenter: [0, "4%"],
              fontSize: 10,
              color: tokens.textMuted,
            },
            detail: {
              fontSize: 16,
              fontWeight: 600,
              offsetCenter: [0, "-22%"],
              valueAnimation: true,
              formatter: (v) => `${Number(v.toFixed(2))}${suffix}`,
              color: "inherit",
            },
            data: [{ value: Number(rawVal.toFixed(2)), name: gradeLabel }],
          },
        ],
      };
    },
    [rawVal, min, max, suffix]
  );

  return <EChartBox getOption={getOption} className="w-full h-full min-h-[88px]" />;
}

export function RingGaugeChart({ data, mapping = {}, isMaximizedView = false, onSelectFilter }) {
  const activePalette = useGlobalChartPalette();
  const rows = data?.rows || [];
  const fields = data?.fields || [];
  const xKey = mapping.xField || fields[0]?.name || "";
  const valKey =
    (Array.isArray(mapping.yFields) && mapping.yFields[0]) ||
    mapping.valueField ||
    fields[1]?.name ||
    "";

  const items = useMemo(() => rows.slice(0, 4), [rows]);

  const getOption = useCallback(
    (tokens) => {
      const count = items.length || 1;
      const trackWidth = isMaximizedView ? Math.max(48, count * 18) : Math.max(18, count * 7);
      const gaugeData = items.map((r) => ({
        value: Number((Number(r[valKey]) || 0).toFixed(1)),
        name: String(r[xKey] ?? ""),
        title: { show: false },
        detail: { show: false },
      }));

      return {
        tooltip: {
          trigger: "item",
          backgroundColor: tokens.bgPrimary,
          borderColor: tokens.border,
          textStyle: { color: tokens.textPrimary, fontSize: 11 },
          formatter: (p) => `<b>${p.name}</b>: ${p.value}%`,
        },
        series: [
          {
            type: "gauge",
            startAngle: 90,
            endAngle: -270,
            radius: isMaximizedView ? "86%" : "90%",
            center: ["50%", "50%"],
            pointer: { show: false },
            progress: {
              show: true,
              overlap: false,
              roundCap: true,
              clip: false,
              itemStyle: { borderWidth: isMaximizedView ? 3 : 1, borderColor: tokens.bgPrimary },
            },
            axisLine: {
              lineStyle: {
                width: trackWidth,
                color: [[1, tokens.border]],
              },
            },
            splitLine: { show: false },
            axisTick: { show: false },
            axisLabel: { show: false },
            data: gaugeData,
            title: { show: false },
            detail: { show: false },
          },
        ],
      };
    },
    [items, xKey, valKey, isMaximizedView]
  );

  if (items.length === 0) {
    return (
      <div className="flex items-center justify-center h-24 text-xs text-(--color-text-muted)">
        No rows returned
      </div>
    );
  }

  return (
    <div className={`flex items-center justify-between h-full min-h-[88px] overflow-hidden ${isMaximizedView ? "gap-8 px-6" : "gap-2"}`}>
      <div className={`flex flex-col justify-center shrink-0 min-w-0 ${isMaximizedView ? "gap-3 w-56" : "gap-1 max-w-[48%]"}`}>
        {items.map((r, idx) => {
          const name = String(r[xKey] ?? "");
          const val = Number((Number(r[valKey]) || 0).toFixed(1));
          const color = activePalette[idx % activePalette.length];
          return (
            <button
              key={`${name}-${idx}`}
              type="button"
              onClick={() => onSelectFilter && xKey && name && onSelectFilter(xKey, name)}
              className={`flex items-center justify-between gap-2 text-left rounded-md transition-colors ${
                isMaximizedView
                  ? "px-3 py-2 bg-(--color-bg-primary)/70 border border-(--color-border)"
                  : "px-1 py-0.5 hover:bg-(--color-bg-tertiary)"
              } ${onSelectFilter ? "cursor-pointer" : "cursor-default"}`}
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <span
                  className={`rounded-full shrink-0 ${isMaximizedView ? "w-2.5 h-2.5" : "w-2 h-2"}`}
                  style={{ backgroundColor: color }}
                />
                <span
                  className={`truncate text-(--color-text-secondary) ${
                    isMaximizedView ? "text-sm font-medium" : "text-[11px]"
                  }`}
                >
                  {name}
                </span>
              </span>
              <span
                className={`font-mono font-semibold tabular-nums shrink-0 ${
                  isMaximizedView ? "text-sm" : "text-[11px]"
                }`}
                style={{ color }}
              >
                {val}%
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex-1 h-full min-w-0 min-h-[84px]">
        <EChartBox
          getOption={getOption}
          onPointClick={
            onSelectFilter && xKey
              ? (params) => {
                  if (params?.name) onSelectFilter(xKey, params.name);
                }
              : undefined
          }
          className="w-full h-full min-h-[84px]"
        />
      </div>
    </div>
  );
}

export function HeatmapChart({ data, mapping = {} }) {
  const rows = data?.rows || [];
  const fields = data?.fields || [];
  const xKey = mapping.xField || fields[0]?.name || "";
  const yKey = mapping.yField || fields[1]?.name || "";
  const valKey =
    mapping.valueField ||
    (Array.isArray(mapping.yFields) && mapping.yFields[0]) ||
    fields[2]?.name ||
    fields[1]?.name ||
    "";

  const { xCols, yRows, points, maxVal } = useMemo(() => {
    const xSet = [];
    const ySet = [];
    const map = new Map();
    let max = 1;
    rows.slice(0, 400).forEach((r) => {
      const xv = String(r[xKey] ?? "");
      const yv = String(r[yKey] ?? "");
      const val = Number(r[valKey]) || 0;
      if (!xSet.includes(xv) && xSet.length < 24) xSet.push(xv);
      if (!ySet.includes(yv) && ySet.length < 12) ySet.push(yv);
      map.set(`${yv}::${xv}`, val);
      if (val > max) max = val;
    });
    const pts = [];
    ySet.forEach((yr, yIdx) => {
      xSet.forEach((xc, xIdx) => {
        pts.push([xIdx, yIdx, map.get(`${yr}::${xc}`) ?? 0]);
      });
    });
    return { xCols: xSet, yRows: ySet, points: pts, maxVal: max };
  }, [rows, xKey, yKey, valKey]);

  const getOption = useCallback(
    (tokens) => ({
      tooltip: {
        position: "top",
        backgroundColor: tokens.bgPrimary,
        borderColor: tokens.border,
        textStyle: { color: tokens.textPrimary, fontSize: 11 },
        formatter: (p) =>
          `${yRows[p.value[1]]} × ${xCols[p.value[0]]}: <b>${formatNumber(p.value[2])}</b>`,
      },
      grid: { top: 8, left: 68, right: 12, bottom: 26 },
      xAxis: {
        type: "category",
        data: xCols,
        axisLine: { lineStyle: { color: tokens.border } },
        axisLabel: { color: tokens.textMuted, fontSize: 10 },
      },
      yAxis: {
        type: "category",
        data: yRows,
        axisLine: { lineStyle: { color: tokens.border } },
        axisLabel: { color: tokens.textMuted, fontSize: 10 },
      },
      visualMap: {
        show: false,
        min: 0,
        max: maxVal,
        inRange: {
          color: [tokens.border, tokens.accent],
        },
      },
      series: [
        {
          type: "heatmap",
          data: points,
          itemStyle: {
            borderColor: tokens.bgPrimary,
            borderWidth: 1.5,
            borderRadius: 2,
          },
        },
      ],
    }),
    [xCols, yRows, points, maxVal]
  );

  if (xCols.length === 0 || yRows.length === 0) {
    return (
      <div className="flex items-center justify-center h-full min-h-[120px] text-xs text-(--color-text-muted)">
        No matrix data to display
      </div>
    );
  }

  return <EChartBox getOption={getOption} />;
}

export function ScatterPlot({ data, mapping = {}, zoomPaused = false, onSelectFilter }) {
  const rows = data?.rows || [];
  const fields = data?.fields || [];
  const xKey = mapping.xField || fields[0]?.name || "";
  const yKey =
    (Array.isArray(mapping.yFields) && mapping.yFields[0]) ||
    fields[1]?.name ||
    "";
  const labelKey = mapping.labelField || fields[2]?.name || "";

  const points = useMemo(
    () =>
      rows.slice(0, 5000).map((r, idx) => ({
        value: [Number(r[xKey]) || 0, Number(r[yKey]) || 0],
        name: labelKey ? String(r[labelKey] ?? "") : `#${idx + 1}`,
      })),
    [rows, xKey, yKey, labelKey]
  );

  const getOption = useCallback(
    (tokens) => ({
      color: [tokens.accent],
      tooltip: {
        trigger: "item",
        backgroundColor: tokens.bgPrimary,
        borderColor: tokens.border,
        textStyle: { color: tokens.textPrimary, fontSize: 11 },
        formatter: (p) =>
          `<b>${p.name}</b><br/>${xKey}: ${formatNumber(p.value[0])}<br/>${yKey}: ${formatNumber(p.value[1])}`,
      },
      dataZoom: [
        { type: "inside", xAxisIndex: 0, zoomOnMouseWheel: true, moveOnMouseMove: true },
        { type: "inside", yAxisIndex: 0, zoomOnMouseWheel: true, moveOnMouseMove: true },
      ],
      grid: { top: 12, left: 44, right: 14, bottom: 26 },
      xAxis: {
        type: "value",
        splitLine: { lineStyle: { color: tokens.border, type: "dashed" } },
        axisLabel: { color: tokens.textMuted, fontSize: 10, formatter: formatNumber },
      },
      yAxis: {
        type: "value",
        splitLine: { lineStyle: { color: tokens.border, type: "dashed" } },
        axisLabel: { color: tokens.textMuted, fontSize: 10, formatter: formatNumber },
      },
      series: [
        {
          type: "scatter",
          symbolSize: 7,
          itemStyle: { opacity: 0.8 },
          data: points,
        },
      ],
    }),
    [points, xKey, yKey]
  );

  if (points.length === 0 || !xKey || !yKey) {
    return (
      <div className="flex items-center justify-center h-full min-h-[120px] text-xs text-(--color-text-muted)">
        No numeric X/Y data for Scatter Plot
      </div>
    );
  }

  return (
    <EChartBox
      getOption={getOption}
      zoomPaused={zoomPaused}
      onPointClick={(params) => {
        if (labelKey && params?.name) onSelectFilter?.(labelKey, params.name);
      }}
    />
  );
}

export function FunnelChart({ data, mapping = {}, activeFilter = null, onSelectFilter }) {
  const rows = data?.rows || [];
  const fields = data?.fields || [];
  const xKey = mapping.xField || fields[0]?.name || "";
  const yKey =
    (Array.isArray(mapping.yFields) && mapping.yFields[0]) ||
    fields[1]?.name ||
    fields[0]?.name ||
    "";

  const stages = useMemo(
    () =>
      rows.slice(0, 10).map((r) => ({
        name: String(r[xKey] ?? ""),
        value: Math.max(0, Number(r[yKey]) || 0),
      })),
    [rows, xKey, yKey]
  );

  const maxStageVal = useMemo(
    () => Math.max(1, ...stages.map((s) => s.value)),
    [stages]
  );

  const getOption = useCallback(
    (tokens) => ({
      tooltip: {
        trigger: "item",
        backgroundColor: tokens.bgPrimary,
        borderColor: tokens.border,
        textStyle: { color: tokens.textPrimary, fontSize: 11 },
        formatter: (p) => {
          const pct = Math.round((p.value / maxStageVal) * 100);
          return `${p.name}: <b>${formatNumber(p.value)}</b> (${pct}%)`;
        },
      },
      series: [
        {
          type: "funnel",
          left: "8%",
          top: 10,
          bottom: 10,
          width: "84%",
          minSize: "18%",
          maxSize: "96%",
          sort: mapping.sort || "descending",
          gap: 4,
          label: {
            show: true,
            position: "inside",
            fontSize: 11,
            fontWeight: 500,
            color: "#ffffff",
            textShadowColor: "rgba(0, 0, 0, 0.45)",
            textShadowBlur: 3,
            overflow: "truncate",
            formatter: (p) => `${p.name} (${formatNumber(p.value)})`,
          },
          labelLayout: { hideOverlap: true },
          itemStyle: {
            borderColor: tokens.bgSecondary || "transparent",
            borderWidth: 1,
          },
          emphasis: {
            label: { fontSize: 12, fontWeight: 600 },
          },
          data: stages.map((s) => {
            const dimmed =
              activeFilter &&
              activeFilter.field === xKey &&
              String(activeFilter.value) !== s.name;
            return {
              ...s,
              itemStyle: { opacity: dimmed ? 0.3 : 1 },
            };
          }),
        },
      ],
    }),
    [stages, maxStageVal, activeFilter, xKey, mapping.sort]
  );

  if (stages.length === 0 || !xKey || !yKey) {
    return (
      <div className="flex items-center justify-center h-full min-h-[120px] text-xs text-(--color-text-muted)">
        No stage data for Funnel
      </div>
    );
  }

  return (
    <EChartBox
      getOption={getOption}
      onPointClick={(params) => {
        if (params?.name !== undefined) onSelectFilter?.(xKey, params.name);
      }}
    />
  );
}

export function HorizontalBarChart({ data, mapping = {}, activeFilter = null, onSelectFilter }) {
  const activePalette = useGlobalChartPalette();
  const rows = data?.rows || [];
  const fields = data?.fields || [];
  const xKey = mapping.xField || fields[0]?.name || "";
  const yKey =
    (Array.isArray(mapping.yFields) && mapping.yFields[0]) ||
    fields[1]?.name ||
    fields[0]?.name ||
    "";

  const items = useMemo(() => rows.slice(0, 15), [rows]);
  if (items.length === 0 || !xKey || !yKey) {
    return (
      <div className="flex items-center justify-center h-32 text-xs text-(--color-text-muted)">
        No data rows to display
      </div>
    );
  }

  const maxVal = Math.max(1, ...items.map((r) => Math.max(0, Number(r[yKey]) || 0)));

  return (
    <div className="space-y-1.5 h-full min-h-0 overflow-y-auto pr-1">
      {items.map((row, idx) => {
        const label = String(row[xKey] ?? "");
        const val = Math.max(0, Number(row[yKey]) || 0);
        const pct = Math.max(2, Math.round((val / maxVal) * 100));
        const dimmed =
          activeFilter &&
          activeFilter.field === xKey &&
          String(activeFilter.value) !== label;

        return (
          <div
            key={idx}
            onClick={() => onSelectFilter?.(xKey, row[xKey])}
            className={`group/hbar flex items-center gap-2 text-xs cursor-pointer rounded px-1 py-0.5 hover:bg-(--color-bg-tertiary)/50 transition-opacity ${
              dimmed ? "opacity-35" : "opacity-100"
            }`}
          >
            <span className="w-5 text-[10px] font-mono text-(--color-text-muted) shrink-0">
              #{idx + 1}
            </span>
            <span
              className="w-28 sm:w-36 font-mono text-(--color-text-primary) truncate shrink-0"
              title={label}
            >
              {label}
            </span>
            <div className="flex-1 h-2.5 rounded-full bg-(--color-bg-tertiary) overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${pct}%`,
                  backgroundColor: activePalette[0],
                }}
              />
            </div>
            <span className="w-16 text-right font-mono text-(--color-text-secondary) shrink-0 tabular-nums">
              {formatNumber(val)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

const TABLE_ROW_HEIGHT = 26;
const TABLE_OVERSCAN = 8;

function isSafeGraphImageUrl(url) {
  const s = String(url || "").trim();
  return (
    s.startsWith("https://") ||
    s.startsWith("http://") ||
    s.startsWith("data:image/")
  );
}

export function NetworkGraphChart({ data, mapping = {}, zoomPaused = false, onSelectFilter }) {
  const rows = data?.rows || [];
  const fields = data?.fields || [];
  const srcKey = mapping.xField || fields[0]?.name || "";
  const tgtKey = mapping.yField || fields[1]?.name || "";
  const valKey =
    mapping.valueField ||
    (Array.isArray(mapping.yFields) && mapping.yFields[0]) ||
    fields[2]?.name ||
    "";
  const edgeLabelKey = mapping.edgeLabelField || "";
  const srcImageKey = mapping.sourceImageField || "";
  const tgtImageKey = mapping.targetImageField || "";
  const srcCatKey = mapping.sourceCategoryField || "";
  const tgtCatKey = mapping.targetCategoryField || "";
  const showEdgeLabels = mapping.showEdgeLabels !== false;

  const items = useMemo(() => rows.slice(0, 80), [rows]);

  const getOption = useCallback(
    (tokens) => {
      const nodeMap = new Map();
      const categoryIndex = new Map();
      const useDynamicCategories = Boolean(srcCatKey || tgtCatKey);
      const getCatIdx = (rawCat, fallbackIdx) => {
        if (!useDynamicCategories) return fallbackIdx;
        const label = String(rawCat || "").trim() || (fallbackIdx === 0 ? "Source" : "Target");
        if (!categoryIndex.has(label)) categoryIndex.set(label, categoryIndex.size);
        return categoryIndex.get(label);
      };
      const links = [];

      items.forEach((r) => {
        const s = String(r[srcKey] ?? "").trim();
        const t = String(r[tgtKey] ?? "").trim();
        if (!s || !t) return;
        const w = valKey ? Math.max(1, Number(r[valKey]) || 1) : 1;
        const edgeLabel = edgeLabelKey ? String(r[edgeLabelKey] ?? "").trim() : "";
        const sImg = srcImageKey ? String(r[srcImageKey] ?? "").trim() : "";
        const tImg = tgtImageKey ? String(r[tgtImageKey] ?? "").trim() : "";

        if (!nodeMap.has(s)) {
          nodeMap.set(s, {
            name: s,
            value: 0,
            category: getCatIdx(srcCatKey ? r[srcCatKey] : "", 0),
            image: isSafeGraphImageUrl(sImg) ? sImg : "",
          });
        } else if (!nodeMap.get(s).image && isSafeGraphImageUrl(sImg)) {
          nodeMap.get(s).image = sImg;
        }

        if (!nodeMap.has(t)) {
          nodeMap.set(t, {
            name: t,
            value: 0,
            category: getCatIdx(tgtCatKey ? r[tgtCatKey] : "", 1),
            image: isSafeGraphImageUrl(tImg) ? tImg : "",
          });
        } else if (!nodeMap.get(t).image && isSafeGraphImageUrl(tImg)) {
          nodeMap.get(t).image = tImg;
        }

        nodeMap.get(s).value += w;
        nodeMap.get(t).value += w;
        links.push({ source: s, target: t, value: w, label: edgeLabel });
      });

      const hasAnyImage = Array.from(nodeMap.values()).some((n) => Boolean(n.image));
      const maxNodeVal = Math.max(1, ...Array.from(nodeMap.values()).map((n) => n.value));
      const nodes = Array.from(nodeMap.values()).map((n) => {
        const size = hasAnyImage
          ? Math.max(26, Math.min(52, 24 + (n.value / maxNodeVal) * 28))
          : Math.max(14, Math.min(44, 12 + (n.value / maxNodeVal) * 32));
        return {
          name: n.name,
          value: n.value,
          category: n.category,
          symbolSize: size,
          ...(n.image ? { symbol: `image://${n.image}` } : {}),
        };
      });

      const categories = useDynamicCategories
        ? Array.from(categoryIndex.keys()).map((name) => ({ name }))
        : [{ name: "Source" }, { name: "Target" }];

      const renderEdgeLabels = Boolean(edgeLabelKey && showEdgeLabels && links.length <= 40);

      return {
        tooltip: {
          trigger: "item",
          backgroundColor: tokens.bgPrimary,
          borderColor: tokens.border,
          textStyle: { color: tokens.textPrimary, fontSize: 11 },
          formatter: (p) => {
            if (p.dataType === "edge") {
              const lbl = p.data?.label ? `<br/>${p.data.label}` : "";
              return `${p.data.source} → ${p.data.target}${lbl}<br/><b>${formatNumber(p.data.value)}</b>`;
            }
            return `<b>${p.name}</b><br/>Total Weight: ${formatNumber(p.value)}`;
          },
        },
        series: [
          {
            type: "graph",
            layout: "force",
            roam: true,
            draggable: true,
            force: {
              repulsion: hasAnyImage || renderEdgeLabels ? 460 : 180,
              edgeLength: hasAnyImage || renderEdgeLabels ? [135, 220] : [65, 140],
              gravity: hasAnyImage || renderEdgeLabels ? 0.06 : 0.08,
            },
            label: {
              show: nodes.length <= 35,
              position: hasAnyImage ? "bottom" : "right",
              color: tokens.textPrimary,
              fontSize: 10,
              distance: hasAnyImage ? 6 : 4,
              formatter: (p) => formatAxisLabel(p.name, 16),
            },
            edgeSymbol: ["none", "arrow"],
            edgeSymbolSize: [5, 9],
            edgeLabel: {
              show: renderEdgeLabels,
              position: "middle",
              fontSize: 10,
              fontWeight: 500,
              color: tokens.textPrimary,
              backgroundColor: tokens.bgSecondary,
              borderColor: tokens.border,
              borderWidth: 0.75,
              padding: [2, 6],
              borderRadius: 4,
              formatter: (p) => p.data?.label || "",
            },
            lineStyle: { color: tokens.textMuted, width: 1.75, curveness: 0.16, opacity: 0.85 },
            emphasis: { focus: "adjacency", lineStyle: { width: 2.5, color: tokens.accent, opacity: 1 } },
            categories,
            data: nodes,
            links,
          },
        ],
      };
    },
    [items, srcKey, tgtKey, valKey, edgeLabelKey, srcImageKey, tgtImageKey, srcCatKey, tgtCatKey, showEdgeLabels]
  );

  if (items.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-xs text-(--color-text-muted)">
        No rows returned
      </div>
    );
  }

  return (
    <EChartBox
      getOption={getOption}
      zoomPaused={zoomPaused}
      onPointClick={
        onSelectFilter && srcKey
          ? (params) => {
              if (params?.dataType === "node" && params?.name) {
                onSelectFilter(srcKey, params.name);
              }
            }
          : undefined
      }
      className="w-full h-full min-h-[150px]"
    />
  );
}

export function SankeyFlowChart({ data, mapping = {}, zoomPaused = false, onSelectFilter }) {
  const rows = data?.rows || [];
  const fields = data?.fields || [];
  const srcKey = mapping.xField || fields[0]?.name || "";
  const tgtKey = mapping.yField || fields[1]?.name || "";
  const valKey =
    mapping.valueField ||
    (Array.isArray(mapping.yFields) && mapping.yFields[0]) ||
    fields[2]?.name ||
    "";

  const items = useMemo(() => rows.slice(0, 60), [rows]);

  const getOption = useCallback(
    (tokens) => {
      const nodeNames = new Set();
      const links = [];
      const seenPairs = new Set();

      items.forEach((r) => {
        const s = String(r[srcKey] ?? "").trim();
        let t = String(r[tgtKey] ?? "").trim();
        if (!s || !t) return;
        if (s === t) t = `${t} (target)`;
        const reverseKey = `${t}→${s}`;
        if (seenPairs.has(reverseKey)) return;
        seenPairs.add(`${s}→${t}`);
        nodeNames.add(s);
        nodeNames.add(t);
        links.push({
          source: s,
          target: t,
          value: valKey ? Math.max(1, Number(r[valKey]) || 1) : 1,
        });
      });

      return {
        tooltip: {
          trigger: "item",
          backgroundColor: tokens.bgPrimary,
          borderColor: tokens.border,
          textStyle: { color: tokens.textPrimary, fontSize: 11 },
        },
        series: [
          {
            type: "sankey",
            emphasis: { focus: "adjacency" },
            nodeAlign: "justify",
            left: 10,
            right: 80,
            top: 10,
            bottom: 10,
            label: { color: tokens.textPrimary, fontSize: 10 },
            lineStyle: { color: "gradient", curveness: 0.5, opacity: 0.45 },
            data: Array.from(nodeNames).map((name) => ({ name })),
            links,
          },
        ],
      };
    },
    [items, srcKey, tgtKey, valKey]
  );

  if (items.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-xs text-(--color-text-muted)">
        No rows returned
      </div>
    );
  }

  return (
    <EChartBox
      getOption={getOption}
      zoomPaused={zoomPaused}
      onPointClick={
        onSelectFilter && srcKey
          ? (params) => {
              if (params?.dataType === "node" && params?.name) {
                onSelectFilter(srcKey, params.name);
              }
            }
          : undefined
      }
      className="w-full h-full min-h-[150px]"
    />
  );
}

export function TreemapChartView({ data, mapping = {}, onSelectFilter }) {
  const rows = data?.rows || [];
  const fields = data?.fields || [];
  const xKey = mapping.xField || fields[0]?.name || "";
  const yKey =
    (Array.isArray(mapping.yFields) && mapping.yFields[0]) ||
    mapping.valueField ||
    fields[1]?.name ||
    "";

  const items = useMemo(() => rows.slice(0, 60), [rows]);

  const getOption = useCallback(
    (tokens) => ({
      tooltip: {
        trigger: "item",
        backgroundColor: tokens.bgPrimary,
        borderColor: tokens.border,
        textStyle: { color: tokens.textPrimary, fontSize: 11 },
        formatter: (p) => `<b>${p.name}</b><br/>${yKey}: ${formatNumber(p.value)}`,
      },
      series: [
        {
          type: "treemap",
          roam: false,
          nodeClick: false,
          breadcrumb: { show: false },
          left: 4,
          right: 4,
          top: 4,
          bottom: 4,
          label: { show: true, formatter: "{b}\n{c}", fontSize: 10, color: "#fff" },
          itemStyle: { borderColor: tokens.bgPrimary, borderWidth: 2, gapWidth: 2 },
          data: items.map((r) => ({
            name: String(r[xKey] ?? ""),
            value: Math.max(0, Number(r[yKey]) || 0),
          })),
        },
      ],
    }),
    [items, xKey, yKey]
  );

  if (items.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-xs text-(--color-text-muted)">
        No rows returned
      </div>
    );
  }

  return (
    <EChartBox
      getOption={getOption}
      onPointClick={
        onSelectFilter && xKey
          ? (params) => {
              if (params?.name) onSelectFilter(xKey, params.name);
            }
          : undefined
      }
      className="w-full h-full min-h-[150px]"
    />
  );
}

export function TreeChartView({ data, mapping = {}, radial = false, zoomPaused = false, onSelectFilter }) {
  const rows = data?.rows || [];
  const fields = data?.fields || [];

  const treeData = useMemo(() => {
    if (!rows.length) return null;
    const numericCols = fields
      .filter((f) => /int|long|bigint|double|float|decimal|number|short|byte/i.test(f.type || ""))
      .map((f) => f.name);
    const labelCols = fields.map((f) => f.name).filter((n) => !numericCols.includes(n));

    const valKey = mapping.valueField || numericCols[0] || "";
    const srcKey = mapping.xField || labelCols[0] || fields[0]?.name || "";
    const tgtKey = mapping.yField || labelCols[1] || "";

    // If there are >= 3 label columns (or yField is not explicitly set and labelCols.length >= 2),
    // build a multi-level hierarchy directly from the categorical columns!
    const useMultiLevel =
      (!mapping.yField && labelCols.length >= 2) || labelCols.length >= 3;

    if (useMultiLevel) {
      const levels = labelCols.slice(0, 5);
      const root = { name: mapping.rootName || "All", value: 0, children: [] };
      const childMap = new WeakMap();
      childMap.set(root, new Map());

      rows.slice(0, 200).forEach((r) => {
        const val = valKey ? Math.max(0, Number(r[valKey]) || 0) : 1;
        root.value += val;
        let cur = root;
        for (const col of levels) {
          const label = String(r[col] ?? "").trim();
          if (!label) continue;
          let map = childMap.get(cur);
          if (!map) {
            map = new Map();
            childMap.set(cur, map);
          }
          let next = map.get(label);
          if (!next) {
            next = { name: label, value: 0, children: [] };
            map.set(label, next);
            cur.children.push(next);
          }
          next.value += val;
          cur = next;
        }
      });

      const pruneEmpty = (node) => {
        if (!node.children || node.children.length === 0) {
          const { children: _c, ...leaf } = node;
          return leaf;
        }
        return { ...node, children: node.children.map(pruneEmpty) };
      };
      return pruneEmpty(root);
    }

    // Parent -> Child edge list mode
    if (!srcKey || !tgtKey) return null;
    const childrenByParent = new Map();
    const allChildren = new Set();
    const allParents = new Set();
    const nodeValues = new Map();

    rows.slice(0, 200).forEach((r) => {
      const p = String(r[srcKey] ?? "").trim();
      const c = String(r[tgtKey] ?? "").trim();
      if (!p || !c || p === c) return;
      const v = valKey ? Math.max(0, Number(r[valKey]) || 0) : 1;
      allParents.add(p);
      allChildren.add(c);
      if (!childrenByParent.has(p)) childrenByParent.set(p, []);
      childrenByParent.get(p).push(c);
      nodeValues.set(c, (nodeValues.get(c) || 0) + v);
    });

    const roots = [...allParents].filter((p) => !allChildren.has(p));
    const buildNode = (name, visited = new Set()) => {
      if (visited.has(name)) return { name, value: nodeValues.get(name) || 0 };
      const nextVisited = new Set(visited);
      nextVisited.add(name);
      const kids = [...new Set(childrenByParent.get(name) || [])];
      if (kids.length === 0) {
        return { name, value: nodeValues.get(name) || 0 };
      }
      const childNodes = kids.map((k) => buildNode(k, nextVisited));
      const sumKids = childNodes.reduce((acc, n) => acc + (n.value || 0), 0);
      return {
        name,
        value: nodeValues.get(name) || sumKids,
        children: childNodes,
      };
    };

    if (roots.length === 1) {
      return buildNode(roots[0]);
    }
    if (roots.length > 1) {
      const childNodes = roots.map((r) => buildNode(r));
      return {
        name: mapping.rootName || "All",
        value: childNodes.reduce((acc, n) => acc + (n.value || 0), 0),
        children: childNodes,
      };
    }
    return null;
  }, [rows, fields, mapping]);

  const isRadial = radial || mapping.layout === "radial";
  const orient = mapping.orient || "LR";
  const edgeShape = mapping.edgeShape || "curve";

  const getOption = useCallback(
    (tokens) => ({
      tooltip: {
        trigger: "item",
        triggerOn: "mousemove",
        backgroundColor: tokens.bgPrimary,
        borderColor: tokens.border,
        textStyle: { color: tokens.textPrimary, fontSize: 11 },
        formatter: (p) => {
          const val = p.data?.value;
          return val !== undefined && val !== null
            ? `<b>${p.name}</b><br/>Value: ${formatNumber(val)}`
            : `<b>${p.name}</b>`;
        },
      },
      series: [
        {
          type: "tree",
          data: treeData ? [treeData] : [],
          layout: isRadial ? "radial" : "orthogonal",
          orient: isRadial ? undefined : orient,
          edgeShape: isRadial ? "curve" : edgeShape,
          top: isRadial ? "16%" : orient === "TB" ? "12%" : "6%",
          bottom: isRadial ? "16%" : orient === "BT" ? "12%" : "6%",
          left: isRadial ? "14%" : orient === "LR" ? "10%" : "6%",
          right: isRadial ? "14%" : orient === "LR" ? "24%" : "10%",
          symbol: "circle",
          symbolSize: isRadial ? 7.5 : 8.5,
          roam: true,
          expandAndCollapse: true,
          initialTreeDepth: 3,
          animationDuration: 450,
          animationDurationUpdate: 450,
          itemStyle: {
            color: tokens.palette?.[0] || "#0ea5e9",
            borderColor: tokens.palette?.[0] || "#38bdf8",
            borderWidth: 1.5,
          },
          lineStyle: {
            color: tokens.textMuted || "#64748b",
            width: 2,
            opacity: 0.72,
            curveness: 0.45,
          },
          emphasis: {
            focus: "descendant",
            lineStyle: {
              color: tokens.palette?.[0] || tokens.accent,
              width: 2.8,
              opacity: 1,
            },
          },
          label: isRadial
            ? {
                color: tokens.textPrimary,
                fontSize: 10,
                rotate: "radial",
              }
            : {
                position: orient === "TB" ? "top" : orient === "BT" ? "bottom" : "left",
                verticalAlign: "middle",
                align: orient === "TB" || orient === "BT" ? "center" : "right",
                color: tokens.textPrimary,
                fontSize: 10,
              },
          leaves: isRadial
            ? {
                label: {
                  color: tokens.textSecondary,
                  fontSize: 9.5,
                  rotate: "radial",
                },
              }
            : {
                label: {
                  position: orient === "TB" ? "bottom" : orient === "BT" ? "top" : "right",
                  verticalAlign: "middle",
                  align: orient === "TB" || orient === "BT" ? "center" : "left",
                  color: tokens.textSecondary,
                  fontSize: 10,
                },
              },
        },
      ],
    }),
    [treeData, isRadial, orient, edgeShape]
  );

  if (!treeData) {
    return (
      <div className="flex items-center justify-center h-32 text-xs text-(--color-text-muted)">
        No hierarchical rows returned (expect multi-level columns or parent/child columns)
      </div>
    );
  }

  return (
    <EChartBox
      getOption={getOption}
      zoomPaused={zoomPaused}
      onPointClick={
        onSelectFilter && fields[0]?.name
          ? (params) => {
              if (params?.name && params.name !== (mapping.rootName || "All")) {
                onSelectFilter(mapping.xField || fields[0].name, params.name);
              }
            }
          : undefined
      }
      className="w-full h-full min-h-[180px]"
    />
  );
}

export function RadarChartView({ data, mapping = {} }) {
  const rows = data?.rows || [];
  const fields = data?.fields || [];
  const xKey = mapping.xField || fields[0]?.name || "";
  const yKeys = useMemo(
    () =>
      Array.isArray(mapping.yFields) && mapping.yFields.length > 0
        ? mapping.yFields
        : fields.slice(1, 7).map((f) => f.name),
    [mapping.yFields, fields]
  );

  const items = useMemo(() => rows.slice(0, 6), [rows]);

  const getOption = useCallback(
    (tokens) => {
      const indicators = yKeys.map((yk) => ({
        name: yk,
        max: Math.max(1, ...items.map((r) => Math.max(0, Number(r[yk]) || 0))) * 1.15,
      }));
      return {
        tooltip: {
          trigger: "item",
          backgroundColor: tokens.bgPrimary,
          borderColor: tokens.border,
          textStyle: { color: tokens.textPrimary, fontSize: 11 },
        },
        legend: {
          bottom: 0,
          textStyle: { color: tokens.textMuted, fontSize: 10 },
          itemWidth: 10,
          itemHeight: 10,
        },
        radar: {
          center: ["50%", "46%"],
          radius: "62%",
          indicator: indicators,
          axisName: { color: tokens.textMuted, fontSize: 10 },
          splitLine: { lineStyle: { color: tokens.border } },
          splitArea: { show: false },
          axisLine: { lineStyle: { color: tokens.border } },
        },
        series: [
          {
            type: "radar",
            data: items.map((r) => ({
              name: String(r[xKey] ?? ""),
              value: yKeys.map((yk) => Number(r[yk]) || 0),
              areaStyle: { opacity: 0.14 },
            })),
          },
        ],
      };
    },
    [items, xKey, yKeys]
  );

  if (items.length === 0 || yKeys.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-xs text-(--color-text-muted)">
        No rows returned
      </div>
    );
  }

  return <EChartBox getOption={getOption} className="w-full h-full min-h-[150px]" />;
}

export function BubbleScatterChart({ data, mapping = {}, zoomPaused = false, onSelectFilter }) {
  const rows = data?.rows || [];
  const fields = data?.fields || [];
  const xKey = mapping.xField || fields[0]?.name || "";
  const yKey =
    mapping.yField ||
    (Array.isArray(mapping.yFields) && mapping.yFields[0]) ||
    fields[1]?.name ||
    "";
  const sizeKey = mapping.valueField || fields[2]?.name || yKey;
  const labelKey = mapping.labelField || fields[3]?.name || "";

  const items = useMemo(() => rows.slice(0, 120), [rows]);

  const getOption = useCallback(
    (tokens) => {
      const maxSize = Math.max(1, ...items.map((r) => Math.max(0, Number(r[sizeKey]) || 0)));
      return {
        tooltip: {
          trigger: "item",
          backgroundColor: tokens.bgPrimary,
          borderColor: tokens.border,
          textStyle: { color: tokens.textPrimary, fontSize: 11 },
          formatter: (p) => {
            const [xv, yv, sv, lbl] = p.value;
            return `${lbl ? `<b>${lbl}</b><br/>` : ""}${xKey}: ${formatNumber(xv)}<br/>${yKey}: ${formatNumber(yv)}<br/>${sizeKey}: ${formatNumber(sv)}`;
          },
        },
        grid: { top: 14, left: 48, right: 16, bottom: 28 },
        dataZoom: [
          { type: "inside", xAxisIndex: 0, zoomOnMouseWheel: true, moveOnMouseMove: true },
          { type: "inside", yAxisIndex: 0, zoomOnMouseWheel: true, moveOnMouseMove: true },
        ],
        xAxis: {
          type: "value",
          name: xKey,
          nameLocation: "middle",
          nameGap: 18,
          nameTextStyle: { color: tokens.textMuted, fontSize: 10 },
          splitLine: { lineStyle: { color: tokens.border, type: "dashed" } },
          axisLabel: { color: tokens.textMuted, fontSize: 10, formatter: formatNumber },
        },
        yAxis: {
          type: "value",
          splitLine: { lineStyle: { color: tokens.border, type: "dashed" } },
          axisLabel: { color: tokens.textMuted, fontSize: 10, formatter: formatNumber },
        },
        series: [
          {
            type: "scatter",
            symbolSize: (val) => Math.max(10, Math.min(44, 8 + ((Number(val[2]) || 0) / maxSize) * 36)),
            itemStyle: { opacity: 0.78 },
            data: items.map((r) => [
              Number(r[xKey]) || 0,
              Number(r[yKey]) || 0,
              Number(r[sizeKey]) || 0,
              labelKey ? String(r[labelKey] ?? "") : "",
            ]),
          },
        ],
      };
    },
    [items, xKey, yKey, sizeKey, labelKey]
  );

  if (items.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-xs text-(--color-text-muted)">
        No rows returned
      </div>
    );
  }

  return (
    <EChartBox
      getOption={getOption}
      zoomPaused={zoomPaused}
      onPointClick={
        onSelectFilter && labelKey
          ? (params) => {
              const lbl = params?.value?.[3];
              if (lbl) onSelectFilter(labelKey, lbl);
            }
          : undefined
      }
      className="w-full h-full min-h-[150px]"
    />
  );
}

export function CalendarHeatmapChart({ data, mapping = {}, onSelectFilter }) {
  const wrapRef = useRef(null);
  const [boxSize, setBoxSize] = useState({ w: 600, h: 240 });

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setBoxSize((prev) =>
          Math.abs(prev.w - r.width) < 4 && Math.abs(prev.h - r.height) < 4
            ? prev
            : { w: Math.round(r.width), h: Math.round(r.height) }
        );
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const rows = data?.rows || [];
  const fields = data?.fields || [];
  const dateKey = mapping.xField || fields[0]?.name || "";
  const valKey =
    mapping.valueField ||
    (Array.isArray(mapping.yFields) && mapping.yFields[0]) ||
    fields[1]?.name ||
    "";

  const items = useMemo(
    () =>
      rows
        .map((r) => ({
          date: String(r[dateKey] ?? "").slice(0, 10),
          val: Number(r[valKey]) || 0,
        }))
        .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date))
        .sort((a, b) => a.date.localeCompare(b.date)),
    [rows, dateKey, valKey]
  );

  const getOption = useCallback(
    (tokens) => {
      const rawStart = items[0]?.date || `${new Date().getFullYear()}-01-01`;
      const rawEnd = items[items.length - 1]?.date || `${new Date().getFullYear()}-12-31`;

      // Enumerate distinct YYYY-MM months between rawStart and rawEnd
      const months = [];
      {
        const sDt = new Date(`${rawStart.slice(0, 7)}-01T00:00:00`);
        const eDt = new Date(`${rawEnd.slice(0, 7)}-01T00:00:00`);
        const cur = new Date(sDt);
        while (cur <= eDt && months.length < 24) {
          months.push(`${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, "0")}`);
          cur.setMonth(cur.getMonth() + 1);
        }
      }
      if (months.length === 0) {
        months.push(rawEnd.slice(0, 7));
      }

      const useMonthPanels = months.length <= 4;
      const valMap = new Map(items.map((d) => [d.date, d.val]));
      const sortedVals = [...items].map((d) => d.val).sort((a, b) => a - b);
      const minVal = sortedVals[0] ?? 0;
      const p95Val = sortedVals[Math.min(sortedVals.length - 1, Math.floor(sortedVals.length * 0.95))] ?? 1;
      const maxVal = Math.max(minVal + 1, p95Val);

      const fillMonthData = (ym) => {
        const [yStr, mStr] = ym.split("-");
        const y = Number(yStr);
        const m = Number(mStr);
        const lastDay = new Date(y, m, 0).getDate();
        const out = [];
        for (let d = 1; d <= lastDay; d++) {
          const ds = `${yStr}-${mStr}-${String(d).padStart(2, "0")}`;
          out.push([ds, valMap.has(ds) ? valMap.get(ds) : null]);
        }
        return out;
      };

      const baseTooltip = {
        trigger: "item",
        backgroundColor: tokens.bgPrimary,
        borderColor: tokens.border,
        textStyle: { color: tokens.textPrimary, fontSize: 11 },
        formatter: (p) => {
          const v = p.value?.[1];
          return v === null || v === undefined
            ? `<b>${p.value[0]}</b><br/>No data`
            : `<b>${p.value[0]}</b><br/>${valKey}: ${formatNumber(v)}`;
        },
      };

      const baseVisualMap = {
        min: minVal,
        max: maxVal,
        type: "continuous",
        orient: "horizontal",
        left: "center",
        bottom: 2,
        itemWidth: 10,
        itemHeight: 110,
        text: [formatNumber(sortedVals[sortedVals.length - 1] ?? maxVal), formatNumber(minVal)],
        textStyle: { color: tokens.textMuted, fontSize: 10 },
        inRange: {
          color: ["#172554", "#0369a1", "#0ea5e9", "#10b981", "#34d399"],
        },
      };

      if (useMonthPanels) {
        const n = months.length;
        const labelPad = 32;
        const gapBetween = n > 1 ? 26 : 0;
        const availW = Math.max(110, (boxSize.w - 24 - labelPad * n - gapBetween * (n - 1)) / n);
        const availH = Math.max(84, boxSize.h - 74);
        const cellPx = Math.max(12, Math.floor(Math.min(availW / 7, availH / 6)));
        const gridW = cellPx * 7;
        const totalBlockW = n * (labelPad + gridW) + (n - 1) * gapBetween;
        const startLeft = Math.max(8, Math.floor((boxSize.w - totalBlockW) / 2));
        const topPx = Math.max(30, Math.floor((boxSize.h - 38 - cellPx * 6) / 2));

        const calendars = months.map((ym, idx) => ({
          orient: "vertical",
          top: topPx,
          left: startLeft + labelPad + idx * (labelPad + gridW + gapBetween),
          range: ym,
          cellSize: [cellPx, cellPx],
          splitLine: { show: false },
          itemStyle: {
            color: tokens.bgPrimary,
            borderColor: tokens.bgSecondary || tokens.border,
            borderWidth: 2,
          },
          dayLabel: {
            firstDay: 1,
            nameMap: "en",
            color: tokens.textMuted,
            fontSize: cellPx >= 26 ? 10 : 9,
            margin: 6,
          },
          monthLabel: {
            show: true,
            nameMap: "en",
            color: tokens.textPrimary,
            fontSize: cellPx >= 26 ? 11 : 10,
            fontWeight: 600,
            margin: 10,
          },
          yearLabel: { show: false },
        }));

        const series = months.map((ym, idx) => ({
          type: "heatmap",
          coordinateSystem: "calendar",
          calendarIndex: idx,
          itemStyle: {
            borderRadius: 4,
            borderColor: tokens.bgSecondary || tokens.bgPrimary,
            borderWidth: 2,
          },
          label: {
            show: true,
            formatter: (p) => {
              const day = Number(String(p.value[0]).slice(8, 10));
              const v = p.value[1];
              if (n === 1 && v !== null && v !== undefined) {
                return `{d|${day}}\n{v|${formatNumber(v)}}`;
              }
              return v === null || v === undefined ? `{m|${day}}` : `{d|${day}}`;
            },
            rich: {
              d: {
                color: "#f1f5f9",
                fontSize: n === 1 ? 11 : 10,
                fontWeight: 600,
                lineHeight: 13,
              },
              m: {
                color: tokens.textMuted,
                fontSize: 9,
                lineHeight: 13,
              },
              v: {
                color: "#cbd5e1",
                fontSize: 9,
                lineHeight: 12,
              },
            },
          },
          data: fillMonthData(ym),
        }));

        return {
          tooltip: baseTooltip,
          visualMap: baseVisualMap,
          calendar: calendars,
          series,
        };
      }

      // > 4 months: stack one horizontal calendar strip per year (up to 3 most recent years)
      const startYr = Number(rawStart.slice(0, 4));
      const endYr = Number(rawEnd.slice(0, 4));
      const allYears = [];
      for (let yr = startYr; yr <= endYr; yr++) {
        allYears.push(yr);
      }
      const years = allYears.slice(-3);
      const yCount = years.length;
      const availYrW = Math.max(200, boxSize.w - 68);
      const availYrH = Math.max(48, (boxSize.h - 68 - (yCount - 1) * 18) / yCount);
      const yrCellPx = Math.max(6, Math.floor(Math.min(availYrW / 53, availYrH / 7)));
      const yrBlockH = yrCellPx * 7;
      const totalYrH = yCount * yrBlockH + (yCount - 1) * 18;
      const yrTopStart = Math.max(26, Math.floor((boxSize.h - 34 - totalYrH) / 2));
      const yrLeft = Math.max(48, Math.floor((boxSize.w - yrCellPx * 53) / 2) + 16);

      const yearCalendars = years.map((yr, idx) => {
        const yrStr = String(yr);
        return {
          orient: "horizontal",
          top: yrTopStart + idx * (yrBlockH + 18),
          left: yrLeft,
          range: yrStr,
          cellSize: [yrCellPx, yrCellPx],
          splitLine: {
            show: true,
            lineStyle: { color: tokens.textMuted || "#94a3b8", width: 1.5 },
          },
          itemStyle: {
            color: tokens.bgPrimary,
            borderColor: tokens.bgSecondary || tokens.border,
            borderWidth: 1.5,
          },
          dayLabel: {
            firstDay: 1,
            nameMap: "en",
            color: tokens.textMuted,
            fontSize: yCount > 1 ? 8 : 10,
            margin: 5,
          },
          monthLabel: {
            show: idx === 0,
            color: tokens.textPrimary,
            fontSize: 10,
            margin: 6,
          },
          yearLabel: {
            show: true,
            position: "left",
            color: tokens.textMuted,
            fontSize: 10,
            margin: 24,
          },
        };
      });

      const yearSeries = years.map((yr, idx) => {
        const yrPrefix = `${yr}-`;
        return {
          type: "heatmap",
          coordinateSystem: "calendar",
          calendarIndex: idx,
          itemStyle: {
            borderRadius: 3,
            borderColor: tokens.bgSecondary || tokens.bgPrimary,
            borderWidth: 1.5,
          },
          label: { show: false },
          data: items.filter((d) => d.date.startsWith(yrPrefix)).map((d) => [d.date, d.val]),
        };
      });

      return {
        tooltip: baseTooltip,
        visualMap: baseVisualMap,
        calendar: yearCalendars,
        series: yearSeries,
      };
    },
    [items, valKey, boxSize]
  );

  if (items.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-xs text-(--color-text-muted)">
        No date rows returned (expect YYYY-MM-DD)
      </div>
    );
  }

  return (
    <div ref={wrapRef} className="w-full h-full min-h-[140px]">
      <EChartBox
        getOption={getOption}
        onPointClick={
          onSelectFilter && dateKey
            ? (params) => {
                const dt = params?.value?.[0];
                if (dt) onSelectFilter(dateKey, dt);
              }
            : undefined
        }
        className="w-full h-full min-h-[140px]"
      />
    </div>
  );
}

export function GeoMapChart({ widgetId = null, data, mapping = {}, zoomPaused = false, onSelectFilter }) {
  const [mapTick, setMapTick] = useState(0);
  const [managerOpen, setManagerOpen] = useState(false);
  const [installingWorld, setInstallingWorld] = useState(false);
  const [mapStyle, setMapStyle] = useSharedWidgetState(widgetId, "mapStyle", mapping.mapStyle || "vector");
  const [showOverlays, setShowOverlays] = useSharedWidgetState(widgetId, "showOverlays", mapping.showOverlays !== false);
  const [layersExpanded, setLayersExpanded] = useState(false);
  const sharedViewRef = useRef(getSharedWidgetValue(widgetId, "geoView", null)); // { lat, lon, leafletZoom, echartsZoom }
  const saveSharedView = (next) => {
    sharedViewRef.current = next;
    setSharedWidgetValue(widgetId, "geoView", next);
  };
  const prevMappingStyleRef = useRef(mapping.mapStyle);

  useEffect(() => {
    if (mapping.mapStyle && prevMappingStyleRef.current !== mapping.mapStyle) {
      prevMappingStyleRef.current = mapping.mapStyle;
      setMapStyle(mapping.mapStyle);
    }
  }, [mapping.mapStyle, setMapStyle]);

  useEffect(() => {
    const onMapsChanged = () => setMapTick((t) => t + 1);
    window.addEventListener("livy-geo-maps-changed", onMapsChanged);
    return () => window.removeEventListener("livy-geo-maps-changed", onMapsChanged);
  }, []);

  const installedMaps = useMemo(() => listInstalledMaps(), [mapTick]);
  const activeMapId = useMemo(() => {
    const requested = mapping.mapName || "";
    if (requested && ensureMapRegistered(requested)) return requested;
    const first = installedMaps[0]?.id || "";
    if (first && ensureMapRegistered(first)) return first;
    return "";
  }, [mapping.mapName, installedMaps]);

  const rows = data?.rows || [];
  const fields = data?.fields || [];
  const lonKey =
    mapping.xField ||
    fields.find((f) => /lon|lng/i.test(f.name))?.name ||
    fields[0]?.name ||
    "";
  const latKey =
    mapping.yField ||
    fields.find((f) => /lat/i.test(f.name))?.name ||
    fields[1]?.name ||
    "";
  const valKey =
    mapping.valueField ||
    (Array.isArray(mapping.yFields) && mapping.yFields[0]) ||
    fields[2]?.name ||
    "";
  const labelKey =
    mapping.labelField ||
    fields.find((f) => f.name !== lonKey && f.name !== latKey && f.name !== valKey)?.name ||
    "";

  const points = useMemo(
    () =>
      rows
        .slice(0, 300)
        .map((r) => ({
          lon: Number(r[lonKey]),
          lat: Number(r[latKey]),
          val: valKey ? Number(r[valKey]) || 1 : 1,
          label: labelKey ? String(r[labelKey] ?? "") : "",
        }))
        .filter((p) => Number.isFinite(p.lon) && Number.isFinite(p.lat)),
    [rows, lonKey, latKey, valKey, labelKey]
  );

  const getOption = useCallback(
    (tokens) => {
      const lons = points.map((p) => p.lon);
      const lats = points.map((p) => p.lat);
      const minLon = Math.min(...lons);
      const maxLon = Math.max(...lons);
      const minLat = Math.min(...lats);
      const maxLat = Math.max(...lats);
      const span = Math.max(maxLon - minLon, maxLat - minLat, 1);
      const saved = sharedViewRef.current;
      const center = saved ? [saved.lon, saved.lat] : [(minLon + maxLon) / 2, (minLat + maxLat) / 2];
      const autoZoom = saved
        ? saved.echartsZoom
        : span > 120
        ? 1.2
        : span > 40
        ? 2.5
        : span > 15
        ? 4.5
        : span > 5
        ? 7
        : 10;
      const maxVal = Math.max(1, ...points.map((p) => p.val));

      return {
        tooltip: {
          trigger: "item",
          backgroundColor: tokens.bgPrimary,
          borderColor: tokens.border,
          textStyle: { color: tokens.textPrimary, fontSize: 11 },
          formatter: (p) => {
            const [lo, la, v] = p.value;
            return `${p.name ? `<b>${p.name}</b><br/>` : ""}Lat: ${la.toFixed(4)}, Lon: ${lo.toFixed(4)}${valKey ? `<br/>${valKey}: ${formatNumber(v)}` : ""}`;
          },
        },
        geo: {
          map: activeMapId,
          roam: true,
          center,
          zoom: autoZoom,
          itemStyle: {
            areaColor: tokens.bgPrimary,
            borderColor: tokens.border,
            borderWidth: 1,
          },
          emphasis: {
            label: { show: false },
            itemStyle: { areaColor: "#1e293b" },
          },
        },
        series: [
          {
            type: "effectScatter",
            coordinateSystem: "geo",
            rippleEffect: { brushType: "stroke", scale: 2.5 },
            symbolSize: (val) => Math.max(7, Math.min(22, 6 + ((Number(val[2]) || 0) / maxVal) * 16)),
            itemStyle: { color: tokens.accent, shadowBlur: 6, shadowColor: tokens.accent },
            data: points.map((p) => ({
              name: p.label,
              value: [p.lon, p.lat, p.val],
            })),
          },
        ],
      };
    },
    [points, valKey, activeMapId]
  );

  if (points.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-xs text-(--color-text-muted)">
        No valid lat/lon coordinates returned
      </div>
    );
  }

  const mapStyleOptions = [
    { id: "vector", label: "Vector" },
    { id: "osm", label: "OSM" },
    { id: "topo", label: "Topo" },
    { id: "hot", label: "HOT" },
    { id: "satellite", label: "Satellite" },
  ];
  const activeStyleLabel = mapStyleOptions.find((o) => o.id === mapStyle)?.label || "OSM";

  const styleSelector = (
    <div
      data-no-capture="true"
      className="absolute top-2 right-2 z-20 inline-flex items-center gap-0.5 rounded-lg border border-(--color-border) bg-(--color-bg-primary)/90 backdrop-blur-xs p-0.5 text-[10px] shadow-md transition-all"
    >
      {layersExpanded ? (
        <>
          {mapStyle === "satellite" && (
            <button
              type="button"
              onClick={() => setShowOverlays((v) => !v)}
              title="Toggle City Labels, Borders & Highways"
              className={`px-2 py-0.5 rounded-md border transition-colors cursor-pointer ${
                showOverlays
                  ? "border-sky-500/40 bg-sky-500/15 text-sky-300 font-medium"
                  : "border-transparent text-(--color-text-muted) hover:text-(--color-text-primary)"
              }`}
            >
              Borders &amp; Roads
            </button>
          )}
          {mapStyleOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setMapStyle(opt.id);
                setLayersExpanded(false);
              }}
              className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                mapStyle === opt.id
                  ? "bg-(--color-accent) text-white font-medium"
                  : "text-(--color-text-muted) hover:text-(--color-text-primary)"
              }`}
            >
              {opt.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setLayersExpanded(false)}
            title="Collapse layer selector"
            className="px-1.5 py-0.5 rounded-md text-(--color-text-muted) hover:text-(--color-text-primary) hover:bg-(--color-bg-tertiary) cursor-pointer font-mono text-[11px] leading-none"
            aria-label="Collapse map layers"
          >
            ›
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setLayersExpanded(true)}
          title="Change map layer"
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-(--color-text-primary) hover:bg-(--color-bg-tertiary) transition-colors cursor-pointer font-medium"
        >
          <span className="text-(--color-text-muted) font-mono text-[11px] leading-none">‹</span>
          <span>{activeStyleLabel}</span>
        </button>
      )}
    </div>
  );

  const isVectorReady = mapStyle !== "vector" || Boolean(activeMapId);
  if (isVectorReady) {
    const saved = sharedViewRef.current;
    const initialTileView = saved
      ? { lat: saved.lat, lon: saved.lon, zoom: saved.leafletZoom }
      : null;
    const vectorGeoJson = mapStyle === "vector" && activeMapId ? getGeoJsonMap(activeMapId) : null;
    return (
      <div className="relative w-full h-full min-h-[160px]">
        {styleSelector}
        <TileGeoMap
          points={points}
          styleMode={mapStyle}
          vectorGeoJson={vectorGeoJson}
          showOverlays={showOverlays}
          initialView={initialTileView}
          onViewChange={({ lat, lon, zoom }) => {
            saveSharedView({
              lat,
              lon,
              leafletZoom: zoom,
              echartsZoom: Number(Math.pow(2, (zoom - 1.5) / 2.2).toFixed(2)),
            });
          }}
          valKey={valKey}
          labelKey={labelKey}
          zoomPaused={zoomPaused}
          onSelectFilter={onSelectFilter}
        />
      </div>
    );
  }

  if (!activeMapId) {
    return (
      <div className="flex flex-col items-center justify-center h-full min-h-[160px] gap-2.5 text-center px-4">
        <div className="text-xs text-(--color-text-secondary)">
          No GeoJSON map installed yet ({points.length} coordinate points ready).
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setMapStyle("osm")}
            className="px-2.5 py-1.5 rounded-lg bg-(--color-accent) text-white text-xs font-medium hover:bg-(--color-accent-hover) cursor-pointer"
          >
            Use OSM View
          </button>
          <button
            type="button"
            disabled={installingWorld}
            onClick={async () => {
              setInstallingWorld(true);
              try {
                await installPresetMap("world");
              } finally {
                setInstallingWorld(false);
              }
            }}
            className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-tertiary) border border-(--color-border) text-(--color-text-primary) text-xs hover:bg-(--color-bg-elevated) cursor-pointer disabled:opacity-50"
          >
            {installingWorld ? "Installing World Map…" : "Install World Map"}
          </button>
          <button
            type="button"
            onClick={() => setManagerOpen(true)}
            className="px-2.5 py-1.5 rounded-lg bg-(--color-bg-tertiary) border border-(--color-border) text-(--color-text-primary) text-xs hover:bg-(--color-bg-elevated) cursor-pointer"
          >
            Upload Custom GeoJSON
          </button>
        </div>
        <GeoMapManagerModal isOpen={managerOpen} onClose={() => setManagerOpen(false)} />
      </div>
    );
  }

  return (
    <div className="relative w-full h-full min-h-[160px]">
      {styleSelector}
      <EChartBox
        getOption={getOption}
        zoomPaused={zoomPaused}
        onGeoRoam={({ lat, lon, zoom }) => {
          saveSharedView({
            lat,
            lon,
            echartsZoom: zoom,
            leafletZoom: Math.max(2, Math.min(18, Math.round(Math.log2(Math.max(1, zoom)) * 2.2 + 1.5))),
          });
        }}
        onPointClick={
          onSelectFilter && labelKey
            ? (params) => {
                if (params?.name) onSelectFilter(labelKey, params.name);
              }
            : undefined
        }
        className="w-full h-full min-h-[160px]"
      />
    </div>
  );
}

export function MiniDataTable({
  widgetId = null,
  data,
  mapping = {},
  activeFilter = null,
  scrollPaused = false,
  rowLimit = null,
  filterText = "",
  loadingMore = false,
  canLoadMore = false,
  onLoadMore,
  onRowClick,
}) {
  const [sortCol, setSortCol] = useSharedWidgetState(widgetId, "sortCol", null);
  const [sortAsc, setSortAsc] = useSharedWidgetState(widgetId, "sortAsc", true);
  const [wrapText, setWrapText] = useSharedWidgetState(widgetId, "wrapText", () => Boolean(mapping?.wrapText));
  const [colWidths, setColWidths] = useState(() => ({ ...(mapping?.columnWidths || {}) }));
  const [page, setPage] = useSharedWidgetState(widgetId, "page", 0);
  const [showAllRows, setShowAllRows] = useSharedWidgetState(widgetId, "showAllRows", false);
  const scrollRef = useRef(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(320);
  const [hoveredCell, setHoveredCell] = useState(null);
  const [pinnedCell, setPinnedCell] = useState(false);
  const [copiedCell, setCopiedCell] = useState(false);
  const hoverTimerRef = useRef(null);
  const hideTimerRef = useRef(null);

  const computePopoverPos = (el) => {
    const rect = el.getBoundingClientRect();
    const vw = typeof window !== "undefined" ? window.innerWidth : 1200;
    const vh = typeof window !== "undefined" ? window.innerHeight : 800;
    const maxW = 480;
    const left = Math.max(12, Math.min(rect.left, vw - maxW - 16));
    const openAbove = rect.bottom + 220 > vh && rect.top > 220;
    const top = openAbove ? Math.max(12, rect.top - 8) : Math.min(vh - 220, rect.bottom + 6);
    return { left, top, openAbove };
  };

  const scheduleCellTooltip = (col, text, el) => {
    if (pinnedCell) return;
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    if (!text || text === "NULL") {
      setHoveredCell(null);
      return;
    }
    const isClipped = el && el.scrollWidth > el.clientWidth + 2;
    const isLong = text.length > 42 || text.includes("\n");
    if (!isClipped && !isLong) {
      setHoveredCell(null);
      return;
    }
    const pos = computePopoverPos(el);
    hoverTimerRef.current = setTimeout(() => {
      setCopiedCell(false);
      setHoveredCell({ col, text, ...pos });
    }, 150);
  };

  const openPinnedCell = (col, text, el) => {
    if (!text || text === "NULL") return;
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    const pos = computePopoverPos(el);
    setCopiedCell(false);
    setPinnedCell(true);
    setHoveredCell({ col, text, ...pos });
  };

  const scheduleHideTooltip = () => {
    if (pinnedCell) return;
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      setHoveredCell(null);
    }, 120);
  };

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (mapping?.wrapText !== undefined) {
      setWrapText(Boolean(mapping.wrapText));
    }
  }, [mapping?.wrapText]);

  const startColResize = (col, e) => {
    e.preventDefault();
    e.stopPropagation();
    const th = e.currentTarget.parentElement;
    const startW = colWidths[col] || th?.getBoundingClientRect().width || 140;
    const startX = e.clientX;
    const onMove = (ev) => {
      const nextW = Math.max(60, Math.round(startW + (ev.clientX - startX)));
      setColWidths((prev) => ({ ...prev, [col]: nextW }));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const fields = data?.fields || [];
  const rows = data?.rows || [];
  const cols =
    fields.length > 0
      ? fields.map((f) => f.name)
      : rows[0]
      ? Object.keys(rows[0])
      : [];

  const compiledRegex = useMemo(() => {
    const raw = filterText.trim();
    if (!raw) return null;
    const slashMatch = raw.match(/^\/(.+)\/([imsuy]*)$/);
    try {
      const pattern = slashMatch ? slashMatch[1] : raw;
      const flags = slashMatch ? slashMatch[2] || "i" : "i";
      return new RegExp(pattern, flags);
    } catch {
      return null;
    }
  }, [filterText]);

  const processedRows = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    let list = rows;
    if (activeFilter?.field && cols.includes(activeFilter.field)) {
      list = list.filter(
        (r) => String(r[activeFilter.field] ?? "") === String(activeFilter.value)
      );
    }
    if (q) {
      if (compiledRegex) {
        list = list.filter((r) =>
          cols.some((c) => compiledRegex.test(String(r[c] ?? "")))
        );
      } else {
        list = list.filter((r) =>
          cols.some((c) => String(r[c] ?? "").toLowerCase().includes(q))
        );
      }
    }

    if (sortCol) {
      list = [...list].sort((a, b) => {
        const av = a[sortCol];
        const bv = b[sortCol];
        const an = Number(av);
        const bn = Number(bv);
        const cmp =
          !Number.isNaN(an) && !Number.isNaN(bn) && av !== "" && bv !== ""
            ? an - bn
            : String(av ?? "").localeCompare(String(bv ?? ""));
        return sortAsc ? cmp : -cmp;
      });
    }
    return list;
  }, [rows, cols, activeFilter, filterText, compiledRegex, sortCol, sortAsc]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    setViewportHeight(el.clientHeight || 320);
    const ro = new ResizeObserver((entries) => {
      const h = entries[0]?.contentRect?.height;
      if (h) setViewportHeight(h);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [cols.length, rows.length]);

  const parsedLimit = Number(mapping?.pageSize ?? rowLimit);
  const hasLimit = Number.isFinite(parsedLimit) && parsedLimit > 0;
  const pageSize = !showAllRows && hasLimit ? Math.floor(parsedLimit) : 0;

  useEffect(() => {
    setPage(0);
  }, [filterText, sortCol, sortAsc, activeFilter, pageSize]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
    setScrollTop(0);
  }, [filterText, sortCol, sortAsc, activeFilter, page]);

  if (cols.length === 0 || rows.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-xs text-(--color-text-muted)">
        No rows returned
      </div>
    );
  }

  const totalRows = processedRows.length;
  const totalPages = pageSize > 0 ? Math.max(1, Math.ceil(totalRows / pageSize)) : 1;
  const safePage = Math.min(page, totalPages - 1);
  const pageStart = pageSize > 0 ? safePage * pageSize : 0;
  const pageRows = pageSize > 0 ? processedRows.slice(pageStart, pageStart + pageSize) : processedRows;
  const pageRowCount = pageRows.length;

  const visibleCount = Math.ceil((viewportHeight || 320) / TABLE_ROW_HEIGHT) + TABLE_OVERSCAN * 2;
  const startIdx = wrapText ? 0 : Math.max(0, Math.floor(scrollTop / TABLE_ROW_HEIGHT) - TABLE_OVERSCAN);
  const endIdx = wrapText
    ? pageSize > 0
      ? pageRowCount
      : Math.min(pageRowCount, 500)
    : Math.min(pageRowCount, startIdx + visibleCount);
  const windowRows = pageRows.slice(startIdx, endIdx);
  const topPad = wrapText ? 0 : startIdx * TABLE_ROW_HEIGHT;
  const bottomPad = wrapText ? 0 : Math.max(0, (pageRowCount - endIdx) * TABLE_ROW_HEIGHT);

  const visibleStart =
    pageRowCount === 0
      ? 0
      : pageStart + (wrapText ? 1 : Math.min(pageRowCount, Math.floor(scrollTop / TABLE_ROW_HEIGHT) + 1));
  const visibleEnd =
    pageRowCount === 0
      ? 0
      : pageStart +
        (wrapText ? endIdx : Math.min(pageRowCount, Math.ceil((scrollTop + (viewportHeight || 320)) / TABLE_ROW_HEIGHT)));
  const hasCustomWidths = Object.keys(colWidths).length > 0;

  return (
    <div className="relative h-full min-h-0 flex flex-col">
      <div
        ref={scrollRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          setScrollTop(el.scrollTop);
          if (
            canLoadMore &&
            !loadingMore &&
            onLoadMore &&
            el.scrollTop + el.clientHeight >= el.scrollHeight - 48
          ) {
            onLoadMore();
          }
        }}
        className={`w-full flex-1 min-h-0 ${
          scrollPaused ? "overflow-x-auto overflow-y-hidden" : "overflow-auto"
        } border border-(--color-border) rounded-lg`}
      >
        <table className={`w-full text-left border-collapse text-xs ${hasCustomWidths ? "table-fixed" : ""}`}>
          <thead className="sticky top-0 z-10 bg-(--color-bg-tertiary) text-(--color-text-secondary)">
            <tr>
              {cols.map((c) => {
                const cw = colWidths[c];
                return (
                  <th
                    key={c}
                    style={cw ? { width: cw, minWidth: cw, maxWidth: cw } : undefined}
                    onClick={() => {
                      if (sortCol === c) setSortAsc((a) => !a);
                      else {
                        setSortCol(c);
                        setSortAsc(true);
                      }
                    }}
                    className="relative px-2 py-1 pr-3 font-medium border-b border-(--color-border) whitespace-nowrap cursor-pointer select-none hover:text-(--color-text-primary)"
                  >
                    <span className="truncate block">
                      {c} {sortCol === c ? (sortAsc ? "↑" : "↓") : ""}
                    </span>
                    <span
                      role="separator"
                      aria-orientation="vertical"
                      onPointerDown={(e) => startColResize(c, e)}
                      onClick={(e) => e.stopPropagation()}
                      title="Drag to resize column"
                      className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-(--color-accent)/60 transition-colors"
                    />
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {totalRows === 0 ? (
              <tr>
                <td
                  colSpan={cols.length}
                  className="px-2 py-4 text-center text-xs text-(--color-text-muted)"
                >
                  No matching rows
                </td>
              </tr>
            ) : (
              <>
                {topPad > 0 && (
                  <tr aria-hidden="true" style={{ height: topPad }}>
                    <td colSpan={cols.length} className="p-0 border-0" />
                  </tr>
                )}
                {windowRows.map((row, offset) => (
                  <tr
                    key={startIdx + offset}
                    style={wrapText ? undefined : { height: TABLE_ROW_HEIGHT }}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={`border-b border-(--color-border)/50 last:border-b-0 hover:bg-(--color-bg-tertiary)/40 ${
                      onRowClick ? "cursor-pointer" : ""
                    }`}
                  >
                    {cols.map((c) => {
                      const cw = colWidths[c];
                      const cellText =
                        row[c] === null || row[c] === undefined ? "NULL" : String(row[c]);
                      const isImageDataUrl = cellText.startsWith("data:image/");
                      const isAudioDataUrl = cellText.startsWith("data:audio/");
                      const isVideoDataUrl = cellText.startsWith("data:video/");
                      const isPdfDataUrl = cellText.startsWith("data:application/pdf");
                      return (
                        <td
                          key={c}
                          style={cw ? { width: cw, minWidth: cw, maxWidth: cw } : undefined}
                          onMouseEnter={(e) => scheduleCellTooltip(c, cellText, e.currentTarget)}
                          onMouseLeave={scheduleHideTooltip}
                          onClick={(e) => {
                            if (cellText.startsWith("data:")) {
                              e.stopPropagation();
                              openPinnedCell(c, cellText, e.currentTarget);
                            }
                          }}
                          className={`px-2 font-mono text-(--color-text-primary) ${
                            wrapText
                              ? "py-1.5 whitespace-normal break-words align-top"
                              : cw
                              ? "py-0.5 whitespace-nowrap truncate"
                              : "py-0.5 whitespace-nowrap max-w-[320px] truncate"
                          }`}
                        >
                          {isImageDataUrl ? (
                            <img
                              src={cellText}
                              alt={c}
                              className="h-5 w-8 object-cover rounded border border-(--color-border) inline-block align-middle bg-black/20"
                            />
                          ) : isAudioDataUrl ? (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 text-[10px]">
                              Audio
                            </span>
                          ) : isVideoDataUrl ? (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-purple-500/15 border border-purple-500/30 text-purple-300 text-[10px]">
                              Video
                            </span>
                          ) : isPdfDataUrl ? (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[10px]">
                              PDF
                            </span>
                          ) : (
                            cellText
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                {bottomPad > 0 && (
                  <tr aria-hidden="true" style={{ height: bottomPad }}>
                    <td colSpan={cols.length} className="p-0 border-0" />
                  </tr>
                )}
              </>
            )}
          </tbody>
        </table>
      </div>
      {totalRows > 0 && (
        <div className="flex items-center justify-between px-1 pt-1 text-[10px] text-(--color-text-muted) font-mono shrink-0 gap-2">
          <span>
            Rows {visibleStart}–{visibleEnd} of {totalRows.toLocaleString()}
          </span>
          <div className="flex items-center gap-2">
            {loadingMore && (
              <span className="text-(--color-accent) animate-pulse">Loading more…</span>
            )}
            {totalRows !== rows.length && (
              <span>Filtered from {rows.length.toLocaleString()}</span>
            )}
            {hasLimit && totalRows > Math.floor(parsedLimit) && (
              <div className="flex items-center gap-1">
                {!showAllRows && (
                  <>
                    <button
                      type="button"
                      disabled={safePage === 0}
                      onClick={() => setPage((p) => Math.max(0, p - 1))}
                      title="Previous page"
                      className="px-1.5 py-0.5 rounded border border-(--color-border) bg-(--color-bg-primary) text-[10px] disabled:opacity-40 cursor-pointer disabled:cursor-default hover:text-(--color-text-primary)"
                    >
                      ‹
                    </button>
                    <span className="px-1">
                      {safePage + 1}/{totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safePage >= totalPages - 1}
                      onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                      title="Next page"
                      className="px-1.5 py-0.5 rounded border border-(--color-border) bg-(--color-bg-primary) text-[10px] disabled:opacity-40 cursor-pointer disabled:cursor-default hover:text-(--color-text-primary)"
                    >
                      ›
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setShowAllRows((v) => !v)}
                  title={showAllRows ? `Paginate (${Math.floor(parsedLimit)}/page)` : "Show all rows"}
                  className={`px-1.5 py-0.5 rounded border text-[10px] cursor-pointer transition-colors ${
                    showAllRows
                      ? "bg-(--color-accent)/15 border-(--color-accent)/40 text-(--color-accent)"
                      : "bg-(--color-bg-primary) border-(--color-border) text-(--color-text-muted) hover:text-(--color-text-primary)"
                  }`}
                >
                  {showAllRows ? "All" : `${Math.floor(parsedLimit)}/pg`}
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => setWrapText((v) => !v)}
              title="Toggle word wrap"
              className={`px-1.5 py-0.5 rounded border text-[10px] cursor-pointer transition-colors ${
                wrapText
                  ? "bg-(--color-accent)/15 border-(--color-accent)/40 text-(--color-accent)"
                  : "bg-(--color-bg-primary) border-(--color-border) text-(--color-text-muted) hover:text-(--color-text-primary)"
              }`}
            >
              Wrap: {wrapText ? "ON" : "OFF"}
            </button>
          </div>
        </div>
      )}
      {hoveredCell && (
        <div
          onMouseEnter={() => {
            if (hideTimerRef.current) {
              clearTimeout(hideTimerRef.current);
              hideTimerRef.current = null;
            }
          }}
          onMouseLeave={scheduleHideTooltip}
          style={{
            left: hoveredCell.left,
            top: hoveredCell.top,
            transform: hoveredCell.openAbove ? "translateY(-100%)" : undefined,
          }}
          className="fixed z-50 w-[min(480px,calc(100vw-24px))] rounded-lg border border-(--color-border) bg-(--color-bg-elevated) shadow-2xl overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-(--color-border)/70 bg-(--color-bg-secondary) text-[10px] font-mono text-(--color-text-secondary)">
            <span className="truncate font-semibold">{hoveredCell.col}</span>
            <div className="flex items-center gap-1 shrink-0">
              {hoveredCell.text.startsWith("data:") && (
                <a
                  href={hoveredCell.text}
                  download={`capture_${hoveredCell.col}`}
                  className="px-1.5 py-0.5 rounded border border-(--color-border) bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) text-(--color-text-primary) cursor-pointer"
                >
                  Download
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(hoveredCell.text);
                  setCopiedCell(true);
                  setTimeout(() => setCopiedCell(false), 1500);
                }}
                className="px-1.5 py-0.5 rounded border border-(--color-border) bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) text-(--color-text-primary) cursor-pointer"
              >
                {copiedCell ? "Copied!" : "Copy"}
              </button>
              <button
                type="button"
                onClick={() => setPinnedCell((p) => !p)}
                className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                  pinnedCell
                    ? "bg-(--color-accent)/20 border-(--color-accent)/50 text-(--color-accent)"
                    : "border-(--color-border) bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) text-(--color-text-muted)"
                }`}
                title={pinnedCell ? "Unpin popover" : "Pin popover open"}
              >
                {pinnedCell ? "Pinned" : "Pin"}
              </button>
              {pinnedCell && (
                <button
                  type="button"
                  onClick={() => {
                    setPinnedCell(false);
                    setHoveredCell(null);
                  }}
                  className="px-1.5 py-0.5 rounded border border-(--color-border) bg-(--color-bg-primary) hover:text-(--color-error) text-(--color-text-muted) cursor-pointer"
                  title="Close"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
          {hoveredCell.text.startsWith("data:image/") ? (
            <div className="p-2.5 bg-(--color-bg-primary) flex items-center justify-center">
              <img
                src={hoveredCell.text}
                alt={hoveredCell.col}
                className="max-w-full max-h-56 object-contain rounded border border-(--color-border)/50"
              />
            </div>
          ) : hoveredCell.text.startsWith("data:audio/") ? (
            <div className="p-3 bg-(--color-bg-primary) flex items-center justify-center">
              <audio controls src={hoveredCell.text} className="w-full" />
            </div>
          ) : hoveredCell.text.startsWith("data:video/") ? (
            <div className="p-2.5 bg-(--color-bg-primary) flex items-center justify-center">
              <video controls src={hoveredCell.text} className="max-w-full max-h-56 rounded" />
            </div>
          ) : hoveredCell.text.startsWith("data:application/pdf") ? (
            <div className="p-2 bg-(--color-bg-primary)">
              <iframe
                src={hoveredCell.text}
                title={hoveredCell.col}
                className="w-full h-56 rounded border border-(--color-border)/50 bg-white"
              />
            </div>
          ) : (
            <pre className="p-2.5 text-[11px] font-mono text-(--color-text-primary) whitespace-pre-wrap break-all overflow-auto max-h-56 leading-relaxed">
              {hoveredCell.text}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
