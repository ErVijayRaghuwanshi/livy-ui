/**
 * Global Apache ECharts Theme Registry & Helpers
 * Supports built-in presets, custom user themes, and official ECharts Theme Builder JSON import/export.
 */

export const DEFAULT_CHART_PALETTE = [
  "#0078d4",
  "#10b981",
  "#f59e0b",
  "#a855f7",
  "#ec4899",
  "#06b6d4",
];

export const BUILT_IN_CHART_THEMES = [
  {
    id: "livy-default",
    name: "Livy Default",
    description: "Inherits Livy UI Dark/Light surface tokens with crisp blue-emerald palette.",
    isBuiltIn: true,
    theme: {
      color: [...DEFAULT_CHART_PALETTE],
      backgroundColor: "transparent",
      bar: { itemStyle: { borderRadius: [4, 4, 0, 0] } },
      line: { lineStyle: { width: 2 }, smooth: false },
      pie: { radius: ["42%", "70%"] },
    },
  },
  {
    id: "vintage",
    name: "Vintage",
    description: "Warm editorial tones inspired by classic print charts.",
    isBuiltIn: true,
    theme: {
      color: ["#d87c7c", "#919e8b", "#d7ab82", "#6e7074", "#61a0a8", "#efa18d", "#787464", "#cc7e63"],
      backgroundColor: "transparent",
      bar: { itemStyle: { borderRadius: [2, 2, 0, 0] } },
      line: { lineStyle: { width: 2 }, smooth: false },
      categoryAxis: { splitLine: { show: false } },
      valueAxis: { splitLine: { show: true, lineStyle: { color: "rgba(145,158,139,0.22)" } } },
    },
  },
  {
    id: "macarons",
    name: "Macarons",
    description: "Soft pastel teal, lavender, coral, and amber palette.",
    isBuiltIn: true,
    theme: {
      color: ["#2ec7c9", "#b6a2de", "#5ab1ef", "#ffb980", "#d87a80", "#8d98b3", "#e5cf0d", "#97b552"],
      backgroundColor: "transparent",
      bar: { itemStyle: { borderRadius: [6, 6, 0, 0] } },
      line: { lineStyle: { width: 2.5 }, smooth: true },
      categoryAxis: { splitLine: { show: false } },
      valueAxis: { splitLine: { show: true, lineStyle: { color: "rgba(141,152,179,0.2)" } } },
    },
  },
  {
    id: "walden",
    name: "Walden",
    description: "Calm cool cyan, indigo, and sage tones for analytical views.",
    isBuiltIn: true,
    theme: {
      color: ["#3fb1e3", "#6be6c1", "#626c91", "#a0a7e6", "#c4ebad", "#96dee8"],
      backgroundColor: "transparent",
      bar: { itemStyle: { borderRadius: [3, 3, 0, 0] } },
      line: { lineStyle: { width: 2 }, smooth: true },
      categoryAxis: { splitLine: { show: false } },
      valueAxis: { splitLine: { show: true, lineStyle: { color: "rgba(98,108,145,0.22)" } } },
    },
  },
  {
    id: "chalk",
    name: "Chalk",
    description: "High-contrast vibrant accents tuned for dark dashboards.",
    isBuiltIn: true,
    theme: {
      color: ["#fc97af", "#87f7cf", "#f7f494", "#72ccff", "#f7c5a0", "#d4a4eb", "#d2f5a6", "#76f2f2"],
      backgroundColor: "transparent",
      bar: { itemStyle: { borderRadius: [4, 4, 0, 0] } },
      line: { lineStyle: { width: 2.5 }, smooth: true },
      categoryAxis: { splitLine: { show: false } },
      valueAxis: { splitLine: { show: true, lineStyle: { color: "rgba(255,255,255,0.12)" } } },
    },
  },
  {
    id: "infographic",
    name: "Infographic",
    description: "Bold crimson, amber, emerald, and cobalt presentation palette.",
    isBuiltIn: true,
    theme: {
      color: ["#c1232b", "#27727b", "#fcce10", "#e87c25", "#b5c334", "#fe8463", "#9bca63", "#fad860"],
      backgroundColor: "transparent",
      bar: { itemStyle: { borderRadius: [2, 2, 0, 0] } },
      line: { lineStyle: { width: 2.5 }, smooth: false },
      categoryAxis: { splitLine: { show: false } },
      valueAxis: { splitLine: { show: true, lineStyle: { color: "rgba(180,180,180,0.18)" } } },
    },
  },
];

