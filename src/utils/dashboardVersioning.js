/**
 * Lightweight browser-persisted version history for `.dashboard.json` dashboards.
 * Stores up to MAX_VERSIONS_PER_DASHBOARD snapshots per dashboard ID in localStorage.
 */

const STORAGE_PREFIX = "livy-dashboard-versions:";
const MAX_VERSIONS_PER_DASHBOARD = 30;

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

export function deleteDashboardVersion(dashboardId, versionId) {
  if (!dashboardId || !versionId || typeof localStorage === "undefined") return [];
  const next = listDashboardVersions(dashboardId).filter((v) => v.id !== versionId);
  try {
    localStorage.setItem(getKey(dashboardId), JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function hasUnversionedChanges(dashboardId, content) {
  if (!dashboardId || typeof content !== "string") return false;
  const existing = listDashboardVersions(dashboardId);
  if (existing.length === 0) return true;
  return existing[0].content !== content;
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
    const addedItems = [];
    const removedItems = [];
    const modifiedItems = [];

    for (const [id, nw] of nextMap.entries()) {
      const pw = prevMap.get(id);
      if (!pw) {
        added.push(nw.title || id);
        addedItems.push({ id, title: nw.title || id, type: nw.type || "widget" });
      } else if (JSON.stringify(pw) !== JSON.stringify(nw)) {
        modified.push(nw.title || id);
        modifiedItems.push({ id, title: nw.title || id, type: nw.type || "widget" });
      }
    }

    for (const [id, pw] of prevMap.entries()) {
      if (!nextMap.has(id)) {
        removed.push(pw.title || id);
        removedItems.push({ id, title: pw.title || id, type: pw.type || "widget" });
      }
    }

    return { added, removed, modified, addedItems, removedItems, modifiedItems };
  } catch {
    return {
      added: [],
      removed: [],
      modified: [],
      addedItems: [],
      removedItems: [],
      modifiedItems: [],
    };
  }
}

/**
 * Generates a concise human-readable checkpoint message comparing two dashboard snapshots.
 */
export function buildAutoVersionMessage(prevContent, nextContent, fallback = "Dashboard updated") {
  const diff = summarizeDashboardDiff(prevContent, nextContent);
  const parts = [];
  if (diff.added.length === 1 && diff.modified.length === 0 && diff.removed.length === 0) {
    return `Added "${diff.added[0]}"`;
  }
  if (diff.modified.length === 1 && diff.added.length === 0 && diff.removed.length === 0) {
    return `Edited "${diff.modified[0]}"`;
  }
  if (diff.removed.length === 1 && diff.added.length === 0 && diff.modified.length === 0) {
    return `Removed "${diff.removed[0]}"`;
  }
  if (diff.added.length > 0) parts.push(`+${diff.added.length} added`);
  if (diff.modified.length > 0) parts.push(`~${diff.modified.length} edited`);
  if (diff.removed.length > 0) parts.push(`-${diff.removed.length} removed`);
  return parts.length > 0 ? parts.join(", ") : fallback;
}

/**
 * Restores or re-inserts a single widget from a saved version snapshot into currentContent
 * without overwriting other widgets or dashboard settings.
 */
export function restoreWidgetFromVersion(currentContent, versionContent, widgetId) {
  const currentObj = JSON.parse(currentContent || "{}");
  const versionObj = JSON.parse(versionContent || "{}");
  const currentWidgets = Array.isArray(currentObj.widgets) ? [...currentObj.widgets] : [];
  const versionWidgets = Array.isArray(versionObj.widgets) ? versionObj.widgets : [];

  const targetWidget = versionWidgets.find((w, i) => (w.id || String(i)) === widgetId);
  if (!targetWidget) {
    return { ok: false, error: "Widget not found in selected version.", content: currentContent };
  }

  const existingIdx = currentWidgets.findIndex((w, i) => (w.id || String(i)) === widgetId);
  if (existingIdx >= 0) {
    currentWidgets[existingIdx] = targetWidget;
  } else {
    currentWidgets.push(targetWidget);
  }

  const nextContent = JSON.stringify({ ...currentObj, widgets: currentWidgets }, null, 2) + "\n";
  return {
    ok: true,
    content: nextContent,
    widgetTitle: targetWidget.title || widgetId,
    action: existingIdx >= 0 ? "restored" : "re-added",
  };
}
