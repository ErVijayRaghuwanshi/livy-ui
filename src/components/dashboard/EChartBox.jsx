import { useEffect, useRef, useState, useMemo } from "react";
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
import { getGlobalDashboardSettings } from "../../utils/dashboardSettings";
import {
  DEFAULT_CHART_PALETTE,
  resolveActiveChartTheme,
  getThemePalette,
  ensureThemeRegistered,
} from "../../utils/chartThemes";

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

export const ECHART_PALETTE = DEFAULT_CHART_PALETTE;

function readThemeTokens(palette = DEFAULT_CHART_PALETTE) {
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
      palette,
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
    palette,
  };
}

let previewSeq = 0;

export default function EChartBox({
  getOption,
  onPointClick,
  onGeoRoam,
  zoomPaused = false,
  themeOverride = null,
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
  const previewKeyRef = useRef(null);
  if (themeOverride && !previewKeyRef.current) {
    previewSeq += 1;
    previewKeyRef.current = `__livy_preview_${previewSeq}`;
  }

  const [themeTick, setThemeTick] = useState(0);
  const [chartSettings, setChartSettings] = useState(() => {
    const s = getGlobalDashboardSettings();
    return {
      activeChartTheme: s.activeChartTheme || "livy-default",
      customChartThemes: Array.isArray(s.customChartThemes) ? s.customChartThemes : [],
    };
  });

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

  // Watch global dashboard settings changes for live chart theme switching
  useEffect(() => {
    if (themeOverride) return;
    const onSettingsChanged = (e) => {
      const s = e?.detail || getGlobalDashboardSettings();
      setChartSettings({
        activeChartTheme: s.activeChartTheme || "livy-default",
        customChartThemes: Array.isArray(s.customChartThemes) ? s.customChartThemes : [],
      });
    };
    window.addEventListener("livy-dashboard-settings-changed", onSettingsChanged);
    return () => window.removeEventListener("livy-dashboard-settings-changed", onSettingsChanged);
  }, [themeOverride]);

  const resolvedTheme = useMemo(() => {
    if (themeOverride && typeof themeOverride === "object") {
      return {
        id: previewKeyRef.current || "__livy_preview",
        name: "Preview",
        theme: themeOverride,
      };
    }
    return resolveActiveChartTheme(
      chartSettings.activeChartTheme,
      chartSettings.customChartThemes
    );
  }, [themeOverride, chartSettings]);

  const themePalette = useMemo(() => getThemePalette(resolvedTheme), [resolvedTheme]);
  const themeSig = useMemo(
    () => `${resolvedTheme.id}:${JSON.stringify(resolvedTheme.theme || {})}`,
    [resolvedTheme]
  );

  // Initialize ECharts instance + ResizeObserver (re-inits when registered theme changes)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const regKey = resolvedTheme.id || "livy-default";
    ensureThemeRegistered(echarts, regKey, resolvedTheme.theme);
    const chart = echarts.init(el, regKey, { renderer: "canvas" });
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

    // Apply current option right after re-init
    if (typeof getOption === "function") {
      const tokens = readThemeTokens(themePalette);
      const option = getOption(tokens);
      chart.setOption(option, { notMerge: true, lazyUpdate: true });
    }

    return () => {
      el.removeEventListener("wheel", handleWheelCapture, { capture: true });
      ro.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [themeSig]);

  // Update option whenever data/config/app dark-light theme changes
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || chart.isDisposed() || typeof getOption !== "function") return;
    const tokens = readThemeTokens(themePalette);
    const option = getOption(tokens);
    chart.setOption(option, { notMerge: true, lazyUpdate: true });
  }, [getOption, themeTick, themePalette]);

  return <div ref={containerRef} className={className} />;
}
