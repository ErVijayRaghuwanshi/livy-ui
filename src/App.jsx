import { useState, useEffect, useRef, useCallback, lazy, Suspense } from "react";
import { ChevronDown } from "lucide-react";
import TitleBar from "./components/TitleBar";
import ActivityBar from "./components/ActivityBar";
import CommandPalette from "./components/CommandPalette";
import ConnectionModal from "./components/ConnectionModal";
import TabBar from "./components/TabBar";
import SidebarTabs from "./components/SidebarTabs";
import SidebarResizeHandle from "./components/SidebarResizeHandle";
import KeyboardShortcuts from "./components/KeyboardShortcuts";
import QueryHistory from "./components/QueryHistory";
import StatusBar from "./components/StatusBar";
import { useSqlFiles } from "./context/SqlFilesContext";
import { ToastContainer } from "./components/Toast";
import WelcomeScreen from "./components/WelcomeScreen";
import WorkspaceHome from "./components/WorkspaceHome";
import SettingsTab from "./components/SettingsTab";
import SettingsModal from "./components/SettingsModal";
import WorkspaceModal from "./components/WorkspaceModal";
import { useSettings } from "./context/SettingsContext";
import { AiProvider } from "./context/AiContext";
import PwaUpdateNotifier from "./components/PwaUpdateNotifier";
import { isDashboardFile } from "./utils/dashboardSchema";
import { playStartupChime } from "./utils/feedback";
import MobileBottomNav from "./components/MobileBottomNav";
import { useViewport } from "./hooks/useViewport";

// Lazy-load heavy workspace bundles so first-time users on Home only download a lightweight shell
const SqlEditor = lazy(() => import("./components/SqlEditor"));
const ResultTable = lazy(() => import("./components/ResultTable"));
const DashboardView = lazy(() => import("./components/dashboard/DashboardView"));
const DashboardsWorkspace = lazy(() => import("./components/dashboard/DashboardsWorkspace"));
const AiChatPanel = lazy(() => import("./components/AiChat/AiChatPanel"));
const BounceGame = lazy(() => import("./components/BounceGame"));
const SnakeGame = lazy(() => import("./components/SnakeGame"));

const WORKSPACE_MODES = new Set(["home", "sql", "dashboards"]);

function WorkspaceChunkFallback({ label = "Loading workspace…" }) {
  return (
    <div className="flex-1 flex items-center justify-center text-xs text-(--color-text-muted) select-none">
      {label}
    </div>
  );
}

const SIDEBAR_CACHE_KEY = "livy-ui-explorer-collapsed";
const THEME_CACHE_KEY = "livy-ui-theme";
const DEFAULT_RESULT_HEIGHT = 250;

