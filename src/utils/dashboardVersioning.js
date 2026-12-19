/**
 * Lightweight browser-persisted version history for `.dashboard.json` dashboards.
 * Stores up to MAX_VERSIONS_PER_DASHBOARD snapshots per dashboard ID in localStorage.
 */

const STORAGE_PREFIX = "livy-dashboard-versions:";
const MAX_VERSIONS_PER_DASHBOARD = 25;

function getKey(dashboardId) {
  return `${STORAGE_PREFIX}${dashboardId}`;
}

export function listDashboardVersions(dashboardId) {
  if (!dashboardId || typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(getKey(dashboardId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function deleteDashboardVersions(dashboardId) {
  if (!dashboardId || typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(getKey(dashboardId));
  } catch {
    // ignore storage errors
  }
}

function countWidgets(content) {
  try {
    const parsed = JSON.parse(content || "{}");
    return Array.isArray(parsed.widgets) ? parsed.widgets.length : 0;
  } catch {
    return 0;
  }
}

/**
 * Saves a new version snapshot for a dashboard (deduplicating if identical to latest).
 */
export function saveDashboardVersion(
  dashboardId,
  content,
  { message = "Checkpoint", source = "manual" } = {}
) {
  if (!dashboardId || typeof content !== "string" || typeof localStorage === "undefined") {
    return null;
  }
  const existing = listDashboardVersions(dashboardId);
  if (existing.length > 0 && existing[0].content === content) {
    return existing[0];
  }

  const nextNum = existing.length > 0 ? (existing[0].versionNum || existing.length) + 1 : 1;
  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    versionNum: nextNum,
    createdAt: new Date().toISOString(),
    message: String(message || "Checkpoint").trim() || "Checkpoint",
    source,
    widgetCount: countWidgets(content),
    content,
  };

  const nextList = [entry, ...existing].slice(0, MAX_VERSIONS_PER_DASHBOARD);
  try {
    localStorage.setItem(getKey(dashboardId), JSON.stringify(nextList));
  } catch {
    // If quota is exceeded, trim older entries and retry once
    try {
      localStorage.setItem(getKey(dashboardId), JSON.stringify(nextList.slice(0, 8)));
    } catch {
      return null;
    }
  }
  return entry;
}

/**
 * Summarizes widget-level differences between an older snapshot and a newer snapshot.
 */
export function summarizeDashboardDiff(prevContent, nextContent) {
  try {
    const prevObj = JSON.parse(prevContent || "{}");
    const nextObj = JSON.parse(nextContent || "{}");
    const prevWidgets = Array.isArray(prevObj.widgets) ? prevObj.widgets : [];
    const nextWidgets = Array.isArray(nextObj.widgets) ? nextObj.widgets : [];

    const prevMap = new Map(prevWidgets.map((w, i) => [w.id || String(i), w]));
    const nextMap = new Map(nextWidgets.map((w, i) => [w.id || String(i), w]));

    const added = [];
    const removed = [];
    const modified = [];

    for (const [id, nw] of nextMap.entries()) {
      const pw = prevMap.get(id);
      if (!pw) {
        added.push(nw.title || id);
      } else if (JSON.stringify(pw) !== JSON.stringify(nw)) {
        modified.push(nw.title || id);
      }
    }

    for (const [id, pw] of prevMap.entries()) {
      if (!nextMap.has(id)) {
        removed.push(pw.title || id);
      }
    }

    return { added, removed, modified };
  } catch {
    return { added: [], removed: [], modified: [] };
  }
}