export function slugifyThemeId(name, fallback = "custom-theme") {
  const cleaned = String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || fallback;
}

/**
 * Merge built-in presets with saved custom themes.
 */
export function getAllChartThemes(customThemes = []) {
  const list = Array.isArray(customThemes) ? customThemes : [];
  const normalizedCustom = list
    .filter((t) => t && t.id && t.theme && typeof t.theme === "object")
    .map((t) => ({
      ...t,
      name: t.name || t.id,
      isBuiltIn: false,
    }));
  return [...BUILT_IN_CHART_THEMES, ...normalizedCustom];
}

/**
 * Resolve the active chart theme entry, falling back safely to livy-default.
 */
export function resolveActiveChartTheme(activeId, customThemes = []) {
  const all = getAllChartThemes(customThemes);
  if (!activeId) return BUILT_IN_CHART_THEMES[0];
  return all.find((t) => t.id === activeId) || BUILT_IN_CHART_THEMES[0];
}

/**
 * Return the series color palette for the active theme.
 */
export function getThemePalette(themeEntry) {
  const colors = themeEntry?.theme?.color;
  if (Array.isArray(colors) && colors.length > 0) {
    return colors.filter((c) => typeof c === "string" && c.trim().length > 0);
  }
  return [...DEFAULT_CHART_PALETTE];
}

/**
 * Convert an ECharts theme entry into editable UI draft state.
 */
export function themeEntryToDraft(entry) {
  const theme = entry?.theme && typeof entry.theme === "object" ? entry.theme : {};
  const palette = getThemePalette(entry);
  const bg = theme.backgroundColor && theme.backgroundColor !== "transparent" ? theme.backgroundColor : "";
  const textColor = theme.textStyle?.color || "";
  const fontFamily = theme.textStyle?.fontFamily || "";
  const axisLineColor =
    theme.categoryAxis?.axisLine?.lineStyle?.color ||
    theme.valueAxis?.axisLine?.lineStyle?.color ||
    "";
  const splitLineShow = theme.valueAxis?.splitLine?.show !== false;
  const splitLineColor = theme.valueAxis?.splitLine?.lineStyle?.color || "";
  const barRadiusRaw = theme.bar?.itemStyle?.borderRadius;
  const barRadius = Array.isArray(barRadiusRaw)
    ? Number(barRadiusRaw[0]) || 0
    : Number(barRadiusRaw) || 0;
  const lineWidth = Number(theme.line?.lineStyle?.width) || 2;
  const lineSmooth = Boolean(theme.line?.smooth);
  const tooltipBg = theme.tooltip?.backgroundColor || "";
  const tooltipBorder = theme.tooltip?.borderColor || "";
  const tooltipText = theme.tooltip?.textStyle?.color || "";

  return {
    id: entry?.isBuiltIn ? "" : entry?.id || "",
    name: entry?.isBuiltIn ? `${entry.name} Copy` : entry?.name || "Custom Theme",
    palette: [...palette],
    inheritBg: !bg,
    backgroundColor: bg || "#121314",
    inheritText: !textColor,
    textColor: textColor || "#bcbebf",
    fontFamily,
    axisLineColor,
    splitLineShow,
    splitLineColor,
    barRadius: Math.min(12, Math.max(0, barRadius)),
    lineWidth: Math.min(5, Math.max(1, lineWidth)),
    lineSmooth,
    inheritTooltip: !tooltipBg && !tooltipBorder && !tooltipText,
    tooltipBg: tooltipBg || "#18191a",
    tooltipBorder: tooltipBorder || "#242526",
    tooltipText: tooltipText || "#bcbebf",
  };
}

