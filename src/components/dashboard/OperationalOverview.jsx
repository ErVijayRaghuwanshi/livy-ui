import { Cpu, Database, Activity, CheckCircle2, AlertCircle, RefreshCw } from "lucide-react";
import { useLivy } from "../../context/LivyContext";
import { DATA_SOURCE_TYPES } from "../../utils/constants";
import { isNonSqlWidget } from "../../utils/dashboardSchema";

export default function OperationalOverview({ widgets = [], runtimeByWidget = {} }) {
  const {
    hosts,
    activeHost,
    sessionId,
    sessionState,
    sessions,
    isServerReachable,
    fetchSessions,
  } = useLivy();

  const dorisHosts = hosts.filter(
    (h) => h.type === DATA_SOURCE_TYPES.DORIS || h.engine === "doris"
  );
  const sparkHosts = hosts.filter(
    (h) => h.type !== DATA_SOURCE_TYPES.DORIS && h.engine !== "doris"
  );

  const sqlWidgets = widgets.filter((w) => !isNonSqlWidget(w));
  const errorCount = sqlWidgets.filter((w) => runtimeByWidget[w.id]?.error).length;
  const latencies = sqlWidgets
    .map((w) => runtimeByWidget[w.id]?.result?.executionTimeMs ?? w.cachedResult?.executionTimeMs)
    .filter((v) => typeof v === "number" && v > 0);
  const avgLatency =
    latencies.length > 0
      ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
      : 0;

  return (
    <div className="space-y-4">
      {/* Top KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-(--color-text-muted)">
            <span>Active Host</span>
            <Cpu size={14} className="text-(--color-accent)" />
          </div>
          <div className="text-base font-semibold text-(--color-text-primary) truncate">
            {activeHost?.name || "None"}
          </div>
          <div className="text-xs font-mono text-(--color-text-muted) truncate">
            {activeHost?.url || "—"}
          </div>
        </div>

        <div className="rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-(--color-text-muted)">
            <span>Livy Session</span>
            <Activity size={14} className="text-amber-400" />
          </div>
          <div className="text-base font-semibold text-(--color-text-primary)">
            {sessionId !== null && sessionId !== undefined ? `#${sessionId}` : "No Session"}
          </div>
          <div className="text-xs text-(--color-text-muted) uppercase font-mono">
            State: {sessionState || "not_started"}
          </div>
        </div>

        <div className="rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-(--color-text-muted)">
            <span>Server Connectivity</span>
            {isServerReachable !== false ? (
              <CheckCircle2 size={14} className="text-(--color-success)" />
            ) : (
              <AlertCircle size={14} className="text-(--color-error)" />
            )}
          </div>
          <div
            className={`text-base font-semibold ${
              isServerReachable !== false ? "text-(--color-success)" : "text-(--color-error)"
            }`}
          >
            {isServerReachable !== false ? "Reachable" : "Unreachable"}
          </div>
          <div className="text-xs text-(--color-text-muted)">
            {sparkHosts.length} Spark · {dorisHosts.length} Doris configured
          </div>
        </div>

        <div className="rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-(--color-text-muted)">
            <span>Widget Telemetry</span>
            <Database size={14} className="text-emerald-400" />
          </div>
          <div className="text-base font-semibold text-(--color-text-primary)">
            {sqlWidgets.length} SQL Widgets
          </div>
          <div className="text-xs text-(--color-text-muted)">
            Avg {avgLatency}ms · {errorCount} errors
          </div>
        </div>
      </div>

      {/* Live Livy Sessions */}
      <div className="rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-(--color-text-primary)">
            Spark Livy Sessions ({sessions?.length || 0})
          </h3>
          {fetchSessions && (
            <button
              type="button"
              onClick={() => fetchSessions()}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs bg-(--color-bg-tertiary) text-(--color-text-primary) border border-(--color-border) hover:bg-(--color-bg-elevated) cursor-pointer"
            >
              <RefreshCw size={12} />
              Refresh
            </button>
          )}
        </div>

        {!sessions || sessions.length === 0 ? (
          <div className="text-xs text-(--color-text-muted) py-4">
            No active Spark Livy sessions found on the current host.
          </div>
        ) : (
          <div className="overflow-x-auto border border-(--color-border) rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-(--color-bg-tertiary) text-(--color-text-secondary)">
                <tr>
                  <th className="px-3 py-2 border-b border-(--color-border)">ID</th>
                  <th className="px-3 py-2 border-b border-(--color-border)">Name</th>
                  <th className="px-3 py-2 border-b border-(--color-border)">Kind</th>
                  <th className="px-3 py-2 border-b border-(--color-border)">State</th>
                  <th className="px-3 py-2 border-b border-(--color-border)">Proxy User</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <tr
                    key={s.id}
                    className="border-b border-(--color-border)/50 last:border-b-0 hover:bg-(--color-bg-tertiary)/40"
                  >
                    <td className="px-3 py-2 font-mono">#{s.id}</td>
                    <td className="px-3 py-2">{s.name || "—"}</td>
                    <td className="px-3 py-2 font-mono">{s.kind || "sql"}</td>
                    <td className="px-3 py-2 font-mono uppercase">{s.state}</td>
                    <td className="px-3 py-2">{s.proxyUser || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
