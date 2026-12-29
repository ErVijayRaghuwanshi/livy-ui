import { useState, useEffect, useMemo } from "react";
import {
  History,
  X,
  Save,
  RotateCcw,
  Download,
  Code2,
  Clock,
  Trash2,
} from "lucide-react";
import {
  listDashboardVersions,
  saveDashboardVersion,
  deleteDashboardVersion,
  summarizeDashboardDiff,
  restoreWidgetFromVersion,
} from "../../utils/dashboardVersioning";

export default function DashboardVersionModal({
  dashboard,
  onRestore,
  onClose,
}) {
  const [versions, setVersions] = useState([]);
  const [commitMsg, setCommitMsg] = useState("");
  const [previewVersionId, setPreviewVersionId] = useState(null);

  useEffect(() => {
    if (!dashboard?.id) return;
    setVersions(listDashboardVersions(dashboard.id));
  }, [dashboard?.id]);

  const handleSaveCheckpoint = (e) => {
    e.preventDefault();
    if (!dashboard?.id) return;
    saveDashboardVersion(dashboard.id, dashboard.content || "{}", {
      message: commitMsg.trim() || "Manual checkpoint",
      source: "manual",
    });
    setCommitMsg("");
    setVersions(listDashboardVersions(dashboard.id));
  };

  const handleRestoreVersion = (ver) => {
    if (!dashboard?.id || !ver?.content) return;
    saveDashboardVersion(dashboard.id, dashboard.content || "{}", {
      message: `Pre-restore backup (before v${ver.versionNum})`,
      source: "pre-restore",
    });
    onRestore?.(dashboard.id, ver.content);
    setVersions(listDashboardVersions(dashboard.id));
    onClose?.();
  };

  const handleExportVersion = (ver) => {
    const blob = new Blob([ver.content || "{}"], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const base = String(dashboard?.name || "dashboard").replace(/\.dashboard\.json$/i, "");
    a.download = `${base}_v${ver.versionNum}.dashboard.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteVersion = (ver) => {
    if (!dashboard?.id || !ver?.id) return;
    setVersions(deleteDashboardVersion(dashboard.id, ver.id));
    if (previewVersionId === ver.id) setPreviewVersionId(null);
  };

  const handleRestoreSingleWidget = (ver, widgetId, widgetTitle) => {
    if (!dashboard?.id || !ver?.content || !widgetId) return;
    try {
      const res = restoreWidgetFromVersion(dashboard.content || "{}", ver.content, widgetId);
      if (!res.ok) return;
      saveDashboardVersion(dashboard.id, dashboard.content || "{}", {
        message: `Pre-widget-restore backup (${widgetTitle})`,
        source: "pre-restore",
      });
      onRestore?.(dashboard.id, res.content);
      setVersions(listDashboardVersions(dashboard.id));
    } catch {
      // ignore invalid JSON snapshot
    }
  };

  const previewVer = useMemo(
    () => versions.find((v) => v.id === previewVersionId) || null,
    [versions, previewVersionId]
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl border border-(--color-border) bg-(--color-bg-secondary) shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-(--color-border)">
          <div className="flex items-center gap-2 min-w-0">
            <History size={15} className="text-indigo-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-(--color-text-primary) truncate">
                Version History
              </h2>
              <p className="text-[11px] font-mono text-(--color-text-muted) truncate">
                {dashboard?.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) hover:text-(--color-text-primary) cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        <form
          onSubmit={handleSaveCheckpoint}
          className="flex items-center gap-2 px-4 py-3 border-b border-(--color-border)/70 bg-(--color-bg-primary)/50"
        >
          <input
            value={commitMsg}
            onChange={(e) => setCommitMsg(e.target.value)}
            placeholder="Checkpoint message (e.g. Added reel player widget)…"
            className="flex-1 px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) border border-(--color-border) text-xs text-(--color-text-primary) outline-none focus:border-(--color-accent)"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-(--color-accent) text-white text-xs font-medium hover:bg-(--color-accent-hover) cursor-pointer shrink-0"
          >
            <Save size={12} />
            Save Version
          </button>
        </form>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {versions.length === 0 ? (
            <div className="text-center py-8 text-xs text-(--color-text-muted)">
              No saved versions yet. Click <strong>Save Version</strong> above to create a checkpoint, or replace-import a dashboard to auto-snapshot.
            </div>
          ) : (
            versions.map((ver, idx) => {
              const prevVer = versions[idx + 1];
              const diff = prevVer ? summarizeDashboardDiff(prevVer.content, ver.content) : null;
              const diffVsCurrent = summarizeDashboardDiff(dashboard?.content || "{}", ver.content);
              const isCurrent = (dashboard?.content || "") === (ver.content || "");
              const isPreviewing = previewVersionId === ver.id;

              return (
                <div
                  key={ver.id}
                  className="rounded-lg border border-(--color-border) bg-(--color-bg-primary)/70 p-3 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 text-[10px] font-mono font-semibold">
                          v{ver.versionNum}
                        </span>
                        {isCurrent && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-semibold">
                            Current
                          </span>
                        )}
                        <span className="text-xs font-medium text-(--color-text-primary)">
                          {ver.message}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-(--color-bg-tertiary) text-[10px] font-mono text-(--color-text-muted)">
                          {ver.source || "manual"}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-[10px] font-mono text-(--color-text-muted) flex-wrap">
                        <span className="inline-flex items-center gap-1">
                          <Clock size={10} />
                          {new Date(ver.createdAt).toLocaleString()}
                        </span>
                        <span>{ver.widgetCount} widgets</span>
                        {diff && (
                          <span className="flex items-center gap-1.5">
                            {diff.added.length > 0 && (
                              <span className="text-emerald-400">+{diff.added.length} added</span>
                            )}
                            {diff.modified.length > 0 && (
                              <span className="text-amber-400">~{diff.modified.length} modified</span>
                            )}
                            {diff.removed.length > 0 && (
                              <span className="text-rose-400">-{diff.removed.length} removed</span>
                            )}
                            {diff.added.length === 0 &&
                              diff.modified.length === 0 &&
                              diff.removed.length === 0 && <span>metadata updated</span>}
                          </span>
                        )}
                      </div>

                      {!isCurrent &&
                        (diffVsCurrent.addedItems.length > 0 ||
                          diffVsCurrent.modifiedItems.length > 0 ||
                          diffVsCurrent.removedItems.length > 0) && (
                          <div className="flex flex-wrap items-center gap-1 pt-1">
                            {diffVsCurrent.addedItems.map((item) => (
                              <button
                                key={`readd-${item.id}`}
                                type="button"
                                onClick={() => handleRestoreSingleWidget(ver, item.id, item.title)}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-[10px] cursor-pointer"
                                title={`Re-add "${item.title}" from v${ver.versionNum}`}
                              >
                                <RotateCcw size={9} />
                                <span>Re-add {item.title}</span>
                              </button>
                            ))}
                            {diffVsCurrent.modifiedItems.map((item) => (
                              <button
                                key={`mod-${item.id}`}
                                type="button"
                                onClick={() => handleRestoreSingleWidget(ver, item.id, item.title)}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-300 text-[10px] cursor-pointer"
                                title={`Restore "${item.title}" to its v${ver.versionNum} state`}
                              >
                                <RotateCcw size={9} />
                                <span>Restore {item.title}</span>
                              </button>
                            ))}
                          </div>
                        )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPreviewVersionId(isPreviewing ? null : ver.id)}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] cursor-pointer ${
                          isPreviewing
                            ? "border-(--color-accent) bg-(--color-accent)/15 text-(--color-accent)"
                            : "border-(--color-border) bg-(--color-bg-secondary) text-(--color-text-secondary) hover:text-(--color-text-primary)"
                        }`}
                        title="Inspect JSON"
                      >
                        <Code2 size={11} />
                        JSON
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportVersion(ver)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-(--color-border) bg-(--color-bg-secondary) text-[11px] text-(--color-text-secondary) hover:text-(--color-text-primary) cursor-pointer"
                        title="Export this version"
                      >
                        <Download size={11} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteVersion(ver)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-(--color-border) bg-(--color-bg-secondary) text-[11px] text-(--color-text-muted) hover:text-rose-400 cursor-pointer"
                        title="Delete this snapshot"
                      >
                        <Trash2 size={11} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRestoreVersion(ver)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-(--color-accent)/40 bg-(--color-accent)/10 hover:bg-(--color-accent)/20 text-[11px] text-(--color-accent) font-medium cursor-pointer"
                        title="Restore this entire version"
                      >
                        <RotateCcw size={11} />
                        Restore
                      </button>
                    </div>
                  </div>

                  {isPreviewing && previewVer && (
                    <pre className="p-2.5 rounded bg-(--color-bg-secondary) border border-(--color-border) text-[10px] font-mono text-(--color-text-secondary) overflow-auto max-h-48">
                      {previewVer.content}
                    </pre>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