/**
 * Convert editable UI draft state into standard Apache ECharts theme JSON.
 */
export function buildThemeFromEditorState(draft) {
  const colors = (Array.isArray(draft?.palette) ? draft.palette : [])
    .map((c) => String(c || "").trim())
    .filter(Boolean);

  const theme = {
    color: colors.length > 0 ? colors : [...DEFAULT_CHART_PALETTE],
    backgroundColor: draft?.inheritBg ? "transparent" : draft?.backgroundColor || "transparent",
    bar: {
      itemStyle: {
        borderRadius:
          Number(draft?.barRadius) > 0
            ? [Number(draft.barRadius), Number(draft.barRadius), 0, 0]
            : 0,
      },
    },
    line: {
      lineStyle: {
        width: Math.min(5, Math.max(1, Number(draft?.lineWidth) || 2)),
      },
      smooth: Boolean(draft?.lineSmooth),
    },
    categoryAxis: {
      splitLine: { show: false },
      ...(draft?.axisLineColor
        ? { axisLine: { lineStyle: { color: draft.axisLineColor } } }
        : {}),
    },
    valueAxis: {
      splitLine: {
        show: draft?.splitLineShow !== false,
        ...(draft?.splitLineColor ? { lineStyle: { color: draft.splitLineColor } } : {}),
      },
      ...(draft?.axisLineColor
        ? { axisLine: { lineStyle: { color: draft.axisLineColor } } }
        : {}),
    },
  };

  if ((!draft?.inheritText && draft?.textColor) || draft?.fontFamily?.trim()) {
    theme.textStyle = {
      ...(!draft?.inheritText && draft?.textColor ? { color: draft.textColor } : {}),
      ...(draft?.fontFamily?.trim() ? { fontFamily: draft.fontFamily.trim() } : {}),
    };
  }

  if (!draft?.inheritTooltip) {
    theme.tooltip = {
      ...(draft?.tooltipBg ? { backgroundColor: draft.tooltipBg } : {}),
      ...(draft?.tooltipBorder ? { borderColor: draft.tooltipBorder } : {}),
      ...(draft?.tooltipText ? { textStyle: { color: draft.tooltipText } } : {}),
    };
  }

  return theme;
}

/**
 * Parse and validate an imported Apache ECharts theme JSON string.
 * Supports both raw theme objects and `{ themeName, theme }` wrapper exports from the official builder.
 */
export function parseEChartsThemeJson(rawText, fallbackName = "Imported Theme") {
  if (!rawText || typeof rawText !== "string") {
    throw new Error("Theme JSON is empty.");
  }
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    throw new Error(`Invalid JSON: ${err.message}`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Theme JSON must be an object.");
  }

  const isWrapped = parsed.theme && typeof parsed.theme === "object" && !Array.isArray(parsed.theme);
  const themeObj = isWrapped ? parsed.theme : parsed;
  const name = String(
    (isWrapped ? parsed.themeName : parsed.name) || fallbackName
  ).trim() || fallbackName;

  if (!themeObj.color && !themeObj.backgroundColor && !themeObj.textStyle && !themeObj.bar && !themeObj.line) {
    throw new Error("JSON does not look like an Apache ECharts theme (missing color/style keys).");
  }

  return {
    name,
    theme: {
      ...themeObj,
      color:
        Array.isArray(themeObj.color) && themeObj.color.length > 0
          ? themeObj.color.filter((c) => typeof c === "string" && c.trim())
          : [...DEFAULT_CHART_PALETTE],
    },
  };
}

/**
 * Safely register an ECharts theme under the given key.
 */
export function ensureThemeRegistered(echartsLib, themeKey, themeObj) {
  if (!echartsLib || typeof echartsLib.registerTheme !== "function" || !themeKey) return;
  try {
    echartsLib.registerTheme(themeKey, themeObj && typeof themeObj === "object" ? themeObj : {});
  } catch {
    // ignore registration failure and let ECharts use default styling
  }
}
