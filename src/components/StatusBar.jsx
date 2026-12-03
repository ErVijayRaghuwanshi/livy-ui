import { useLivy } from "../context/LivyContext";
import { SESSION_STATES, DATA_SOURCE_TYPES } from "../utils/constants";
import { getTabComputeKey, resolveTabEffectiveCompute } from "../utils/computeResolver";
import { resolveHostForEngine } from "../utils/tableCompute";
import { useSqlFiles } from "../context/SqlFilesContext";
import { useSettings } from "../context/SettingsContext";
import { Keyboard, History, AlertCircle, Check, WrapText } from "lucide-react";
import { getLanguageForFile } from "./SqlEditor";

const stateLabels = {
  [SESSION_STATES.NOT_STARTED]: "No Session",
  [SESSION_STATES.STARTING]: "Starting…",
  [SESSION_STATES.IDLE]: "Idle",
  [SESSION_STATES.BUSY]: "Busy",
  [SESSION_STATES.ERROR]: "Error",
  [SESSION_STATES.DEAD]: "Dead",
  [SESSION_STATES.KILLED]: "Killed",
  [SESSION_STATES.SHUTTING_DOWN]: "Shutting Down",
  [SESSION_STATES.SUCCESS]: "Success",
};

const stateColors = {
  [SESSION_STATES.NOT_STARTED]: "bg-gray-500",
  [SESSION_STATES.STARTING]: "bg-yellow-500",
  [SESSION_STATES.IDLE]: "bg-green-500",
  [SESSION_STATES.BUSY]: "bg-blue-500",
  [SESSION_STATES.ERROR]: "bg-red-500",
  [SESSION_STATES.DEAD]: "bg-red-700",
  [SESSION_STATES.KILLED]: "bg-red-700",
  [SESSION_STATES.SHUTTING_DOWN]: "bg-orange-500",
  [SESSION_STATES.SUCCESS]: "bg-green-500",
};

function getLanguageLabel(fileName = "", isDoris = false) {
  const lang = getLanguageForFile(fileName);
  if (lang === "sql") {
    return isDoris ? "Doris SQL" : "Spark SQL";
  }
  if (lang === "markdown") return "Markdown";
  if (lang === "json") return "JSON";
  if (lang === "python") return "Python";
  if (lang === "shell") return "Shell";
  return "Plain Text";
}