export default function App() {
  const {
    activeFile,
    activeResult,
    files,
    openFiles,
    activeTabId,
    setActiveTab,
    closeFile,
    addFile,
    removeFile,
    saveFile,
    restoreLastClosedTab,
    closedTabsHistory,
    requestCloseFile,
    openSettingsTab,
    clearFileResults,
    toggleMarkdownPreview,
  } = useSqlFiles();

  const [activeGames, setActiveGames] = useState({});
  const [pendingGame, setPendingGame] = useState(null);
  const [workspaceMode, setWorkspaceMode] = useState(() => {
    try {
      const urlMode = new URLSearchParams(window.location.search).get("mode");
      if (urlMode && WORKSPACE_MODES.has(urlMode)) return urlMode;
      const saved = localStorage.getItem("livy-workspace-mode");
      if (saved && (saved === "sql" || saved === "dashboards")) return saved;
      return "home";
    } catch {
      return "home";
    }
  });
  const syncUrlHistory = useCallback((mode, dashId = null, method = "pushState") => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("mode", mode);
      if (mode === "dashboards" && dashId) {
        url.searchParams.set("dashboard", dashId);
      } else {
        url.searchParams.delete("dashboard");
      }
      if (url.search !== window.location.search) {
        const fn = method === "replaceState" ? "replaceState" : "pushState";
        window.history[fn]({ mode, dashboardId: mode === "dashboards" ? dashId || null : null }, "", url.toString());
      }
    } catch {}
  }, []);

  const [selectedDashboardId, setSelectedDashboardId] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("mode") === "dashboards") {
        if (params.has("dashboard")) {
          return params.get("dashboard") || null;
        }
      }
      return localStorage.getItem("livy-selected-dashboard-id") || null;
    } catch {
      return null;
    }
  });

  const handleSelectWorkspaceMode = useCallback((mode, remember = false) => {
    const next = WORKSPACE_MODES.has(mode) ? mode : "home";
    setWorkspaceMode(next);
    const nextDashId = next === "dashboards" ? selectedDashboardId : null;
    syncUrlHistory(next, nextDashId, "pushState");
    try {
      if (remember && (next === "sql" || next === "dashboards")) {
        localStorage.setItem("livy-workspace-mode", next);
      }
    } catch {}
  }, [selectedDashboardId, syncUrlHistory]);

  useEffect(() => {
    try {
      if (selectedDashboardId) {
        localStorage.setItem("livy-selected-dashboard-id", selectedDashboardId);
      } else {
        localStorage.removeItem("livy-selected-dashboard-id");
      }
    } catch {}
  }, [selectedDashboardId]);

  useEffect(() => {
    const onSelectDashboard = (e) => {
      if (e?.detail?.id) {
        setSelectedDashboardId(e.detail.id);
      }
    };
    window.addEventListener("livy-select-dashboard", onSelectDashboard);
    return () => window.removeEventListener("livy-select-dashboard", onSelectDashboard);
  }, []);

  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (!url.searchParams.has("mode")) {
        syncUrlHistory(workspaceMode, workspaceMode === "dashboards" ? selectedDashboardId : null, "replaceState");
      }
      window.dispatchEvent(
        new CustomEvent("livy-workspace-context-changed", {
          detail: { workspaceMode, selectedDashboardId },
        })
      );
    } catch {}
  }, [workspaceMode, selectedDashboardId, syncUrlHistory]);

  const [hideLeftBarInDashboard, setHideLeftBarInDashboard] = useState(() => {
    try {
      return localStorage.getItem("livy-dashboard-hide-leftbar") === "true";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const onPopState = () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const urlMode = params.get("mode");
        const nextMode = urlMode && WORKSPACE_MODES.has(urlMode) ? urlMode : "home";
        const nextDashId = nextMode === "dashboards" ? params.get("dashboard") || null : null;
        setWorkspaceMode(nextMode);
        if (nextMode === "dashboards") {
          setSelectedDashboardId(nextDashId);
          if (nextDashId) {
            window.dispatchEvent(new CustomEvent("livy-select-dashboard", { detail: { id: nextDashId } }));
          } else {
            setHideLeftBarInDashboard(false);
            window.dispatchEvent(new CustomEvent("livy-dashboard-show-welcome"));
          }
        }
      } catch {}
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const handleSelectDashboard = useCallback((id) => {
    setSelectedDashboardId(id);
    syncUrlHistory("dashboards", id, "pushState");
    if (id) {
      try {
        window.dispatchEvent(new CustomEvent("livy-select-dashboard", { detail: { id } }));
      } catch {}
    } else {
      setHideLeftBarInDashboard(false);
    }
  }, [syncUrlHistory]);
  const [dashboardSidebarOpen, setDashboardSidebarOpen] = useState(() => {
    try {
      const saved = localStorage.getItem("livy-dashboards-sidebar-open");
      return saved === null ? false : saved === "true";
    } catch {
      return false;
    }
  });
  const handleToggleDashboardSidebar = useCallback(() => {
    setDashboardSidebarOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("livy-dashboards-sidebar-open", String(next));
      } catch {}
      return next;
    });
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("livy-dashboard-hide-leftbar", String(hideLeftBarInDashboard));
    } catch {}
  }, [hideLeftBarInDashboard]);

  useEffect(() => {
    if (activeFile && isDashboardFile(activeFile)) {
      setSelectedDashboardId(activeFile.id);
      setWorkspaceMode("dashboards");
      closeFile(activeFile.id);
    }
  }, [activeFile, closeFile]); // 'bounce' | 'snake' | null
  const { isMobile, isCompact } = useViewport();

  const handleTriggerBounce = useCallback(() => {
    if (activeTabId) {
      setActiveGames((prev) => ({ ...prev, [activeTabId]: 'bounce' }));
    } else {
      setPendingGame('bounce');
      addFile({ name: "Retro Bounce.sql" });
    }
  }, [activeTabId, addFile]);

  const handleTriggerSnake = useCallback(() => {
    if (activeTabId) {
      setActiveGames((prev) => ({ ...prev, [activeTabId]: 'snake' }));
    } else {
      setPendingGame('snake');
      addFile({ name: "Retro Snake.sql" });
    }
  }, [activeTabId, addFile]);

  useEffect(() => {
    if (pendingGame && activeTabId) {
      setActiveGames((prev) => ({ ...prev, [activeTabId]: pendingGame }));
      setPendingGame(null);
    }
  }, [activeTabId, pendingGame]);

  const [activeSidebarTab, setActiveSidebarTab] = useState(() => {
    return localStorage.getItem("livy-active-sidebar-tab") || "files";
  });
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [commandPaletteInitialQuery, setCommandPaletteInitialQuery] = useState("");

  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    const saved = localStorage.getItem(SIDEBAR_CACHE_KEY);
    if (saved !== null) return JSON.parse(saved);
    // First-time users start with a clean workspace (left sidebar collapsed)
    return true;
  });
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_CACHE_KEY) || "dark");
  const [resultHeight, setResultHeight] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const { settings } = useSettings();
  const isAiEnabled = Boolean(settings?.["features.aiAssistant"]);
  const isGamesEnabled = Boolean(settings?.["features.games"]);

  const startupSoundPlayedRef = useRef(false);
  useEffect(() => {
    if (startupSoundPlayedRef.current) return;
    startupSoundPlayedRef.current = true;
    playStartupChime(settings);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [showConnectionModal, setShowConnectionModal] = useState(false);
  const [showWorkspaceModal, setShowWorkspaceModal] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsCategory, setSettingsCategory] = useState("commonlyUsed");

  const handleOpenSettings = useCallback((category = "commonlyUsed") => {
    setSettingsCategory(category);
    setIsSettingsOpen(true);
  }, []);
  const [cursorPosition, setCursorPosition] = useState(null);
  const [syntaxErrors, setSyntaxErrors] = useState([]);
  const [isEditorFocused, setIsEditorFocused] = useState(false);
  const editorBlurTimerRef = useRef(null);

  const handleEditorFocusChange = useCallback((focused) => {
    if (editorBlurTimerRef.current) {
      clearTimeout(editorBlurTimerRef.current);
      editorBlurTimerRef.current = null;
    }
    if (focused) {
      setIsEditorFocused(true);
    } else {
      editorBlurTimerRef.current = setTimeout(() => {
        setIsEditorFocused(false);
        editorBlurTimerRef.current = null;
      }, 120);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (editorBlurTimerRef.current) {
        clearTimeout(editorBlurTimerRef.current);
      }
    };
  }, []);

  const isSqlEditorActive = Boolean(
    activeFile &&
    activeFile.id !== "settings" &&
    !activeGames[activeFile.id]
  );

  useEffect(() => {
    if (!isMobile || !isSqlEditorActive) {
      setIsEditorFocused(false);
    }
  }, [isMobile, isSqlEditorActive]);

  // Sidebar resizing states
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = localStorage.getItem("livy-sidebar-width");
    if (saved !== null) {
      const val = parseInt(saved, 10);
      if (!isNaN(val) && val >= 180 && val <= 600) return val;
    }
    return 240; // Default width
  });
  const [isSidebarDragging, setIsSidebarDragging] = useState(false);
  const [isCornerHovered, setIsCornerHovered] = useState(false);

  // Right-side AI Copilot panel state & width
  const [isAiPanelOpen, setIsAiPanelOpen] = useState(() => {
    const saved = localStorage.getItem("livy-ai-panel-open");
    return saved !== null ? saved === "true" : false;
  });
  const [aiPanelWidth, setAiPanelWidth] = useState(() => {
    const saved = localStorage.getItem("livy-ai-panel-width");
    if (saved !== null) {
      const val = parseInt(saved, 10);
      if (!isNaN(val) && val >= 280 && val <= 750) return val;
    }
    return 380;
  });
  const [isAiDragging, setIsAiDragging] = useState(false);

  useEffect(() => {
    localStorage.setItem("livy-ai-panel-open", String(isAiPanelOpen));
  }, [isAiPanelOpen]);

  useEffect(() => {
    const onOpenCopilotWithContext = (e) => {
      setIsAiPanelOpen(true);
      const prompt = e?.detail?.prompt;
      if (prompt) {
        setTimeout(() => {
          window.dispatchEvent(new CustomEvent("livy-copilot-prefill-prompt", { detail: { prompt } }));
        }, 120);
      }
    };
    window.addEventListener("livy-open-copilot-with-context", onOpenCopilotWithContext);
    return () => window.removeEventListener("livy-open-copilot-with-context", onOpenCopilotWithContext);
  }, []);

  useEffect(() => {
    localStorage.setItem("livy-ai-panel-width", String(aiPanelWidth));
  }, [aiPanelWidth]);

  const handleAiResizePointerDown = useCallback(
    (e) => {
      e.preventDefault();
      setIsAiDragging(true);
      const startX = e.clientX;
      const startWidth = aiPanelWidth;

      const handlePointerMove = (moveEvent) => {
        const delta = startX - moveEvent.clientX;
        const newWidth = Math.min(Math.max(startWidth + delta, 280), 750);
        setAiPanelWidth(newWidth);
      };

      const handlePointerUp = () => {
        setIsAiDragging(false);
        document.removeEventListener("pointermove", handlePointerMove);
        document.removeEventListener("pointerup", handlePointerUp);
        document.removeEventListener("pointercancel", handlePointerUp);
      };

      document.addEventListener("pointermove", handlePointerMove);
      document.addEventListener("pointerup", handlePointerUp);
      document.addEventListener("pointercancel", handlePointerUp);
    },
    [aiPanelWidth]
  );

  const editorRef = useRef(null);
  const sidebarTabsRef = useRef(null);
  const prevResultHeight = useRef(DEFAULT_RESULT_HEIGHT);

  const handleOpenResultPanel = useCallback(() => {
    setResultHeight((h) => (h > 0 ? h : prevResultHeight.current || DEFAULT_RESULT_HEIGHT));
  }, []);

  const handleInsertAtCursor = useCallback((text) => {
    if (editorRef.current?.insertText) {
      editorRef.current.insertText(text);
    } else {
      addFile({ name: "Query.sql", content: text });
    }
  }, [addFile]);

  const handleRunSqlFromSidebar = useCallback(async (sql) => {
    handleOpenResultPanel();
    if (editorRef.current?.runSql) {
      editorRef.current.runSql(sql);
    } else {
      await addFile({ name: "Query.sql", content: sql });
      setTimeout(() => {
        editorRef.current?.runSql?.(sql);
      }, 150);
    }
  }, [addFile, handleOpenResultPanel]);

  const handleFocusSchemaSearch = useCallback(() => {
    setSidebarCollapsed(false);
    setActiveSidebarTab("schema");
    setTimeout(() => {
      sidebarTabsRef.current?.focusSchemaSearch();
    }, 50);
  }, [setActiveSidebarTab, setSidebarCollapsed]);

  const handleFocusFileSearch = useCallback(() => {
    setSidebarCollapsed(false);
    setActiveSidebarTab("files");
    setTimeout(() => {
      sidebarTabsRef.current?.focusFileSearch();
    }, 50);
  }, [setActiveSidebarTab, setSidebarCollapsed]);

  // Persist sidebar collapsed state
  useEffect(() => {
    localStorage.setItem(SIDEBAR_CACHE_KEY, JSON.stringify(sidebarCollapsed));
  }, [sidebarCollapsed]);

  // Persist active sidebar tab
  useEffect(() => {
    localStorage.setItem("livy-active-sidebar-tab", activeSidebarTab);
  }, [activeSidebarTab]);

  // Apply theme class to root
  useEffect(() => {
    localStorage.setItem(THEME_CACHE_KEY, theme);
    if (theme === "light") {
      document.documentElement.classList.add("light");
    } else {
      document.documentElement.classList.remove("light");
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === "dark" ? "light" : "dark"));
  }, []);

  // When a query result arrives or starts running (from Editor, AI Copilot, or Sidebar), ensure results panel is open
  useEffect(() => {
    if (activeResult && resultHeight === 0) {
      setResultHeight(prevResultHeight.current || DEFAULT_RESULT_HEIGHT);
    }
  }, [activeResult?.id, activeResult?.status, activeResult?.startTime]);

  // Global keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      const ctrl = e.ctrlKey || e.metaKey;

      // Ctrl+P / Cmd+P — Toggle Custom Command Palette
      if (ctrl && !e.altKey && !e.shiftKey && (e.key.toLowerCase() === "p" || e.code === "KeyP")) {
        e.preventDefault();
        setCommandPaletteInitialQuery("");
        setShowCommandPalette((p) => !p);
        return;
      }

      // Ctrl+Shift+P / Cmd+Shift+P — Trigger Monaco Editor Command Palette
      if (ctrl && !e.altKey && e.shiftKey && (e.key.toLowerCase() === "p" || e.code === "KeyP")) {
        e.preventDefault();
        setShowCommandPalette(false);
        editorRef.current?.triggerCommandPalette();
        return;
      }

      // Ctrl+G / Cmd+G — Go to Line/Column
      if (ctrl && !e.altKey && !e.shiftKey && (e.key.toLowerCase() === "g" || e.code === "KeyG")) {
        e.preventDefault();
        editorRef.current?.triggerGotoLine?.();
        return;
      }

      // Ctrl+B / Cmd+B — toggle active mode's left sidebar
      if (ctrl && !e.altKey && !e.shiftKey && (e.key.toLowerCase() === "b" || e.code === "KeyB")) {
        e.preventDefault();
        if (workspaceMode === "dashboards") {
          handleToggleDashboardSidebar();
        } else if (workspaceMode === "sql") {
          setSidebarCollapsed((p) => !p);
        }
        return;
      }

      // Ctrl+` / Cmd+` — toggle result panel
      if (ctrl && !e.altKey && !e.shiftKey && e.key === "`") {
        e.preventDefault();
        setResultHeight((h) => {
          if (h > 0) {
            prevResultHeight.current = h;
            return 0;
          }
          return prevResultHeight.current || DEFAULT_RESULT_HEIGHT;
        });
        return;
      }

      // Ctrl+Enter / Cmd+Enter — run SQL
      if (ctrl && !e.altKey && !e.shiftKey && e.key === "Enter") {
        e.preventDefault();
        editorRef.current?.run();
        return;
      }

      // Ctrl+Shift+F / Cmd+Shift+F — format SQL
      if (ctrl && !e.altKey && e.shiftKey && (e.key.toLowerCase() === "f" || e.code === "KeyF")) {
        e.preventDefault();
        editorRef.current?.format();
        return;
      }

      // Ctrl+Shift+M / Cmd+Shift+M — minify SQL to one line
      if (ctrl && !e.altKey && e.shiftKey && (e.key.toLowerCase() === "m" || e.code === "KeyM")) {
        e.preventDefault();
        editorRef.current?.minify();
        return;
      }

      // Ctrl+Alt+N / Cmd+Option+N — new SQL tab (VS Code-like browser override)
      if (ctrl && e.altKey && !e.shiftKey && (e.key.toLowerCase() === "n" || e.code === "KeyN")) {
        e.preventDefault();
        addFile();
        return;
      }

      // Ctrl+Alt+M / Cmd+Option+M — new Markdown tab
      if (ctrl && e.altKey && !e.shiftKey && (e.key.toLowerCase() === "m" || e.code === "KeyM")) {
        e.preventDefault();
        addFile({ fileType: "markdown" });
        return;
      }

      // Ctrl+Alt+W / Cmd+Option+W — close active tab (VS Code-like browser override)
      if (ctrl && e.altKey && !e.shiftKey && (e.key.toLowerCase() === "w" || e.code === "KeyW")) {
        e.preventDefault();
        requestCloseFile(activeTabId);
        return;
      }

      // Ctrl+O / Cmd+O — open local workspace folder or Git repo
      if (ctrl && !e.shiftKey && (e.key.toLowerCase() === "o" || e.code === "KeyO")) {
        e.preventDefault();
        setShowWorkspaceModal(true);
        return;
      }

      // Ctrl+H — toggle query history (on Mac, Cmd+H hides the window, so we must use Ctrl+H)
      if (e.ctrlKey && !e.altKey && !e.shiftKey && (e.key.toLowerCase() === "h" || e.code === "KeyH")) {
        e.preventDefault();
        setShowHistory((p) => !p);

        // hide other two
        setShowShortcuts(false);
        setShowConnectionModal(false);
        return;
      }

      // Shift+/ (or '?') — show keyboard shortcuts
      const isInput = e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.closest(".monaco-editor");
      if (!ctrl && !e.altKey && e.shiftKey && e.key === "/" && !isInput) {
        e.preventDefault();
        setShowShortcuts((p) => !p);
        setShowHistory(false);
        setShowConnectionModal(false);
        return;
      }

      // Ctrl+Shift+E / Cmd+Shift+E — focus file explorer
      if (ctrl && !e.altKey && e.shiftKey && (e.key.toLowerCase() === "e" || e.code === "KeyE")) {
        e.preventDefault();
        setActiveSidebarTab("files");
        handleFocusFileSearch();
        return;
      }

      // Ctrl+Shift+K / Cmd+Shift+K — focus schema explorer search
      if (ctrl && !e.altKey && e.shiftKey && (e.key.toLowerCase() === "k" || e.code === "KeyK")) {
        e.preventDefault();
        setActiveSidebarTab("schema");
        handleFocusSchemaSearch();
        return;
      }

      // Ctrl+Shift+M / Cmd+Shift+M — open/focus compute & session manager
      if (ctrl && !e.altKey && e.shiftKey && (e.key.toLowerCase() === "m" || e.code === "KeyM")) {
        e.preventDefault();
        setActiveSidebarTab("compute");
        setSidebarCollapsed(false);
        return;
      }

      // Ctrl+Shift+A / Cmd+Shift+A — toggle right-side AI Copilot panel
      if (ctrl && !e.altKey && e.shiftKey && (e.key.toLowerCase() === "a" || e.code === "KeyA")) {
        e.preventDefault();
        setIsAiPanelOpen((p) => !p);
        return;
      }

      // Ctrl+Shift+V / Cmd+Shift+V — toggle Markdown preview (VS Code standard)
      if (ctrl && !e.altKey && e.shiftKey && (e.key.toLowerCase() === "v" || e.code === "KeyV")) {
        e.preventDefault();
        toggleMarkdownPreview();
        return;
      }

      // Ctrl+Shift+T / Cmd+Shift+T or Ctrl+Alt+T / Cmd+Option+T — restore last closed tab
      const isRestoreTab = 
        (ctrl && !e.altKey && e.shiftKey && (e.key.toLowerCase() === "t" || e.code === "KeyT")) ||
        (ctrl && e.altKey && !e.shiftKey && (e.key.toLowerCase() === "t" || e.code === "KeyT"));
      if (isRestoreTab) {
        e.preventDefault();
        restoreLastClosedTab();
        return;
      }

      // Ctrl+, / Cmd+, — open Settings overlay modal
      if (ctrl && !e.altKey && !e.shiftKey && e.key === ",") {
        e.preventDefault();
        setIsSettingsOpen((p) => !p);
        return;
      }

      // Ctrl+. / Cmd+. — manage Livy hosts
      if (ctrl && !e.altKey && !e.shiftKey && e.key === ".") {
        e.preventDefault();
        setShowConnectionModal((p) => !p);

        // hide other two
        setShowShortcuts(false);
        setShowHistory(false);
        return;
      }

      // Ctrl+S / Cmd+S — save SQL (format on save if enabled, clear dirty state)
      if (ctrl && !e.altKey && !e.shiftKey && (e.key.toLowerCase() === "s" || e.code === "KeyS")) {
        e.preventDefault();
        if (settings["editor.formatOnSave"]) {
          editorRef.current?.format();
        }
        saveFile(activeTabId);
        return;
      }

      // Alt+Z / Option+Z — Toggle Word Wrap
      if (e.altKey && !ctrl && !e.shiftKey && (e.key.toLowerCase() === "z" || e.code === "KeyZ")) {
        e.preventDefault();
        editorRef.current?.toggleWordWrap?.();
        return;
      }

      // Alt+Shift+V / Option+Shift+V — Toggle SQL Validation
      if (e.altKey && !ctrl && e.shiftKey && (e.key.toLowerCase() === "v" || e.code === "KeyV")) {
        e.preventDefault();
        editorRef.current?.toggleSqlValidation?.();
        return;
      }

      // Alt + [1-9] to switch directly to tab 1-9 (browser-safe shortcut, works on Mac Option+1-9 too)
      if (e.altKey && !ctrl && !e.shiftKey && e.code.startsWith("Digit")) {
        const digitStr = e.code.slice(5);
        if (digitStr >= "1" && digitStr <= "9") {
          e.preventDefault();
          const tabIndex = parseInt(digitStr, 10) - 1;
          if (openFiles && tabIndex < openFiles.length) {
            setActiveTab(openFiles[tabIndex]);
          }
          return;
        }
      }

      // Next / Prev Tab Switchers:
      // - Ctrl+PageDown / Ctrl+PageUp or Cmd+Option+ArrowRight / Cmd+Option+ArrowLeft
      // - Ctrl+Tab (next), Ctrl+Shift+Tab (prev) (explicitly ctrlKey only to not block macOS Cmd+Tab app switch)
      // - Ctrl+Shift+[ / Cmd+Shift+[ (prev), Ctrl+Shift+] / Cmd+Shift+] (next)
      // - Alt+[ (prev), Alt+] (next) (browser-safe alternative)
      // - Alt+PageUp (prev), Alt+PageDown (next) (browser-safe alternative)
      const isPrevTab =
        (ctrl && !e.shiftKey && e.key === "PageUp") ||
        (ctrl && e.altKey && !e.shiftKey && e.key === "ArrowLeft") ||
        (e.ctrlKey && !e.metaKey && e.shiftKey && e.key === "Tab") ||
        (ctrl && e.shiftKey && (e.key === "[" || e.key === "{" || e.code === "BracketLeft")) ||
        (e.altKey && !ctrl && !e.shiftKey && (e.key === "[" || e.key === "{" || e.code === "BracketLeft")) ||
        (e.altKey && !ctrl && !e.shiftKey && e.key === "PageUp");

      const isNextTab =
        (ctrl && !e.shiftKey && e.key === "PageDown") ||
        (ctrl && e.altKey && !e.shiftKey && e.key === "ArrowRight") ||
        (e.ctrlKey && !e.metaKey && !e.shiftKey && e.key === "Tab") ||
        (ctrl && e.shiftKey && (e.key === "]" || e.key === "}" || e.code === "BracketRight")) ||
        (e.altKey && !ctrl && !e.shiftKey && (e.key === "]" || e.key === "}" || e.code === "BracketRight")) ||
        (e.altKey && !ctrl && !e.shiftKey && e.key === "PageDown");

      if (isPrevTab || isNextTab) {
        e.preventDefault();
        if (!openFiles || openFiles.length === 0) return;
        const idx = openFiles.indexOf(activeTabId);
        if (idx === -1) {
          setActiveTab(openFiles[0]);
          return;
        }
        if (isPrevTab) {
          const prev = (idx - 1 + openFiles.length) % openFiles.length;
          setActiveTab(openFiles[prev]);
        } else {
          const next = (idx + 1) % openFiles.length;
          setActiveTab(openFiles[next]);
        }
        return;
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [files, openFiles, activeTabId, setActiveTab, addFile, removeFile, handleFocusFileSearch, handleFocusSchemaSearch, saveFile, restoreLastClosedTab, requestCloseFile, setActiveSidebarTab, setShowCommandPalette]);

  // Resizable result panel (supports mouse + touch via PointerEvents)
  const handleResultResizePointerDown = (e) => {
    e.preventDefault();
    setIsDragging(true);
    const startY = e.clientY;
    const startHeight = resultHeight;

    const onPointerMove = (moveEvent) => {
      const delta = startY - moveEvent.clientY;
      const maxH = Math.max(140, window.innerHeight - (isMobile ? 150 : 200));
      const newHeight = Math.min(Math.max(startHeight + delta, 100), maxH);
      setResultHeight(newHeight);
    };

    const onPointerUp = () => {
      setIsDragging(false);
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("pointercancel", onPointerUp);
    };

    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", onPointerUp);
    document.addEventListener("pointercancel", onPointerUp);
  };

  // Sidebar drag resizer handlers
  const handleSidebarMouseDown = (e) => {
    e.preventDefault();
    setIsSidebarDragging(true);
    const startX = e.clientX;
    const wasCollapsed = sidebarCollapsed;
    const startWidth = wasCollapsed ? 0 : sidebarWidth;
    let dragged = false;

    const onMouseMove = (moveEvent) => {
      const deltaX = moveEvent.clientX - startX;
      if (Math.abs(deltaX) > 3) {
        dragged = true;
      }
      const targetWidth = wasCollapsed ? deltaX : startWidth + deltaX;
      if (targetWidth < 60) {
        if (!wasCollapsed) {
          setSidebarCollapsed(true);
        }
      } else {
        setSidebarCollapsed(false);
        const newWidth = Math.min(Math.max(targetWidth, 180), 600);
        setSidebarWidth(newWidth);
        localStorage.setItem("livy-sidebar-width", newWidth.toString());
      }
    };

    const onMouseUp = () => {
      setIsSidebarDragging(false);
      if (!dragged && wasCollapsed) {
        setSidebarCollapsed(false);
      }
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
    };

    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
  };

  const handleCornerMouseDown = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsSidebarDragging(true);
    setIsDragging(true);
    const startX = e.clientX;
    const startY = e.clientY;
    const startWidth = sidebarWidth;
    const startHeight = resultHeight;

    const onMouseMove = (moveEvent) => {
      const deltaX = moveEvent.clientX - startX;
      const targetWidth = startWidth + deltaX;
      if (targetWidth < 80) {
        setSidebarCollapsed(true);
      } else {
        setSidebarCollapsed(false);
        const newWidth = Math.min(Math.max(targetWidth, 180), 600);
        setSidebarWidth(newWidth);
        localStorage.setItem("livy-sidebar-width", newWidth.toString());
      }

      const deltaY = startY - moveEvent.clientY;
      const newHeight = Math.min(Math.max(startHeight + deltaY, 100), window.innerHeight - 200);
      setResultHeight(newHeight);
    };

    const onMouseUp = () => {
      setIsSidebarDragging(false);
      setIsDragging(false);
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
    };

    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
  };

  const handleSidebarDoubleClick = () => {
    if (sidebarCollapsed) {
      setSidebarCollapsed(false);
    } else {
      setSidebarWidth(240);
      localStorage.setItem("livy-sidebar-width", "240");
    }
  };

  const handleCloseResultPanel = useCallback(() => {
    setResultHeight((h) => {
      if (h > 0) {
        prevResultHeight.current = h;
      }
      return 0;
    });
  }, []);

  const handleToggleMaximizeResultPanel = useCallback(() => {
    setResultHeight((h) => {
      const maxHeight = window.innerHeight - 200;
      if (h >= maxHeight - 10) {
        return prevResultHeight.current || DEFAULT_RESULT_HEIGHT;
      } else {
        prevResultHeight.current = h;
        return maxHeight;
      }
    });
  }, []);

  const isResultMaximized = resultHeight >= window.innerHeight - 210 && resultHeight > 0;

  const hasBlockingOverlay =
    showCommandPalette ||
    showConnectionModal ||
    isSettingsOpen ||
    showWorkspaceModal ||
    showShortcuts ||
    showHistory ||
    isAiPanelOpen ||
    !sidebarCollapsed;

  const hideMobileChrome = isMobile && isEditorFocused && isSqlEditorActive && !hasBlockingOverlay;

  return (
    <AiProvider editorRef={editorRef}>
      <div className="flex flex-col h-[100dvh] overflow-hidden bg-(--color-bg-workbench)">
        <ToastContainer />
        <PwaUpdateNotifier />
        <KeyboardShortcuts isOpen={showShortcuts} onClose={() => setShowShortcuts(false)} />
        <QueryHistory
          isOpen={showHistory}
          onClose={() => setShowHistory(false)}
          onRerun={(sql) => {
            setShowHistory(false);
            editorRef.current?.runSql(sql);
          }}
        />
      <CommandPalette
        isOpen={showCommandPalette}
        onClose={() => setShowCommandPalette(false)}
        initialSearch={commandPaletteInitialQuery}
        toggleTheme={toggleTheme}
        setActiveSidebarTab={setActiveSidebarTab}
        setSidebarCollapsed={setSidebarCollapsed}
        setShowShortcuts={setShowShortcuts}
        setShowHistory={setShowHistory}
        setShowConnectionModal={setShowConnectionModal}
        onOpenSettings={() => handleOpenSettings("commonlyUsed")}
        editorRef={editorRef}
        onTriggerBounce={handleTriggerBounce}
        onTriggerSnake={handleTriggerSnake}
      />
      <ConnectionModal isOpen={showConnectionModal} onClose={() => setShowConnectionModal(false)} />
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        initialCategory={settingsCategory}
        onOpenAsTab={() => {
          setIsSettingsOpen(false);
          openSettingsTab();
        }}
        theme={theme}
        toggleTheme={toggleTheme}
        setShowConnectionModal={setShowConnectionModal}
      />
      <WorkspaceModal
        isOpen={showWorkspaceModal}
        onClose={() => setShowWorkspaceModal(false)}
      />
      <TitleBar
        hideCommandPalette={workspaceMode !== "sql"}
        selectedDashboardId={selectedDashboardId}
        onSelectDashboard={handleSelectDashboard}
        onOpenCommandPalette={() => {
          setCommandPaletteInitialQuery("");
          setShowCommandPalette(true);
        }}
        onOpenComputePanel={() => {
          setActiveSidebarTab("compute");
          setSidebarCollapsed(false);
        }}
        isAiPanelOpen={isAiPanelOpen}
        isAiEnabled={isAiEnabled}
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenSettings={() => handleOpenSettings("commonlyUsed")}
        onToggleAiPanel={() => {
          setIsAiPanelOpen((p) => {
            const next = !p;
            if (next && isCompact) {
              setSidebarCollapsed(true);
            }
            return next;
          });
        }}
        isHiddenOnMobile={hideMobileChrome}
        workspaceMode={workspaceMode}
        onChangeWorkspaceMode={handleSelectWorkspaceMode}
      />

      <div className={`flex flex-1 min-h-0 bg-(--color-bg-workbench) ${isSidebarDragging || isAiDragging ? "select-none" : ""}`}>
        {/* Activity Bar on the far left (hidden on Home or when an open Dashboard is in fullscreen focus mode) */}
        {workspaceMode !== "home" && !(workspaceMode === "dashboards" && hideLeftBarInDashboard && Boolean(selectedDashboardId)) && (
          <ActivityBar
            activeTab={activeSidebarTab}
            setActiveTab={setActiveSidebarTab}
            sidebarCollapsed={sidebarCollapsed}
            setSidebarCollapsed={(valOrUpdater) => {
              setSidebarCollapsed((prev) => {
                const next = typeof valOrUpdater === "function" ? valOrUpdater(prev) : valOrUpdater;
                if (!next && isCompact) {
                  setIsAiPanelOpen(false);
                }
                return next;
              });
            }}
            isSettingsOpen={isSettingsOpen}
            onOpenSettings={() => handleOpenSettings("commonlyUsed")}
            onOpenWorkspaceModal={() => setShowWorkspaceModal(true)}
            isAiPanelOpen={isAiPanelOpen}
            isAiEnabled={isAiEnabled}
            workspaceMode={workspaceMode}
            onChangeWorkspaceMode={handleSelectWorkspaceMode}
            dashboardSidebarOpen={dashboardSidebarOpen}
            onToggleDashboardSidebar={handleToggleDashboardSidebar}
            onToggleAiPanel={() => {
              setIsAiPanelOpen((p) => {
                const next = !p;
                if (next && isCompact) {
                  setSidebarCollapsed(true);
                }
                return next;
              });
            }}
          />
        )}

        {/* Floating Workspace Islands Container */}
        <div className="flex flex-1 min-h-0 min-w-0 p-[2px] gap-0 overflow-hidden">
          {workspaceMode === "home" ? (
            <WorkspaceHome onSelectMode={handleSelectWorkspaceMode} />
          ) : workspaceMode === "dashboards" ? (
            <Suspense fallback={<WorkspaceChunkFallback label="Loading Dashboards…" />}>
              <DashboardsWorkspace
                selectedDashboardId={selectedDashboardId}
                onSelectDashboard={handleSelectDashboard}
                isLeftBarHidden={hideLeftBarInDashboard}
                onToggleLeftBar={() => setHideLeftBarInDashboard((v) => !v)}
                sidebarOpen={dashboardSidebarOpen}
                onToggleSidebar={handleToggleDashboardSidebar}
                onOpenInSqlEditor={async (sql, title) => {
                  await addFile({
                    name: `${(title || "widget").replace(/[^a-zA-Z0-9_-]/g, "_")}.sql`,
                    content: sql || "-- Empty query\nSELECT 1;\n",
                    target: "browser",
                  });
                  handleSelectWorkspaceMode("sql");
                }}
              />
            </Suspense>
          ) : (
            <>
          {/* Sidebar tabs: Slide-over overlay drawer on phone/tablet (< 1024px), inline on desktop */}
          {isCompact ? (
            !sidebarCollapsed && (
              <div
                className="fixed inset-0 z-50 flex bg-black/50 backdrop-blur-[1px] animate-in fade-in duration-150"
                onClick={() => setSidebarCollapsed(true)}
              >
                <div
                  className="w-[85vw] max-w-[320px] h-full p-1.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <SidebarTabs
                    ref={sidebarTabsRef}
                    activeTab={activeSidebarTab}
                    collapsed={sidebarCollapsed}
                    setCollapsed={setSidebarCollapsed}
                    onInsertAtCursor={(text) => {
                      handleInsertAtCursor(text);
                      if (isMobile) setSidebarCollapsed(true);
                    }}
                    onRunSql={(sql) => {
                      handleRunSqlFromSidebar(sql);
                      if (isMobile) setSidebarCollapsed(true);
                    }}
                    width={sidebarWidth}
                    theme={theme}
                    toggleTheme={toggleTheme}
                    showConnectionModal={showConnectionModal}
                    setShowConnectionModal={setShowConnectionModal}
                    onOpenWorkspaceModal={() => setShowWorkspaceModal(true)}
                    isOverlay={true}
                  />
                </div>
              </div>
            )
          ) : (
            <>
              <SidebarTabs
                ref={sidebarTabsRef}
                activeTab={activeSidebarTab}
                collapsed={sidebarCollapsed}
                setCollapsed={setSidebarCollapsed}
                onInsertAtCursor={handleInsertAtCursor}
                onRunSql={handleRunSqlFromSidebar}
                width={sidebarWidth}
                theme={theme}
                toggleTheme={toggleTheme}
                showConnectionModal={showConnectionModal}
                setShowConnectionModal={setShowConnectionModal}
                onOpenWorkspaceModal={() => setShowWorkspaceModal(true)}
              />

              <SidebarResizeHandle
                isDragging={isSidebarDragging || isCornerHovered}
                onMouseDown={handleSidebarMouseDown}
                onDoubleClick={handleSidebarDoubleClick}
                title={sidebarCollapsed ? "Click or drag to expand sidebar" : "Drag to resize sidebar width, double-click to reset"}
              />
            </>
          )}

          {/* Main Workspace Column (Editor Island + Terminal Island) */}
          <div className="flex flex-col flex-1 min-h-0 min-w-0 gap-0 overflow-hidden">
            {/* Top Island: Editor Card */}
            <div className="flex flex-col flex-1 min-h-0 min-w-0 rounded-xl border border-(--color-border) bg-(--color-bg-primary) shadow-xs overflow-hidden">
              <TabBar sidebarCollapsed={sidebarCollapsed} setSidebarCollapsed={setSidebarCollapsed} editorRef={editorRef} />
              
              {activeFile ? (
                activeFile.id === "settings" ? (
                  <SettingsTab
                    theme={theme}
                    toggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
                    setShowConnectionModal={setShowConnectionModal}
                    initialCategory={settingsCategory}
                    onOpenAsModal={() => setIsSettingsOpen(true)}
                  />
                ) : isGamesEnabled && activeGames[activeFile.id] === 'bounce' ? (
                  <Suspense fallback={<WorkspaceChunkFallback label="Loading game…" />}>
                    <BounceGame
                      onClose={() => {
                        setActiveGames((prev) => ({ ...prev, [activeFile.id]: null }));
                      }}
                      theme={theme}
                    />
                  </Suspense>
                ) : isGamesEnabled && activeGames[activeFile.id] === 'snake' ? (
                  <Suspense fallback={<WorkspaceChunkFallback label="Loading game…" />}>
                    <SnakeGame
                      onClose={() => {
                        setActiveGames((prev) => ({ ...prev, [activeFile.id]: null }));
                      }}
                    />
                  </Suspense>
                ) : isDashboardFile(activeFile) ? (
                  <Suspense fallback={<WorkspaceChunkFallback label="Loading Dashboard…" />}>
                    <DashboardView file={activeFile} />
                  </Suspense>
                ) : (
                  <Suspense fallback={<WorkspaceChunkFallback label="Loading SQL Studio…" />}>
                    <SqlEditor
                    ref={editorRef}
                    onCursorPositionChange={setCursorPosition}
                    onSyntaxErrorsChange={setSyntaxErrors}
                    onEditorFocusChange={handleEditorFocusChange}
                    theme={theme}
                    onFocusSchemaSearch={handleFocusSchemaSearch}
                    onFocusFileSearch={handleFocusFileSearch}
                    onToggleCommandPalette={() => setShowCommandPalette((p) => !p)}
                    onToggleSidebar={() => setSidebarCollapsed((p) => !p)}
                    onToggleResultPanel={() => {
                      setResultHeight((h) => {
                        if (h > 0) {
                          prevResultHeight.current = h;
                          return 0;
                        }
                        return prevResultHeight.current || DEFAULT_RESULT_HEIGHT;
                      });
                    }}
                    onOpenResultPanel={handleOpenResultPanel}
                    onNewTab={addFile}
                    onCloseTab={() => {
                      requestCloseFile(activeTabId);
                    }}
                    onToggleQueryHistory={() => {
                      setShowHistory((p) => !p);
                      setShowShortcuts(false);
                      setShowConnectionModal(false);
                    }}
                    onToggleShortcuts={() => {
                      setShowShortcuts((p) => !p);
                      setShowHistory(false);
                      setShowConnectionModal(false);
                    }}
                    onToggleConnectionModal={() => {
                      setShowConnectionModal((p) => !p);
                      setShowShortcuts(false);
                      setShowHistory(false);
                    }}
                    onPrevTab={() => {
                      if (!openFiles || openFiles.length === 0) return;
                      const idx = openFiles.indexOf(activeTabId);
                      const prev = (idx - 1 + openFiles.length) % openFiles.length;
                      setActiveTab(openFiles[prev]);
                    }}
                    onNextTab={() => {
                      if (!openFiles || openFiles.length === 0) return;
                      const idx = openFiles.indexOf(activeTabId);
                      const next = (idx + 1) % openFiles.length;
                      setActiveTab(openFiles[next]);
                    }}
                    onSwitchToTab={(index) => {
                      if (openFiles && index < openFiles.length) {
                        setActiveTab(openFiles[index]);
                      }
                    }}
                    onRestoreTab={restoreLastClosedTab}
                    onTriggerBounce={isGamesEnabled ? handleTriggerBounce : undefined}
                    onTriggerSnake={isGamesEnabled ? handleTriggerSnake : undefined}
                  />
                  </Suspense>
                )
              ) : (
                <WelcomeScreen
                  onCreateFile={() => addFile()}
                  onCreateMarkdownFile={() => addFile({ fileType: "markdown" })}
                  onCreateDashboardFile={() => addFile({ fileType: "dashboard" })}
                  onFocusFiles={handleFocusFileSearch}
                  onFocusSchema={handleFocusSchemaSearch}
                  onShowShortcuts={() => setShowShortcuts(true)}
                  onShowHistory={() => setShowHistory(true)}
                  onRestoreTab={restoreLastClosedTab}
                  hasClosedTabs={closedTabsHistory && closedTabsHistory.length > 0}
                  onOpenWorkspace={() => setShowWorkspaceModal(true)}
                />
              )}
            </div>

            {/* Determine if Results Panel should be rendered:
                1. If a file is active, show unless it's settings or a game.
                2. If no file is open (Welcome Screen), show if there is an active query result (e.g. from AI Copilot). */}
            {(() => {
              const isSettingsActive = activeFile?.id === "settings";
              const isDashboardActive = isDashboardFile(activeFile);
              const isGameActive = Boolean(activeFile && activeGames[activeFile.id]);
              const shouldShowResults =
                resultHeight > 0 &&
                !isSettingsActive &&
                !isDashboardActive &&
                !isGameActive &&
                (activeFile ? true : Boolean(activeResult));

              return (
                <>
                  {/* Horizontal Resize Handle between Editor Island and Terminal Island */}
                  {shouldShowResults && (
                    <div
                      onPointerDown={handleResultResizePointerDown}
                      onDoubleClick={() => setResultHeight(DEFAULT_RESULT_HEIGHT)}
                      className={`relative h-[2px] shrink-0 cursor-row-resize z-30 flex items-center justify-center select-none touch-none group ${
                        isDragging || isCornerHovered ? "is-dragging" : ""
                      }`}
                      title="Drag to resize results panel height, double-click to reset"
                    >
                      {/* Hit area */}
                      <div className="absolute -inset-y-2 inset-x-0 z-10" />

                      {/* Thin blue line - visible only on hover or dragging */}
                      <div
                        className={`w-full h-[2px] rounded-full transition-opacity duration-150 ${
                          isDragging || isCornerHovered
                            ? "bg-(--color-accent) opacity-100"
                            : "bg-(--color-accent) opacity-0 group-hover:opacity-100"
                        }`}
                      />

                      {/* VS Code authentic 3-dot sash hint */}
                      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 flex items-center gap-[3px] pointer-events-none">
                        <div
                          className={`w-[2.5px] h-[2.5px] rounded-full transition-colors duration-150 ${
                            isDragging || isCornerHovered ? "bg-white" : "bg-[#6e6e6e] group-hover:bg-white"
                          }`}
                        />
                        <div
                          className={`w-[2.5px] h-[2.5px] rounded-full transition-colors duration-150 ${
                            isDragging || isCornerHovered ? "bg-white" : "bg-[#6e6e6e] group-hover:bg-white"
                          }`}
                        />
                        <div
                          className={`w-[2.5px] h-[2.5px] rounded-full transition-colors duration-150 ${
                            isDragging || isCornerHovered ? "bg-white" : "bg-[#6e6e6e] group-hover:bg-white"
                          }`}
                        />
                      </div>

                      {/* 2D Cross-Section Corner Resizer */}
                      {!sidebarCollapsed && (
                        <div
                          onMouseDown={handleCornerMouseDown}
                          onMouseEnter={() => setIsCornerHovered(true)}
                          onMouseLeave={() => setIsCornerHovered(false)}
                          className="hidden sm:flex absolute -left-[9px] top-1/2 -translate-y-1/2 w-4 h-4 cursor-all-scroll z-50 items-center justify-center group/corner"
                          title="Drag to resize sidebar width and results height simultaneously"
                        >
                          <div
                            className={`w-2.5 h-2.5 rounded-full transition-all duration-150 border border-(--color-bg-workbench) ${
                              isCornerHovered || (isDragging && isSidebarDragging)
                                ? "bg-(--color-accent) scale-125 ring-2 ring-(--color-accent)/50 shadow-md opacity-100"
                                : "bg-(--color-accent) opacity-0 group-hover/corner:opacity-100 group-hover:opacity-75 scale-110"
                            }`}
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* Bottom Island: Detached Terminal / Results Panel */}
                  {shouldShowResults && (
                    <div
                      className="flex flex-col shrink-0 rounded-xl border border-(--color-border) bg-(--color-bg-secondary) shadow-xs overflow-hidden"
                      style={{ height: resultHeight }}
                    >
                      <Suspense fallback={<WorkspaceChunkFallback label="Loading results…" />}>
                        <ResultTable 
                          result={activeResult} 
                          onClose={handleCloseResultPanel}
                          onMaximizeToggle={handleToggleMaximizeResultPanel}
                          isMaximized={isResultMaximized}
                        />
                      </Suspense>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
            </>
          )}

          {/* Right-Side AI Copilot Panel: Opt-in via Settings -> features.aiAssistant */}
          {isAiEnabled && isAiPanelOpen && workspaceMode !== "home" && (
            isCompact ? (
              <div
                className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px] animate-in fade-in duration-150"
                onClick={() => setIsAiPanelOpen(false)}
              >
                <div
                  className="w-[92vw] max-w-[420px] h-full p-1.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex flex-col bg-(--color-bg-secondary) rounded-xl border border-(--color-border) shadow-2xl overflow-hidden h-full">
                    <Suspense fallback={<WorkspaceChunkFallback label="Loading AI Assistant…" />}>
                      <AiChatPanel
                        onClose={() => setIsAiPanelOpen(false)}
                        onOpenSettings={() => {
                          setIsAiPanelOpen(false);
                          handleOpenSettings("ai");
                        }}
                      />
                    </Suspense>
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div
                  onPointerDown={handleAiResizePointerDown}
                  className={`dg-sidebar-resize-handle touch-none group ${isAiDragging ? "is-dragging" : ""}`}
                  title="Drag to resize panel width"
                >
                  <div className="absolute -inset-x-2 inset-y-0 z-10" />
                  <div
                    className={`h-full w-[2px] rounded-full transition-opacity duration-150 ${
                      isAiDragging
                        ? "bg-purple-500 opacity-100"
                        : "bg-purple-500 opacity-0 group-hover:opacity-100"
                    }`}
                  />
                </div>
                <div
                  style={{ width: `${aiPanelWidth}px`, minWidth: "280px", maxWidth: "750px" }}
                  className="flex flex-col bg-(--color-bg-secondary) rounded-xl border border-(--color-border) shadow-xs shrink-0 overflow-hidden h-full z-20"
                >
                  <Suspense fallback={<WorkspaceChunkFallback label="Loading AI Assistant…" />}>
                    <AiChatPanel
                      onClose={() => setIsAiPanelOpen(false)}
                      onOpenSettings={() => handleOpenSettings("ai")}
                    />
                  </Suspense>
                </div>
              </>
            )
          )}
        </div>
      </div>
      <StatusBar
        cursorPosition={cursorPosition}
        syntaxErrors={syntaxErrors}
        onJumpToFirstError={() => editorRef.current?.jumpToFirstSyntaxError()}
        onShowShortcuts={() => setShowShortcuts(true)}
        onShowHistory={() => setShowHistory(true)}
        wordWrap={settings["editor.wordWrap"] !== "off"}
        onToggleWordWrap={() => editorRef.current?.toggleWordWrap?.()}
        isSqlValidationEnabled={settings["editor.sqlValidation.enabled"] ?? true}
        onToggleSqlValidation={() => editorRef.current?.toggleSqlValidation?.()}
        onGotoLine={() => editorRef.current?.triggerGotoLine?.()}
        isHiddenOnMobile={hideMobileChrome}
        workspaceMode={workspaceMode}
        onChangeWorkspaceMode={handleSelectWorkspaceMode}
      />
      {workspaceMode !== "home" && (
        <MobileBottomNav
          activeTab={activeSidebarTab}
          setActiveTab={setActiveSidebarTab}
          sidebarCollapsed={sidebarCollapsed}
          setSidebarCollapsed={setSidebarCollapsed}
          isSettingsOpen={isSettingsOpen}
          onOpenSettings={() => handleOpenSettings("commonlyUsed")}
          isAiPanelOpen={isAiPanelOpen}
          isAiEnabled={isAiEnabled}
          onToggleAiPanel={() => setIsAiPanelOpen((p) => !p)}
          onCloseAiPanel={() => setIsAiPanelOpen(false)}
          isHiddenOnMobile={hideMobileChrome}
          workspaceMode={workspaceMode}
          onChangeWorkspaceMode={handleSelectWorkspaceMode}
          dashboardSidebarOpen={dashboardSidebarOpen}
          onToggleDashboardSidebar={handleToggleDashboardSidebar}
        />
      )}
      {hideMobileChrome && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (document.activeElement instanceof HTMLElement) {
              document.activeElement.blur();
            }
            setIsEditorFocused(false);
          }}
          className="sm:hidden fixed bottom-2.5 right-3 z-40 flex items-center gap-1 px-2.5 py-1 rounded-full bg-(--color-bg-elevated)/95 backdrop-blur-xs border border-(--color-border) text-[11px] font-medium text-(--color-text-primary) shadow-lg active:scale-95 transition-all cursor-pointer"
          title="Done editing & show navigation bars"
          aria-label="Done editing"
        >
          <ChevronDown size={13} />
          <span>Done</span>
        </button>
      )}
    </div>
  </AiProvider>
  );
}
