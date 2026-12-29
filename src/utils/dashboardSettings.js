const GLOBAL_SETTINGS_KEY = "livy-dashboard-global-settings-v1";

export const DEFAULT_GLOBAL_DASHBOARD_SETTINGS = {
  autoRunOnOpen: true,
  defaultLayoutMode: "grid",
  defaultTimeRangePreset: "all",
  defaultEngine: "auto",
  defaultLimit: "50",
  refreshIntervalPresets: "15s, 30s, 1m, 5m",
  defaultRefreshIntervalSec: 0,
  compactCards: false,
  showWidgetInfoIcon: true,
  pausePanelZoom: true,
  activeChartTheme: "livy-default",
  customChartThemes: [],
};

/**
 * Parses a comma-separated refresh interval preset string (e.g. "5s, 15s, 1m, 5m")
 * into sorted, deduplicated `{ sec, label }` entries.
 * @param {string|string[]} raw
 * @returns {Array<{ sec: number, label: string }>}
 */
export function parseRefreshPresets(raw) {
  const str = Array.isArray(raw)
    ? raw.join(",")
    : String(raw || DEFAULT_GLOBAL_DASHBOARD_SETTINGS.refreshIntervalPresets);
  const tokens = str
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const bySec = new Map();
  for (const tok of tokens) {
    const m = tok.match(/^(\d+(?:\.\d+)?)\s*([smh]?)$/i);
    if (!m) continue;
    const num = Number(m[1]);
    if (!Number.isFinite(num) || num <= 0) continue;
    const unit = (m[2] || "s").toLowerCase();
    const mult = unit === "h" ? 3600 : unit === "m" ? 60 : 1;
    const sec = Math.max(1, Math.round(num * mult));
    const label =
      sec % 3600 === 0
        ? `${sec / 3600}h`
        : sec % 60 === 0
        ? `${sec / 60}m`
        : `${sec}s`;
    bySec.set(sec, label);
  }
  if (bySec.size === 0) {
    return [
      { sec: 15, label: "15s" },
      { sec: 30, label: "30s" },
      { sec: 60, label: "1m" },
      { sec: 300, label: "5m" },
    ];
  }
  return Array.from(bySec.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([sec, label]) => ({ sec, label }));
}

/**
 * Reads global dashboard preferences from localStorage merged with defaults.
 * @returns {typeof DEFAULT_GLOBAL_DASHBOARD_SETTINGS}
 */
export function getGlobalDashboardSettings() {
  try {
    const raw = localStorage.getItem(GLOBAL_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_GLOBAL_DASHBOARD_SETTINGS };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ...DEFAULT_GLOBAL_DASHBOARD_SETTINGS };
    }
    return { ...DEFAULT_GLOBAL_DASHBOARD_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_GLOBAL_DASHBOARD_SETTINGS };
  }
}

/**
 * Persists global dashboard preferences and notifies listeners.
 * @param {Partial<typeof DEFAULT_GLOBAL_DASHBOARD_SETTINGS>} patch
 * @returns {typeof DEFAULT_GLOBAL_DASHBOARD_SETTINGS}
 */
export function saveGlobalDashboardSettings(patch = {}) {
  const next = { ...getGlobalDashboardSettings(), ...patch };
  try {
    localStorage.setItem(GLOBAL_SETTINGS_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent("livy-dashboard-settings-changed", { detail: next }));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

/**
 * Create or update a saved custom ECharts theme in global dashboard settings.
 * @param {{ id: string, name: string, theme: object }} entry
 * @param {boolean} activate
 * @returns {typeof DEFAULT_GLOBAL_DASHBOARD_SETTINGS}
 */
export function saveCustomChartTheme(entry, activate = false) {
  const cur = getGlobalDashboardSettings();
  const list = Array.isArray(cur.customChartThemes) ? [...cur.customChartThemes] : [];
  const nextEntry = {
    id: entry.id,
    name: entry.name,
    theme: entry.theme,
    updatedAt: Date.now(),
  };
  const idx = list.findIndex((t) => t.id === entry.id);
  if (idx >= 0) list[idx] = nextEntry;
  else list.push(nextEntry);
  return saveGlobalDashboardSettings({
    customChartThemes: list,
    ...(activate ? { activeChartTheme: entry.id } : {}),
  });
}

/**
 * Delete a saved custom ECharts theme. Falls back to "livy-default" if currently active.
 * @param {string} id
 * @returns {typeof DEFAULT_GLOBAL_DASHBOARD_SETTINGS}
 */
export function deleteCustomChartTheme(id) {
  const cur = getGlobalDashboardSettings();
  const list = (Array.isArray(cur.customChartThemes) ? cur.customChartThemes : []).filter(
    (t) => t.id !== id
  );
  const activeChartTheme =
    cur.activeChartTheme === id ? "livy-default" : cur.activeChartTheme;
  return saveGlobalDashboardSettings({
    customChartThemes: list,
    activeChartTheme,
  });
}

/**
 * Resets global dashboard preferences back to defaults.
 * @returns {typeof DEFAULT_GLOBAL_DASHBOARD_SETTINGS}
 */
export function resetGlobalDashboardSettings() {
  try {
    localStorage.removeItem(GLOBAL_SETTINGS_KEY);
    window.dispatchEvent(
      new CustomEvent("livy-dashboard-settings-changed", {
        detail: { ...DEFAULT_GLOBAL_DASHBOARD_SETTINGS },
      })
    );
  } catch {
    // ignore
  }
  return { ...DEFAULT_GLOBAL_DASHBOARD_SETTINGS };
}
