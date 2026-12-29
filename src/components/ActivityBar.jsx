import { Folder, Search, Database, Settings, HardDrive, GitBranch, Cpu, Sparkles, LayoutDashboard, Home } from "lucide-react";
import { useSqlFiles } from "../context/SqlFilesContext";

const isMac = typeof window !== "undefined" && navigator.platform.toUpperCase().indexOf("MAC") >= 0;

export default function ActivityBar({
  activeTab,
  setActiveTab,
  sidebarCollapsed,
  setSidebarCollapsed,
  isSettingsOpen,
  onOpenSettings,
  onOpenWorkspaceModal,
  isAiPanelOpen,
  isAiEnabled = false,
  onToggleAiPanel,
  workspaceMode = "sql",
  onChangeWorkspaceMode,
  dashboardSidebarOpen = true,
  onToggleDashboardSidebar,
}) {
  const { openSettingsTab, activeTabId, workspace } = useSqlFiles();

  const handleTabClick = (tab) => {
    if (workspaceMode !== "sql") {
      onChangeWorkspaceMode?.("sql");
      setActiveTab(tab);
      setSidebarCollapsed(false);
      return;
    }
    if (sidebarCollapsed) {
      setActiveTab(tab);
      setSidebarCollapsed(false);
    } else if (activeTab === tab) {
      setSidebarCollapsed(true);
    } else {
      setActiveTab(tab);
    }
  };

  return (
    <div className="hidden sm:flex flex-col items-center justify-between w-12 h-full bg-(--color-bg-secondary) border-r border-(--color-border) select-none shrink-0 z-40">
      {/* Top Icons */}
      <div className="flex flex-col items-center w-full">
        {/* Home / Workspace Switcher */}
        <button
          onClick={() => onChangeWorkspaceMode?.("home")}
          className={`relative flex items-center justify-center w-12 h-12 transition-colors cursor-pointer ${
            workspaceMode === "home"
              ? "text-(--color-accent)"
              : "text-[#858585] hover:text-white"
          }`}
          title="Home — Choose Workspace (SQL Studio / Dashboards)"
        >
          {workspaceMode === "home" && (
            <span className="absolute left-0 top-0 bottom-0 w-[2px] bg-(--color-accent)" />
          )}
          <Home size={19} />
        </button>

        {/* Subtle divider separating global Home switcher from mode icons */}
        <div className="w-6 h-px bg-(--color-border)/70 my-1" />

        {/* SQL Studio Sidebar Tabs */}
        {workspaceMode === "sql" && (
          <>
            {/* Files Tab */}
            <button
              onClick={() => handleTabClick("files")}
              className={`relative flex items-center justify-center w-12 h-12 transition-colors cursor-pointer ${
                !sidebarCollapsed && activeTab === "files"
                  ? "text-white"
                  : "text-[#858585] hover:text-white"
              }`}
              title={isMac ? "Explorer (Files, Open Editors) (⌘⇧E)" : "Explorer (Files, Open Editors) (Ctrl+Shift+E)"}
            >
              {!sidebarCollapsed && activeTab === "files" && (
                <span className="absolute left-0 top-0 bottom-0 w-[2px] bg-white" />
              )}
              <Folder size={20} />
            </button>

            {/* Search Tab */}
            <button
              onClick={() => handleTabClick("search")}
              className={`relative flex items-center justify-center w-12 h-12 transition-colors cursor-pointer ${
                !sidebarCollapsed && activeTab === "search"
                  ? "text-white"
                  : "text-[#858585] hover:text-white"
              }`}
              title="Search in Files"
            >
              {!sidebarCollapsed && activeTab === "search" && (
                <span className="absolute left-0 top-0 bottom-0 w-[2px] bg-white" />
              )}
              <Search size={20} />
            </button>

            {/* Schema Explorer Tab */}
            <button
              onClick={() => handleTabClick("schema")}
              className={`relative flex items-center justify-center w-12 h-12 transition-colors cursor-pointer ${
                !sidebarCollapsed && activeTab === "schema"
                  ? "text-white"
                  : "text-[#858585] hover:text-white"
              }`}
              title={isMac ? "Schema Explorer (⌘⇧K)" : "Schema Explorer (Ctrl+Shift+K)"}
            >
              {!sidebarCollapsed && activeTab === "schema" && (
                <span className="absolute left-0 top-0 bottom-0 w-[2px] bg-white" />
              )}
              <Database size={20} />
            </button>

            {/* Compute & Session Manager Tab */}
            <button
              onClick={() => handleTabClick("compute")}
              className={`relative flex items-center justify-center w-12 h-12 transition-colors cursor-pointer ${
                !sidebarCollapsed && activeTab === "compute"
                  ? "text-white"
                  : "text-[#858585] hover:text-white"
              }`}
              title={isMac ? "Compute & Session Manager (Spark & Doris) (⌘⇧M)" : "Compute & Session Manager (Spark & Doris) (Ctrl+Shift+M)"}
            >
              {!sidebarCollapsed && activeTab === "compute" && (
                <span className="absolute left-0 top-0 bottom-0 w-[2px] bg-white" />
              )}
              <Cpu size={20} />
            </button>
          </>
        )}

        {/* Dedicated Dashboards Workspace */}
        {workspaceMode === "dashboards" && (
          <button
            onClick={() => onToggleDashboardSidebar?.()}
            className={`relative flex items-center justify-center w-12 h-12 transition-colors cursor-pointer ${
              dashboardSidebarOpen ? "text-indigo-400" : "text-[#858585] hover:text-indigo-300"
            }`}
            title={dashboardSidebarOpen ? "Hide Dashboards Explorer" : "Show Dashboards Explorer"}
          >
            {dashboardSidebarOpen && (
              <span className="absolute left-0 top-0 bottom-0 w-[2px] bg-indigo-400" />
            )}
            <LayoutDashboard size={20} />
          </button>
        )}

        {/* AI Copilot & SQL Agent Tab (Opt-in via Settings -> features.aiAssistant) */}
        {isAiEnabled && (
          <button
            onClick={onToggleAiPanel}
            className={`relative flex items-center justify-center w-12 h-12 transition-colors cursor-pointer ${
              isAiPanelOpen
                ? "text-purple-400"
                : "text-[#858585] hover:text-purple-300"
            }`}
            title={isMac ? "Toggle Chat (⌘⇧A)" : "Toggle Chat (Ctrl+Shift+A)"}
          >
            {isAiPanelOpen && (
              <span className="absolute left-0 top-0 bottom-0 w-[2px] bg-purple-500 shadow-[0_0_8px_rgba(168,85,247,0.8)]" />
            )}
            <Sparkles size={20} />
          </button>
        )}

        {/* Local Workspace / Git Directory Sync */}
        <button
          onClick={onOpenWorkspaceModal}
          className={`relative flex items-center justify-center w-12 h-12 transition-colors cursor-pointer ${
            workspace?.isConnected ? "text-emerald-400 hover:text-emerald-300" : "text-[#858585] hover:text-white"
          }`}
          title={
            workspace?.isConnected
              ? `Local Workspace: ${workspace.name}${workspace.git?.isGit ? ` (${workspace.git.branch})` : ""} — Click to manage`
              : "Open or Create Local Workspace / Git Repo"
          }
        >
          {workspace?.isConnected ? (
            workspace.git?.isGit ? (
              <GitBranch size={19} className="text-blue-400" />
            ) : (
              <HardDrive size={19} className="text-emerald-400" />
            )
          ) : (
            <HardDrive size={19} />
          )}
          {workspace?.isConnected && (
            <span className="absolute bottom-2.5 right-2.5 w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]" />
          )}
        </button>
      </div>

      {/* Bottom Icons */}
      <div className="flex flex-col items-center w-full pb-1">
        {/* Settings Tab */}
        <button
          onClick={() => {
            if (onOpenSettings) {
              onOpenSettings();
            } else {
              openSettingsTab();
            }
          }}
          className={`relative flex items-center justify-center w-12 h-12 transition-colors cursor-pointer ${
            isSettingsOpen || activeTabId === "settings"
              ? "text-white"
              : "text-[#858585] hover:text-white"
          }`}
          title={isMac ? "Preferences: Open Settings (⌘,)" : "Preferences: Open Settings (Ctrl+,)"}
        >
          {(isSettingsOpen || activeTabId === "settings") && (
            <span className="absolute left-0 top-0 bottom-0 w-[2px] bg-white" />
          )}
          <Settings size={20} className="hover:rotate-45 transition-transform duration-300" />
        </button>
      </div>
    </div>
  );
}
