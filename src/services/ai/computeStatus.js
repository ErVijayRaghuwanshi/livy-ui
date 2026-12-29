/**
 * Shared compute reachability helper for Livy UI Copilot.
 * Single source of truth used by AiContext, agentRunner, and subAgentTools.
 */

export function getComputeStatus({ activeEngine = "doris", livyContext = null } = {}) {
  const isDuckDB = livyContext?.isDuckDB || activeEngine === "duckdb";
  const isDoris = !isDuckDB && (livyContext?.isDoris || activeEngine === "doris");
  const isSpark = !isDuckDB && !isDoris;

  const activeHost = livyContext?.activeHost || {};
  const isOnline =
    livyContext?.isOnline ?? (typeof window !== "undefined" ? window.navigator.onLine : true);
  const isServerReachable = livyContext?.isServerReachable;
  const sessionId = livyContext?.sessionId;
  const sessionState = livyContext?.sessionState;

  const isComputeOffline = isDuckDB
    ? isServerReachable === false
    : !isOnline ||
      isServerReachable === false ||
      (isSpark &&
        (sessionId === null ||
          sessionState === "not_started" ||
          sessionState === "dead" ||
          sessionState === "killed"));

  let offlineReason = "";
  if (isDuckDB && isServerReachable === false) {
    offlineReason = "DuckDB-Wasm initialization failed";
  } else if (!isDuckDB && !isOnline) {
    offlineReason = "Browser is offline";
  } else if (!isDuckDB && isServerReachable === false) {
    offlineReason = `${isDoris ? "Apache Doris FE" : "Livy Server"} at ${activeHost.url || "cluster"} is offline or unreachable`;
  } else if (isSpark && sessionId === null) {
    offlineReason = "No active Spark session attached";
  } else if (isSpark && (sessionState === "dead" || sessionState === "killed")) {
    offlineReason = `Spark session #${sessionId} is ${sessionState}`;
  }

  return {
    isDuckDB,
    isDoris,
    isSpark,
    engineLabel: isDuckDB ? "DuckDB (In-Browser)" : isDoris ? "Apache Doris" : "Apache Spark",
    activeHost,
    isComputeOffline,
    offlineReason,
  };
}