export default function StatusBar({
  cursorPosition,
  syntaxErrors = [],
  onJumpToFirstError,
  onShowShortcuts,
  onShowHistory,
  wordWrap,
  onToggleWordWrap,
  isSqlValidationEnabled = true,
  onToggleSqlValidation,
  onGotoLine,
  isHiddenOnMobile = false,
}) {
  const { activeHost, hosts, sessionId, sessionState, isOnline, isServerReachable, isDoris, isSpark, refreshSession, unstickSession, tabComputeMap, tableComputeMap, intentMemory, setTabCompute } = useLivy();
  const { activeResult, activeFile, autoSave, toggleAutoSave } = useSqlFiles();
  const { settings } = useSettings();

  const dorisDb = activeHost.database || settings["doris.defaultDatabase"] || "demo_db";

  const rowCount = activeResult?.status === "ok" && activeResult?.data?.["application/json"]
    ? activeResult.data["application/json"].data?.length ?? null
    : null;

  return (
    <div
      aria-hidden={isHiddenOnMobile || undefined}
      inert={isHiddenOnMobile || undefined}
      className={`flex items-center justify-between px-3 bg-(--color-bg-workbench) border-(--color-border) shrink-0 text-[11px] text-(--color-text-muted) select-none overflow-hidden gap-3 transition-[max-height,opacity,padding] duration-150 ease-out ${
        isHiddenOnMobile
          ? "max-h-0 py-0 border-t-0 opacity-0 pointer-events-none sm:max-h-none sm:py-1 sm:border-t sm:opacity-100 sm:pointer-events-auto"
          : "max-h-10 py-1 border-t opacity-100"
      }`}
    >
      {/* Left */}
      <div className="flex items-center gap-3 min-w-0 shrink overflow-hidden">
        {/* Session state / Engine readiness */}
        {isDoris ? (
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-600" />
            {/* <span className={`w-1.5 h-1.5 rounded-full ${stateColors[sessionState] || "bg-gray-500"}`} /> */}
            <span className="text-cyan-600 font-medium">
              🐬 {dorisDb}
            </span>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => sessionId !== null && (unstickSession ? unstickSession(sessionId) : refreshSession(sessionId))}
            className="flex items-center gap-1.5 hover:text-(--color-text-primary) transition-colors cursor-pointer group"
            title={
              sessionId !== null
                ? `Session #${sessionId} (${stateLabels[sessionState] || sessionState}) · Click to sync/unstick status from Livy`
                : "No active Spark session"
            }
          >
            <span className={`w-1.5 h-1.5 rounded-full ${stateColors[sessionState] || "bg-gray-500"}`} />
            <span className="group-hover:underline">
              {sessionId !== null ? `Session #${sessionId}` : "No Session"}
              {" · "}
              {stateLabels[sessionState] || sessionState}
            </span>
            {sessionState === SESSION_STATES.BUSY && (
              <span className="text-[9px] px-1 py-0.2 rounded bg-(--color-accent)/15 text-(--color-accent) font-medium">Sync</span>
            )}
          </button>
        )}

        {/* Host */}
        <span className="hidden md:flex text-(--color-text-muted)/70 items-center gap-1">
          <span>{isDoris ? "🐬" : "⚡"}</span>
          <span>{activeHost.name}</span>
        </span>

        {/* Connection status */}
        <div className="flex items-center gap-1.5 shrink-0" title={
          !isOnline
            ? "Browser Offline: running on cached PWA app shell"
            : isServerReachable === false
              ? `${isDoris ? "Apache Doris FE" : "Livy Server"} down/unreachable`
              : `${isDoris ? "Apache Doris FE" : "Livy Server"} connected`
        }>
          <span className={`w-1.5 h-1.5 rounded-full ${!isOnline
              ? "bg-gray-500"
              : isServerReachable === false
                ? "bg-rose-500 animate-pulse"
                : isServerReachable === null
                  ? "bg-amber-500 animate-pulse"
                  : "bg-green-500"
            }`} />
          <span className="hidden sm:inline text-[10px] text-(--color-text-muted)/70">
            {!isOnline ? "Offline" : isServerReachable === false ? (isDoris ? "Doris Unreachable" : "Server Down") : "Connected"}
          </span>
        </div>

        {/* SQL Syntax Status */}
        {activeFile && (
          !isSqlValidationEnabled ? (
            <button
              onClick={onToggleSqlValidation}
              className="flex items-center gap-1 px-1.5 py-0.5 rounded text-(--color-text-muted) hover:text-(--color-text-primary) hover:bg-(--color-bg-tertiary)/40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="SQL Validation is OFF (Click or press Alt+Shift+V to enable)"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-gray-500" />
              <span className="hidden sm:inline">Validation: OFF</span>
            </button>
          ) : syntaxErrors && syntaxErrors.length > 0 ? (
            <button
              onClick={onJumpToFirstError}
              className="flex items-center gap-1 px-1.5 py-0.5 rounded text-(--color-error) bg-(--color-error)/10 hover:bg-(--color-error)/20 transition-colors cursor-pointer font-medium whitespace-nowrap shrink-0"
              title={`${syntaxErrors.length} syntax error${syntaxErrors.length === 1 ? "" : "s"}. Click to jump to line ${syntaxErrors[0].startLine}`}
            >
              <AlertCircle size={12} className="shrink-0 text-(--color-error)" />
              <span className="hidden sm:inline">{syntaxErrors.length} {syntaxErrors.length === 1 ? "Error" : "Errors"}</span>
            </button>
          ) : (
            <button
              onClick={onToggleSqlValidation}
              className="flex items-center gap-1 px-1 py-0.5 text-(--color-success) text-[11px] hover:bg-(--color-bg-tertiary)/40 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="SQL Syntax Valid · Click to toggle validation"
            >
              <Check size={12} className="shrink-0 text-(--color-success)" />
              <span className="hidden sm:inline">SQL Valid</span>
            </button>
          )
        )}

        {/* Row count */}
        {rowCount !== null && (
          <span>{rowCount} row{rowCount !== 1 ? "s" : ""}</span>
        )}
      </div>

      {/* Right */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0 ml-auto">
        {/* Tab Compute Indicator (clickable to pin/unpin compute for active SQL tab) */}
        {activeFile && !activeFile.isSpecial && activeFile.id !== "settings" && !activeFile.name?.toLowerCase().endsWith(".md") && !activeFile.name?.toLowerCase().endsWith(".markdown") && (() => {
          const eff = resolveTabEffectiveCompute({
            file: activeFile,
            tabComputeMap,
            tableComputeMap,
            intentMemory,
            hosts,
            activeHost,
            defaultDorisDb: dorisDb,
          });
          const isEffDoris = eff.engine === DATA_SOURCE_TYPES.DORIS;
          const label =
            eff.source === "manual"
              ? `${isEffDoris ? "Doris" : "Spark"} · Tab`
              : eff.source === "table"
              ? `${isEffDoris ? "Doris" : "Spark"} · Table`
              : eff.source === "learned" || eff.source === "dialect"
              ? `${isEffDoris ? "Doris" : "Spark"} · Smart`
              : `${isEffDoris ? "Doris" : "Spark"} · Auto`;

          const handleCycle = () => {
            const key = getTabComputeKey(activeFile);
            const currentPin = tabComputeMap?.[key]?.engine || null;
            const primary = isDoris ? DATA_SOURCE_TYPES.DORIS : DATA_SOURCE_TYPES.SPARK;
            const secondary = isDoris ? DATA_SOURCE_TYPES.SPARK : DATA_SOURCE_TYPES.DORIS;
            const nextEngine = !currentPin ? primary : currentPin === primary ? secondary : null;
            if (!nextEngine) {
              setTabCompute(activeFile, null);
            } else {
              const targetHost = resolveHostForEngine(nextEngine, hosts);
              setTabCompute(activeFile, nextEngine, targetHost?.id || null, "manual");
            }
          };

          return (
            <button
              type="button"
              onClick={handleCycle}
              title={`${eff.reason} · Click to cycle tab compute (Auto / Spark / Doris)`}
              className={`hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                eff.source === "manual"
                  ? isEffDoris
                    ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/25"
                    : "bg-amber-500/15 text-amber-400 border-amber-500/30 hover:bg-amber-500/25"
                  : "bg-(--color-bg-tertiary)/50 text-(--color-text-secondary) border-(--color-border) hover:text-(--color-text-primary)"
              }`}
            >
              {label}
            </button>
          );
        })()}

        {/* Language indicator (only for non-SQL files since SQL tabs show compute pill above) */}
        {activeFile && !activeFile.isSpecial && activeFile.id !== "settings" && (activeFile.name?.toLowerCase().endsWith(".md") || activeFile.name?.toLowerCase().endsWith(".markdown")) && (
          <span className="hidden sm:inline px-1.5 py-0.5 font-medium text-[11px] text-(--color-text-muted) select-none">
            {getLanguageLabel(activeFile.name, isDoris)}
          </span>
        )}

        {/* Cursor position and selection count */}
        {cursorPosition && (
          <button
            onClick={onGotoLine}
            className="font-mono text-[11px] px-1.5 py-0.5 rounded-sm hover:text-(--color-text-primary) hover:bg-(--color-bg-tertiary)/40 transition-all cursor-pointer select-none shrink-0"
            title="Go to Line/Column (Ctrl+G / ⌘G)"
          >
            <span>Ln {cursorPosition.lineNumber}, Col {cursorPosition.column}</span>
            {cursorPosition.selectedCount > 0 && (
              <span className="hidden sm:inline text-(--color-accent) font-semibold ml-1">
                ({cursorPosition.selectedCount} selected)
              </span>
            )}
          </button>
        )}

        {/* Auto-Save Toggle */}
        <button
          onClick={toggleAutoSave}
          className="hidden sm:flex items-center gap-1.5 px-1.5 py-0.5 rounded-sm hover:text-(--color-text-primary) hover:bg-(--color-bg-tertiary)/40 transition-all cursor-pointer"
          title={`Auto-Save: ${autoSave ? "ON" : "OFF"} (Click to toggle)`}
        >
          <span className={`w-1.5 h-1.5 rounded-full transition-all duration-300 ${autoSave ? "bg-(--color-accent) shadow-[0_0_6px_rgba(96,165,250,0.6)] animate-pulse" : "bg-gray-500"}`} />
          <span>Auto-Save: <span className={autoSave ? "text-(--color-accent) font-medium" : "text-(--color-text-muted)"}>{autoSave ? "ON" : "OFF"}</span></span>
        </button>

        {/* Word Wrap Toggle */}
        <button
          onClick={onToggleWordWrap}
          className="flex items-center gap-1.5 px-1.5 py-0.5 rounded-sm hover:text-(--color-text-primary) hover:bg-(--color-bg-tertiary)/40 transition-all cursor-pointer"
          title={`Word Wrap: ${wordWrap ? "ON" : "OFF"} (Alt+Z / ⌥Z)`}
        >
          <WrapText size={11} className={wordWrap ? "text-(--color-accent)" : "text-(--color-text-muted)"} />
          {/* <span>Wrap: <span className={wordWrap ? "text-blue-400 font-medium" : "text-(--color-text-muted)"}>{wordWrap ? "ON" : "OFF"}</span></span> */}
        </button>

        {/* Query history */}
        {/* <button
          onClick={onShowHistory}
          className="flex items-center gap-1 hover:text-(--color-text-primary) transition-colors"
          title="Query History (Ctrl+Shift+H)"
        >
          <History size={11} />
        </button> */}

        {/* Keyboard shortcuts hint */}
        {/* <button
          onClick={onShowShortcuts}
          className="flex items-center gap-1 hover:text-(--color-text-primary) transition-colors"
          title="Keyboard Shortcuts (?)"
        >
          <Keyboard size={11} />
        </button> */}

      </div>
    </div>
  );
}
