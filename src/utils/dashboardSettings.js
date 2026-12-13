const GLOBAL_SETTINGS_KEY = "livy-dashboard-global-settings-v1";

export const DEFAULT_GLOBAL_DASHBOARD_SETTINGS = {
  autoRunOnOpen: true,
  defaultLayoutMode: "grid",
  defaultTimeRangePreset: "all",
  defaultEngine: "auto",
  defaultLimit: "50",
  compactCards: false,
  showWidgetInfoIcon: true,
  pausePanelZoom: true,
};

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
