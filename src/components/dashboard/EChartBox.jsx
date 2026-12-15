import { useEffect, useRef, useState } from "react";
import * as echarts from "echarts/core";
import {
  BarChart,
  LineChart,
  PieChart,
  GaugeChart,
  HeatmapChart,
  ScatterChart,
  EffectScatterChart,
  FunnelChart,
  GraphChart,
  SankeyChart,
  TreemapChart,
  TreeChart,
  RadarChart,
  MapChart,
} from "echarts/charts";
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
  VisualMapComponent,
  DataZoomComponent,
  CalendarComponent,
  GeoComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";

echarts.use([
  BarChart,
  LineChart,
  PieChart,
  GaugeChart,
  HeatmapChart,
  ScatterChart,
  EffectScatterChart,
  FunnelChart,
  GraphChart,
  SankeyChart,
  TreemapChart,
  TreeChart,
  RadarChart,
  MapChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  VisualMapComponent,
  DataZoomComponent,
  CalendarComponent,
  GeoComponent,
  CanvasRenderer,
]);

export const ECHART_PALETTE = [
  "#0078d4",
  "#10b981",
  "#f59e0b",
  "#a855f7",
  "#ec4899",
  "#06b6d4",
];

function readThemeTokens() {
  if (typeof window === "undefined") {
    return {
      textPrimary: "#bcbebf",
      textMuted: "#707070",
      border: "#242526",
      bgPrimary: "#121314",
      accent: "#0078d4",
      success: "#89d185",
      warning: "#cca700",
      error: "#ff7b72",
    };
  }
  const styles = getComputedStyle(document.documentElement);
  const get = (name, fallback) => styles.getPropertyValue(name).trim() || fallback;
  return {
    textPrimary: get("--color-text-primary", "#bcbebf"),
    textMuted: get("--color-text-muted", "#707070"),
    border: get("--color-border", "#242526"),
    bgPrimary: get("--color-bg-primary", "#121314"),
    accent: get("--color-accent", "#0078d4"),
    success: get("--color-success", "#89d185"),
    warning: get("--color-warning", "#cca700"),
    error: get("--color-error", "#ff7b72"),
  };
}

export default function EChartBox({
  getOption,
  onPointClick,
  onGeoRoam,
  zoomPaused = false,
  className = "w-full h-full min-h-33.75",
}) {
  const containerRef = useRef(null);
  const chartRef = useRef(null);
  const onClickRef = useRef(onPointClick);
  onClickRef.current = onPointClick;
  const onGeoRoamRef = useRef(onGeoRoam);
  onGeoRoamRef.current = onGeoRoam;
  const zoomPausedRef = useRef(zoomPaused);
  zoomPausedRef.current = zoomPaused;

  const [themeTick, setThemeTick] = useState(0);

  // Watch <html> class changes for Dark/Light theme toggle
  useEffect(() => {
    const observer = new MutationObserver(() => {
      setThemeTick((t) => t + 1);
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, []);

  // Initialize ECharts instance + ResizeObserver
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = echarts.init(el, null, { renderer: "canvas" });
    chartRef.current = chart;

    chart.on("click", (params) => {
      onClickRef.current?.(params);
    });

    chart.on("georoam", () => {
      if (!onGeoRoamRef.current) return;
      const opt = chart.getOption();
      const geo0 = Array.isArray(opt?.geo) ? opt.geo[0] : opt?.geo;
      if (Array.isArray(geo0?.center) && geo0?.zoom) {
        onGeoRoamRef.current({
          lon: Number(geo0.center[0]),
          lat: Number(geo0.center[1]),
          zoom: Number(geo0.zoom),
        });
      }
    });

    // Double-click any zoomed/panned chart to reset zoom
    chart.on("dblclick", () => {
      chart.dispatchAction({ type: "restore" });
    });

    const ro = new ResizeObserver(() => {
      if (chartRef.current && !chartRef.current.isDisposed()) {
        chartRef.current.resize();
      }
    });
    ro.observe(el);

    // When panel zoom is paused, stop normal wheel events in capture phase
    // so ECharts doesn't hijack page scrolling, while still allowing
    // trackpad two-finger pinch-to-zoom (ctrlKey / metaKey).
    const handleWheelCapture = (e) => {
      if (zoomPausedRef.current && !e.ctrlKey && !e.metaKey) {
        e.stopPropagation();
      }
    };
    el.addEventListener("wheel", handleWheelCapture, { capture: true, passive: true });

    return () => {
      el.removeEventListener("wheel", handleWheelCapture, { capture: true });
      ro.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  // Update option whenever data/config/theme changes
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || chart.isDisposed() || typeof getOption !== "function") return;
    const tokens = readThemeTokens();
    const option = getOption(tokens);
    chart.setOption(option, { notMerge: true, lazyUpdate: true });
  }, [getOption, themeTick]);

  return <div ref={containerRef} className={className} />;
}
