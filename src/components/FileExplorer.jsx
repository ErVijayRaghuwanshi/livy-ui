import { useState, useEffect, useRef, forwardRef, useImperativeHandle } from "react";
import {
  FileCode,
  FileText,
  Terminal,
  FilePlus,
  Trash2,
  Edit2,
  Search,
  X,
  FolderOpen,
  Folder,
  FolderPlus,
  ChevronRight,
  ChevronDown,
  AlertTriangle,
  HardDrive,
  RefreshCw,
  GitBranch,
  Download,
  Upload,
  Info,
  Sparkles,
  Globe,
  Database,
  ArrowRight,
  LayoutDashboard,
  FileSpreadsheet,
  Table2,
  Layers,
} from "lucide-react";
import { useSqlFiles } from "../context/SqlFilesContext";
import { useLivy } from "../context/LivyContext";
import { useSchema } from "../context/SchemaContext";
import { useToast } from "./Toast";
import WorkspaceModal from "./WorkspaceModal";
import { createDefaultDashboard, isDashboardFile, serializeDashboardContent } from "../utils/dashboardSchema";
import { isDataFileName, getFileCategory } from "../services/fileSystemService";
import {
  mountDataFileInDuckDB,
  buildStarterQueryForDataFile,
  listMountedDuckDBFiles,
  hydrateDuckDBFilesMetadata,
  unmountDuckDBFile,
  getDataFileFormat,
} from "../services/duckdbApi";
import { DATA_SOURCE_TYPES } from "../utils/constants";
import { resolveHostForEngine } from "../utils/tableCompute";

function FileItemIcon({ fileName = "", isActive = false, isOpen = false, size = 13 }) {
  const lower = fileName.toLowerCase();
  if (isDashboardFile(lower)) {
    return <LayoutDashboard size={size} className={`shrink-0 ${isActive ? "text-indigo-400" : isOpen ? "text-indigo-400/85" : "text-indigo-400/65"}`} />;
  }
  if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
    return <FileSpreadsheet size={size} className={`shrink-0 ${isActive ? "text-emerald-400" : "text-emerald-400/75"}`} />;
  }
  if (lower.endsWith(".csv") || lower.endsWith(".tsv")) {
    return <Table2 size={size} className={`shrink-0 ${isActive ? "text-teal-400" : "text-teal-400/75"}`} />;
  }
  if (lower.endsWith(".parquet")) {
    return <Layers size={size} className={`shrink-0 ${isActive ? "text-yellow-400" : "text-yellow-400/75"}`} />;
  }
  if (lower.endsWith(".duckdb") || lower.endsWith(".db")) {
    return <Database size={size} className={`shrink-0 ${isActive ? "text-amber-400" : "text-amber-400/75"}`} />;
  }
  if (lower.endsWith(".md")) {
    return <FileText size={size} className={`shrink-0 ${isActive ? "text-sky-400" : isOpen ? "text-sky-400/80" : "text-sky-400/60"}`} />;
  }
  if (lower.endsWith(".json")) {
    return <FileCode size={size} className={`shrink-0 ${isActive ? "text-amber-400" : isOpen ? "text-amber-400/80" : "text-amber-400/60"}`} />;
  }
  if (lower.endsWith(".py")) {
    return <FileCode size={size} className={`shrink-0 ${isActive ? "text-blue-400" : isOpen ? "text-blue-400/80" : "text-blue-400/60"}`} />;
  }
  if (lower.endsWith(".sh") || lower.endsWith(".bash")) {
    return <Terminal size={size} className={`shrink-0 ${isActive ? "text-emerald-400" : isOpen ? "text-emerald-400/80" : "text-emerald-400/60"}`} />;
  }
  return (
    <FileCode
      size={size}
      className={`shrink-0 ${
        isActive
          ? "text-[#ff7b72]"
          : isOpen
          ? "text-[#ff7b72]/85"
          : "text-[#ff7b72]/65"
      }`}
    />
  );
}

const FileExplorer = forwardRef(({ onInsertAtCursor, showHeaderFooter = true, onOpenWorkspaceModal }, ref) => {
  const {
    files,
    openFiles,
    activeTabId,
    openFile,
    previewFile,
    removeFile,
    renameFile,
    addFile,
    addBrowserFile,
    saveBrowserFileToWorkspace,
    copyWorkspaceFileToBrowser,
    moveWorkspaceFile,
    dirtyFiles,
    workspace,
    isFsSupported,
    openWorkspaceFolder,
    reconnectWorkspace,
    refreshWorkspace,
    disconnectWorkspace,
    createWorkspaceFolder,
    deleteWorkspaceFolder,
    addFileToFolder,
    openSingleFile,
    saveCurrentFileAs,
  } = useSqlFiles();

  const { addToast } = useToast();
  const { hosts, setTabCompute, isDuckDB } = useLivy();
  const { refreshSchema } = useSchema();

  const [searchQuery, setSearchQuery] = useState("");
  const [fileCategoryFilter, setFileCategoryFilter] = useState("all"); // "all" | "code" | "data"
  const [dataFiles, setDataFiles] = useState(() => listMountedDuckDBFiles());
  const dataFileInputRef = useRef(null);

  useEffect(() => {
    hydrateDuckDBFilesMetadata().then((list) => {
      if (list.length > 0) setDataFiles(list);
    });
  }, []);
  const [selectedFileId, setSelectedFileId] = useState(null);
  const [renamingId, setRenamingId] = useState(null);
  const [renameValue, setRenameValue] = useState("");
  const [showUnsupportedModal, setShowUnsupportedModal] = useState(false);
  const [showWorkspaceModal, setShowWorkspaceModal] = useState(false);

  // Fine Drag & Drop state
  const [draggedItem, setDraggedItem] = useState(null); // { id, name, source: 'workspace'|'browser', file }
  const [dragOverTarget, setDragOverTarget] = useState(null); // { type: 'workspace'|'browser'|'folder', path?: string, handle?: any }

  const [expandedSections, setExpandedSections] = useState({
    workspace: true,
    browser: true,
    dataFiles: true,
  });

  const [expandedGroups, setExpandedGroups] = useState({
    sql: true,
    dashboard: true,
    docs: true,
  });

  const toggleGroup = (groupId) => {
    setExpandedGroups((prev) => ({
      ...prev,
      [groupId]: !prev[groupId],
    }));
  };

  const toggleSection = (section) => {
    setExpandedSections((prev) => ({
      ...prev,
      [section]: !prev[section],
    }));
  };

  const handleOpenWorkspace = () => {
    if (onOpenWorkspaceModal) {
      onOpenWorkspaceModal();
    } else {
      setShowWorkspaceModal(true);
    }
  };

  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState(null); // { type: 'file'|'folder', id, name, handle, parentHandle }

  const workspaceFiles = files.filter((f) => f.isLocalDisk);
  const browserFiles = files.filter(
    (f) => !f.isLocalDisk && !f.isUntitled && !isDashboardFile(f)
  );

  const handleCopyToWorkspace = async (file, e) => {
    e?.stopPropagation();
    if (!workspace.isConnected || !workspace.handle) return;
    try {
      await saveBrowserFileToWorkspace(file.id);
      addToast("ok", `Copied "${file.name}" to workspace folder`, null, "Saved to Workspace");
    } catch (err) {
      addToast("error", err.message || "Failed to copy file to workspace", null, "Copy Error");
    }
  };

  // Fine Drag & Drop Event Handlers
  const handleDragStart = (e, file, source) => {
    const item = { id: file.id, name: file.name, source, file };
    setDraggedItem(item);
    e.dataTransfer.setData("application/json", JSON.stringify({ id: file.id, name: file.name, source }));
    e.dataTransfer.effectAllowed = "copyMove";
  };

  const handleDragEnd = () => {
    setDraggedItem(null);
    setDragOverTarget(null);
  };

  const handleDragOver = (e, target) => {
    e.preventDefault();
    e.stopPropagation();

    // Disallow dropping onto self or same folder
    if (draggedItem) {
      if (target.type === "folder" && draggedItem.source === "workspace") {
        const file = files.find((f) => f.id === draggedItem.id);
        if (file && (file.parentDirHandle === target.handle || (!file.parentDirHandle && target.handle === workspace.handle))) {
          e.dataTransfer.dropEffect = "none";
          return;
        }
      }

      if (target.type === "workspace" && draggedItem.source === "workspace") {
        const file = files.find((f) => f.id === draggedItem.id);
        if (!file?.parentDirHandle || file.parentDirHandle === workspace.handle) {
          e.dataTransfer.dropEffect = "none";
          return;
        }
      }

      if (target.type === "browser" && draggedItem.source === "browser") {
        e.dataTransfer.dropEffect = "none";
        return;
      }
    }

    e.dataTransfer.dropEffect = "copy";
    if (
      dragOverTarget?.id !== target.id ||
      dragOverTarget?.type !== target.type ||
      dragOverTarget?.path !== target.path
    ) {
      setDragOverTarget(target);
    }
  };

  const handleDragLeave = (e, target) => {
    e.preventDefault();
    e.stopPropagation();
    if (
      (target.path && dragOverTarget?.path === target.path) ||
      (target.type && dragOverTarget?.type === target.type && !target.path)
    ) {
      setDragOverTarget(null);
    }
  };

  const handleDrop = async (e, target) => {
    e.preventDefault();
    e.stopPropagation();
    const item = draggedItem;
    setDraggedItem(null);
    setDragOverTarget(null);

    // Handle OS external files dropped
    if (!item && e.dataTransfer.files?.length > 0) {
      try {
        const file = e.dataTransfer.files[0];
        const content = await file.text();
        const fileName = file.name;

        if (target.type === "workspace" || target.type === "folder") {
          const parent = target.handle || workspace.handle;
          if (parent) {
            await addFileToFolder(parent, fileName, content);
            addToast("ok", `Imported "${fileName}" to workspace`, null, "File Imported");
            return;
          }
        }
        await addFile({ name: fileName, content, target: "browser" });
        addToast("ok", `Imported "${fileName}" to Browser Storage`, null, "File Imported");
      } catch (err) {
        addToast("error", err.message || "Failed to import dropped file", null, "Import Error");
      }
      return;
    }

    if (!item) return;

    try {
      if (target.type === "browser") {
        if (item.source === "workspace") {
          const copiedName = await copyWorkspaceFileToBrowser(item.id);
          addToast("ok", `Copied "${copiedName || item.name}" to Browser Storage`, null, "Copied to Browser");
        }
      } else if (target.type === "workspace") {
        if (item.source === "browser") {
          const res = await saveBrowserFileToWorkspace(item.id, workspace.handle);
          addToast("ok", `Saved "${res?.name || item.name}" to workspace root`, null, "Saved to Workspace");
        } else if (item.source === "workspace") {
          await moveWorkspaceFile(item.id, workspace.handle);
          addToast("ok", `Moved "${item.name}" to workspace root`, null, "Moved File");
        }
      } else if (target.type === "folder") {
        if (item.source === "browser") {
          const res = await saveBrowserFileToWorkspace(item.id, target.handle);
          if (target.path) {
            setExpandedFolders((prev) => ({ ...prev, [target.path]: true }));
          }
          addToast("ok", `Saved "${res?.name || item.name}" into "${target.name}"`, null, "Saved to Folder");
        } else if (item.source === "workspace") {
          await moveWorkspaceFile(item.id, target.handle);
          if (target.path) {
            setExpandedFolders((prev) => ({ ...prev, [target.path]: true }));
          }
          addToast("ok", `Moved "${item.name}" into "${target.name}"`, null, "Moved File");
        }
      }
    } catch (err) {
      addToast("error", err.message || "Failed to complete drag-and-drop operation", null, "Drag & Drop Error");
    }
  };

  // Expanded folders state: map of folder path -> boolean
  const [expandedFolders, setExpandedFolders] = useState({});

  // Inline creation state: { parentHandle, parentPath, type: 'file'|'folder' }
  const [creatingItem, setCreatingItem] = useState(null);
  const [createItemName, setCreateItemName] = useState("");

  const searchInputRef = useRef(null);
  const containerRef = useRef(null);
  const createInputRef = useRef(null);

  useImperativeHandle(ref, () => ({
    focusSearch: () => {
      searchInputRef.current?.focus();
    },
  }));

  const toggleFolder = (folderPath) => {
    setExpandedFolders((prev) => ({
      ...prev,
      [folderPath]: prev[folderPath] === undefined ? false : !prev[folderPath],
    }));
  };

  const isFolderExpanded = (folderPath) => {
    return expandedFolders[folderPath] !== false; // Default expanded
  };

  const handleOpenDataFile = async (fileObj, { registerTable = false } = {}) => {
    try {
      const duckHost = resolveHostForEngine(DATA_SOURCE_TYPES.DUCKDB, hosts);
      const storageConfig = {
        storageMode: duckHost?.storageMode || "memory",
        dbName: duckHost?.dbName || "livy_local.duckdb",
      };

      let meta = null;
      if (fileObj.rawFile || fileObj.fileHandle || fileObj.buffer) {
        meta = await mountDataFileInDuckDB({
          name: fileObj.name,
          file: fileObj.rawFile || null,
          fileHandle: fileObj.fileHandle || null,
          buffer: fileObj.buffer || null,
          registerTable: registerTable || getDataFileFormat(fileObj.name) === "excel",
          ...storageConfig,
        });
      } else {
        // Already persisted in IndexedDB: ensure DuckDB is initialized (which restores IDB files)
        const { initDuckDB } = await import("../services/duckdbApi");
        await initDuckDB(storageConfig);
        meta = listMountedDuckDBFiles().find((f) => f.name === fileObj.name) || {
          virtualPath: fileObj.name,
          name: fileObj.name,
          tableName: fileObj.tableName || null,
          registeredTables: fileObj.tableName ? [fileObj.tableName] : [],
        };
      }
      setDataFiles(listMountedDuckDBFiles());

      const starterSql = buildStarterQueryForDataFile(meta.virtualPath, meta.tableName);
      const tabBaseName = fileObj.name.replace(/\.[^/.]+$/, "");
      const targetTabName = `${tabBaseName}.duckdb.sql`;
      const existingTab = files.find((f) => f.name.toLowerCase() === targetTabName.toLowerCase());
      if (existingTab) {
        openFile(existingTab.id);
        setTabCompute(existingTab, DATA_SOURCE_TYPES.DUCKDB, duckHost?.id || null, "manual");
      } else {
        const newTab = await addFile({
          name: targetTabName,
          content: `-- Mounted ${fileObj.name} in DuckDB\n${starterSql}`,
          target: "browser",
        });
        if (newTab) {
          setTabCompute(newTab, DATA_SOURCE_TYPES.DUCKDB, duckHost?.id || null, "manual");
        }
      }
      if (isDuckDB && (registerTable || meta.registeredTables?.length > 0)) {
        refreshSchema();
      }
      addToast(
        "success",
        meta.registeredTables?.length
          ? `Loaded ${fileObj.name} as table "${meta.registeredTables.join(", ")}"`
          : `Mounted ${fileObj.name} in DuckDB`,
        null,
        "DuckDB Dataset"
      );
    } catch (err) {
      addToast("error", err?.message || `Failed to mount ${fileObj.name} in DuckDB`, null, "DuckDB Dataset");
    }
  };

  const handleUploadDataFiles = async (fileList) => {
    const picked = Array.from(fileList || []);
    if (picked.length === 0) return;
    const duckHost = resolveHostForEngine(DATA_SOURCE_TYPES.DUCKDB, hosts);
    for (const f of picked) {
      try {
        const meta = await mountDataFileInDuckDB({
          name: f.name,
          file: f,
          registerTable: true,
          persist: true,
          storageMode: duckHost?.storageMode || "memory",
          dbName: duckHost?.dbName || "livy_local.duckdb",
        });
        const tblInfo = meta.registeredTables?.length
          ? ` as table "${meta.registeredTables.join(", ")}"`
          : "";
        addToast("success", `Uploaded "${f.name}"${tblInfo}`, null, "Data Files");
      } catch (err) {
        addToast("error", err?.message || `Failed to load "${f.name}"`, null, "Data Files");
      }
    }
    setDataFiles(listMountedDuckDBFiles());
    setExpandedSections((prev) => ({ ...prev, dataFiles: true }));
    if (isDuckDB) refreshSchema();
  };

  const handleRemoveDataFile = async (virtualPath, e) => {
    e?.stopPropagation();
    await unmountDuckDBFile(virtualPath);
    setDataFiles(listMountedDuckDBFiles());
  };

  const matchesCategoryFilter = (file) => {
    if (!file) return true;
    const cat = getFileCategory(file);
    if (cat === "dashboard") return false;
    if (fileCategoryFilter === "all") return true;
    return cat === fileCategoryFilter;
  };

  const filteredDataFiles = dataFiles.filter(
    (df) => !searchQuery || df.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const visibleNonDataFiles = files.filter(
    (f) => !f.isUntitled && getFileCategory(f) !== "data" && getFileCategory(f) !== "dashboard"
  );
  const categoryCounts = {
    all: visibleNonDataFiles.length + dataFiles.length,
    sql: visibleNonDataFiles.filter((f) => getFileCategory(f) === "sql").length,
    docs: visibleNonDataFiles.filter((f) => getFileCategory(f) === "docs").length,
    data: dataFiles.length,
  };

  const FILE_GROUPS = [
    { id: "sql", label: "SQL & Scripts", icon: FileCode, color: "text-[#ff7b72]", defaultExt: ".sql" },
    { id: "docs", label: "Docs & Notes", icon: FileText, color: "text-sky-400", defaultExt: ".md" },
  ];

  const renderCategorizedGroups = (fileList, renderRowFn, { allowCreate = false } = {}) => {
    const groupsToRender = FILE_GROUPS.filter((g) => {
      if (fileCategoryFilter !== "all" && fileCategoryFilter !== g.id) return false;
      const count = fileList.filter((f) => getFileCategory(f) === g.id).length;
      return fileCategoryFilter === g.id || count > 0;
    });

    if (groupsToRender.length === 0) return null;

    return (
      <div className="divide-y divide-(--color-border)/25">
        {groupsToRender.map((g) => {
          const items = fileList.filter((f) => getFileCategory(f) === g.id);
          const Icon = g.icon;
          const isExpanded = searchQuery ? true : expandedGroups[g.id] !== false;
          return (
            <div key={g.id}>
              <div
                onClick={() => toggleGroup(g.id)}
                className="flex items-center justify-between px-2.5 py-1 bg-(--color-bg-secondary)/35 hover:bg-(--color-bg-tertiary)/30 cursor-pointer select-none group"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  {isExpanded ? (
                    <ChevronDown size={11} className="text-(--color-text-muted) shrink-0" />
                  ) : (
                    <ChevronRight size={11} className="text-(--color-text-muted) shrink-0" />
                  )}
                  <Icon size={11} className={`${g.color} shrink-0`} />
                  <span className="text-[10px] font-semibold text-(--color-text-secondary) uppercase tracking-wider truncate">
                    {g.label}
                  </span>
                  <span className="px-1 py-0.2 text-[9px] bg-(--color-bg-tertiary) text-(--color-text-muted) rounded-full font-semibold shrink-0">
                    {items.length}
                  </span>
                </div>
                {allowCreate && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (g.id === "dashboard") {
                        const dashName = `dashboard-${Date.now().toString().slice(-4)}.dashboard.json`;
                        addFile({
                          name: dashName,
                          content: serializeDashboardContent(createDefaultDashboard(dashName)),
                          target: "browser",
                          fileType: "dashboard",
                        });
                      } else if (g.id === "docs") {
                        addFile({
                          name: `notes-${Date.now().toString().slice(-4)}.md`,
                          content: "# Notes\n\n",
                          target: "browser",
                          fileType: "markdown",
                        });
                      } else {
                        handleStartCreate("browser", "", "file");
                      }
                    }}
                    className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-(--color-accent) transition-opacity cursor-pointer"
                    title={`New ${g.label}`}
                  >
                    <FilePlus size={11} />
                  </button>
                )}
              </div>
              {isExpanded && (
                <div className="py-0.5">
                  {items.length === 0 ? (
                    <div className="px-6 py-2 text-[11px] text-(--color-text-muted) italic">
                      No {g.label.toLowerCase()}
                    </div>
                  ) : (
                    items.map(renderRowFn)
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const filteredFiles = files.filter((file) =>
    !file.isUntitled &&
    matchesCategoryFilter(file) &&
    (file.relativePath || file.name).toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleFileClick = (fileId) => {
    const target = files.find((f) => f.id === fileId);
    if (target && (target.isDataFile || isDataFileName(target.name))) {
      setSelectedFileId(fileId);
      handleOpenDataFile(target);
      return;
    }
    setSelectedFileId(fileId);
    previewFile(fileId);
    containerRef.current?.focus();
  };

  const handleFileDoubleClick = (fileId) => {
    const target = files.find((f) => f.id === fileId);
    if (target && (target.isDataFile || isDataFileName(target.name))) {
      handleOpenDataFile(target, { registerTable: true });
      return;
    }
    openFile(fileId);
  };

  const handleSearchChange = (val) => {
    setSearchQuery(val);
    if (val.trim()) {
      const filtered = files.filter((file) =>
        (file.relativePath || file.name).toLowerCase().includes(val.toLowerCase())
      );
      if (filtered.length > 0) {
        setSelectedFileId(filtered[0].id);
      } else {
        setSelectedFileId(null);
      }
    } else {
      setSelectedFileId(activeTabId || (files.length > 0 ? files[0].id : null));
    }
  };

  const handleStartRename = (file, e) => {
    e?.stopPropagation();
    setRenamingId(file.id);
    setRenameValue(file.name);
    setSelectedFileId(file.id);
  };

  const handleFinishRename = (id) => {
    const trimmed = renameValue.trim();
    if (trimmed) {
      const file = files.find((f) => f.id === id);
      if (file && file.name !== trimmed) {
        renameFile(id, trimmed);
      }
    }
    setRenamingId(null);
  };

  const handleDeleteFile = (file, e) => {
    e?.stopPropagation();
    if (files.length === 1 && !workspace.isConnected) {
      return;
    }
    setDeleteConfirmTarget({
      type: "file",
      id: file.id,
      name: file.name,
      isLocalDisk: file.isLocalDisk,
    });
  };

  const handleDeleteFolder = (folderNode, e) => {
    e?.stopPropagation();
    setDeleteConfirmTarget({
      type: "folder",
      name: folderNode.name,
      handle: folderNode.handle,
      parentHandle: folderNode.parentHandle,
    });
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirmTarget) return;

    if (deleteConfirmTarget.type === "file") {
      removeFile(deleteConfirmTarget.id);
      if (selectedFileId === deleteConfirmTarget.id) {
        setSelectedFileId(null);
      }
    } else if (deleteConfirmTarget.type === "folder") {
      try {
        await deleteWorkspaceFolder(deleteConfirmTarget.parentHandle, deleteConfirmTarget.name);
        addToast("ok", `Deleted folder "${deleteConfirmTarget.name}"`, null, "Folder Deleted");
      } catch (err) {
        addToast("error", err.message || "Failed to delete folder", null, "Delete Error");
      }
    }
    setDeleteConfirmTarget(null);
  };

  // Helper to dynamically pick the icon for the file being created based on typed extension
  const getCreatingItemIcon = (name, type) => {
    if (type === "folder") {
      return <Folder size={13} className="text-amber-400 shrink-0" />;
    }
    const trimmed = (name || "").trim().toLowerCase();
    if (trimmed.endsWith(".md") || trimmed === "readme") {
      return <FileText size={13} className="text-sky-400 shrink-0" />;
    }
    if (trimmed.endsWith(".json")) {
      return <FileCode size={13} className="text-amber-300 shrink-0" />;
    }
    if (trimmed.endsWith(".py")) {
      return <FileCode size={13} className="text-emerald-400 shrink-0" />;
    }
    return <FileCode size={13} className="text-[#ff7b72] shrink-0" />;
  };

  // Trigger inline creation of a file or folder (VS Code style)
  const handleStartCreate = (parentHandle, parentPath, type) => {
    let targetHandle = parentHandle;
    if (!targetHandle && !workspace.isConnected) {
      targetHandle = "browser";
      if (!expandedSections.browser) {
        setExpandedSections((prev) => ({ ...prev, browser: true }));
      }
    }
    setCreatingItem({ parentHandle: targetHandle, parentPath, type });
    setCreateItemName("");
    if (parentPath && !isFolderExpanded(parentPath)) {
      toggleFolder(parentPath);
    }
    setTimeout(() => {
      createInputRef.current?.focus();
    }, 50);
  };

  const handleFinishCreate = async () => {
    if (!creatingItem) return;
    const trimmed = createItemName.trim();
    if (!trimmed) {
      setCreatingItem(null);
      return;
    }

    if (creatingItem.type === "folder") {
      try {
        await createWorkspaceFolder(creatingItem.parentHandle, trimmed);
        addToast("ok", `Created folder "${trimmed}"`, null, "Folder Created");
      } catch (err) {
        addToast("error", err.message || "Failed to create folder", null, "Creation Error");
      }
    } else {
      // VS Code style: resolve file type dynamically from the extension the user typed!
      const fileName = trimmed;
      const lower = fileName.toLowerCase();
      const isDash = isDashboardFile(lower);
      const isMd = lower.endsWith(".md") || lower === "readme" || lower.startsWith("readme.");
      const isJson = lower.endsWith(".json");
      const isSql = lower.endsWith(".sql") || lower.endsWith(".sparksql") || lower.endsWith(".hql");
      const baseName = fileName.replace(/\.[^.]+$/, "");
      const initialContent = isDash
        ? serializeDashboardContent(createDefaultDashboard(baseName))
        : isMd
        ? `# ${baseName}\n\nWrite your documentation, notes, or runbook here.\n`
        : isJson
        ? "{\n  \n}\n"
        : isSql
        ? "-- Write your SQL here\nSELECT 1;\n"
        : "";

      try {
        if (workspace.isConnected && creatingItem.parentHandle && creatingItem.parentHandle !== "browser") {
          await addFileToFolder(creatingItem.parentHandle, fileName, initialContent);
        } else {
          await addFile({
            name: fileName,
            content: initialContent,
            target: "browser",
            fileType: isDash ? "dashboard" : isMd ? "markdown" : isSql ? "sql" : "plaintext",
          });
        }
        addToast("ok", `Created "${fileName}"`, null, "File Created");
      } catch (err) {
        addToast("error", err.message || "Failed to create file", null, "Creation Error");
      }
    }
    setCreatingItem(null);
  };

  const handleReconnect = async () => {
    const success = await reconnectWorkspace();
    if (success) {
      addToast("ok", "Re-connected to local workspace folder", null, "Workspace Reconnected");
    } else {
      addToast("error", "Permission was not granted to access the folder", null, "Access Denied");
    }
  };

  const handleRefresh = async () => {
    await refreshWorkspace();
    addToast("ok", "Synced latest files with local disk", null, "Sync Complete");
  };

  const handleDisconnect = async () => {
    await disconnectWorkspace();
    addToast("ok", "Disconnected from folder. Switched to scratchpad mode.", null, "Folder Closed");
  };

  const handleOpenSingle = async () => {
    if (!isFsSupported) {
      setShowUnsupportedModal(true);
      return;
    }
    try {
      const res = await openSingleFile();
      if (res) {
        addToast("ok", `Opened "${res.name}" from disk`, null, "File Opened");
      }
    } catch (err) {
      addToast("error", err.message || "Failed to open file", null, "File Open Error");
    }
  };

  const handleSaveAs = async (fileId, e) => {
    e?.stopPropagation();
    if (!isFsSupported) {
      setShowUnsupportedModal(true);
      return;
    }
    try {
      const res = await saveCurrentFileAs(fileId);
      if (res) {
        addToast("ok", `Saved "${res.name}" directly to disk`, null, "File Saved to Disk");
      }
    } catch (err) {
      addToast("error", err.message || "Failed to save file to disk", null, "Save Error");
    }
  };

  // Sync selection to active tab on mount or tab switch if search is empty
  useEffect(() => {
    if (!searchQuery && activeTabId) {
      setSelectedFileId(activeTabId);
    }
  }, [activeTabId, searchQuery]);

  const handleKeyDown = (e) => {
    if (!selectedFileId) return;
    const isInsideInput =
      document.activeElement === searchInputRef.current ||
      document.activeElement === createInputRef.current;

    if ((e.key === "Delete" || e.key === "Backspace") && renamingId === null) {
      if (isInsideInput) return;
      e.preventDefault();
      const file = files.find((f) => f.id === selectedFileId);
      if (file) {
        handleDeleteFile(file, e);
      }
    }

    if (e.key === "F2" && renamingId === null) {
      if (isInsideInput) return;
      e.preventDefault();
      const file = files.find((f) => f.id === selectedFileId);
      if (file) {
        handleStartRename(file, e);
      }
    }

    if (e.key === "Enter" && renamingId === null) {
      e.preventDefault();
      handleFileClick(selectedFileId);
    }

    if (e.key === "ArrowDown" && renamingId === null) {
      e.preventDefault();
      const idx = filteredFiles.findIndex((f) => f.id === selectedFileId);
      if (idx < filteredFiles.length - 1) {
        setSelectedFileId(filteredFiles[idx + 1].id);
      }
    }

    if (e.key === "ArrowUp" && renamingId === null) {
      e.preventDefault();
      const idx = filteredFiles.findIndex((f) => f.id === selectedFileId);
      if (idx > 0) {
        setSelectedFileId(filteredFiles[idx - 1].id);
      }
    }
  };

  const isFileOpen = (fileId) => openFiles.includes(fileId);

  // Recursive Tree Node Renderer
  const renderTreeNode = (node, depth = 0) => {
    if (node.kind === "directory") {
      const expanded = isFolderExpanded(node.path);
      const isCreatingInside = creatingItem && creatingItem.parentHandle === node.handle;
      const isDropTarget = dragOverTarget?.type === "folder" && dragOverTarget?.path === node.path;

      return (
        <div key={node.path || node.name} className="select-none">
          {/* Folder Row */}
          <div
            onClick={() => toggleFolder(node.path)}
            onDragOver={(e) => handleDragOver(e, { type: "folder", handle: node.handle, path: node.path, name: node.name })}
            onDragLeave={(e) => handleDragLeave(e, { type: "folder", handle: node.handle, path: node.path })}
            onDrop={(e) => handleDrop(e, { type: "folder", handle: node.handle, path: node.path, name: node.name })}
            className={`group flex items-center gap-1.5 px-2 py-1 text-xs cursor-pointer transition-colors rounded-sm ${
              isDropTarget
                ? "ring-2 ring-amber-500/70 bg-amber-500/15 text-amber-300"
                : "text-(--color-text-secondary) hover:text-(--color-text-primary) hover:bg-(--color-bg-tertiary)/60"
            }`}
            style={{ paddingLeft: `${Math.max(depth * 14 + 8, 8)}px` }}
          >
            <span className="shrink-0 text-(--color-text-muted) hover:text-(--color-text-primary)">
              {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            </span>
            <span className="shrink-0 text-amber-400">
              {expanded ? <FolderOpen size={14} /> : <Folder size={14} />}
            </span>
            <span className="truncate flex-1 font-medium text-[11px]">{node.name}</span>
            {isDropTarget && (
              <span className="text-[9px] px-1 py-0.2 rounded bg-amber-500/20 text-amber-300 font-mono shrink-0">
                Drop here
              </span>
            )}

            {/* Folder Actions on Hover (VS Code style: New File, New Folder, Delete) */}
            <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 touch-reveal shrink-0" onClick={(e) => e.stopPropagation()}>
              <button
                onClick={() => handleStartCreate(node.handle, node.path, "file")}
                className="p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-(--color-accent) transition-colors cursor-pointer"
                title="New File in this folder"
              >
                <FilePlus size={11} />
              </button>
              <button
                onClick={() => handleStartCreate(node.handle, node.path, "folder")}
                className="p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-amber-400 transition-colors cursor-pointer"
                title="New Subfolder in this folder"
              >
                <FolderPlus size={11} />
              </button>
              <button
                onClick={(e) => handleDeleteFolder(node, e)}
                className="p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-(--color-error) transition-colors cursor-pointer"
                title="Delete Folder"
              >
                <Trash2 size={11} />
              </button>
            </div>
          </div>

          {/* Children (if expanded) */}
          {expanded && (
            <div>
              {/* Inline Create Input inside this folder */}
              {isCreatingInside && (
                <div
                  className="flex items-center gap-1 px-2 py-1 bg-(--color-bg-primary)"
                  style={{ paddingLeft: `${(depth + 1) * 14 + 8}px` }}
                >
                  {getCreatingItemIcon(createItemName, creatingItem.type)}
                  <input
                    ref={createInputRef}
                    value={createItemName}
                    onChange={(e) => setCreateItemName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleFinishCreate();
                      if (e.key === "Escape") setCreatingItem(null);
                    }}
                    onBlur={handleFinishCreate}
                    placeholder={
                      creatingItem.type === "folder"
                        ? "Folder name"
                        : "File name"
                    }
                    className="flex-1 bg-(--color-bg-secondary) border border-(--color-accent) rounded px-1.5 py-0.5 text-xs text-(--color-text-primary) outline-none"
                  />
                </div>
              )}

              {node.children?.map((child) => renderTreeNode(child, depth + 1))}
            </div>
          )}
        </div>
      );
    }

    // File Node
    if (!matchesCategoryFilter(node)) return null;
    const file = node;
    const isSelected = selectedFileId === file.id;
    const isActive = activeTabId === file.id;
    const isBeingDragged = draggedItem?.id === file.id;

    return (
      <div
        key={file.id}
        draggable={renamingId !== file.id}
        onDragStart={(e) => handleDragStart(e, file, "workspace")}
        onDragEnd={handleDragEnd}
        onClick={() => handleFileClick(file.id)}
        onDoubleClick={() => handleFileDoubleClick(file.id)}
        className={`group flex items-center gap-1.5 px-2 py-1 text-xs cursor-pointer transition-colors ${
          isBeingDragged ? "opacity-40" : ""
        } ${
          isSelected
            ? "bg-(--color-bg-primary) text-(--color-text-primary)"
            : "text-(--color-text-secondary) hover:bg-(--color-bg-tertiary)/60"
        } ${isActive ? "border-l-2 border-l-(--color-accent)" : ""}`}
        style={{ paddingLeft: `${Math.max(depth * 14 + 8, 8)}px` }}
      >
        <FileItemIcon
          fileName={file.name}
          isActive={isActive}
          isOpen={isFileOpen(file.id)}
          size={13}
        />

        {renamingId === file.id ? (
          <div className="flex items-center gap-1 flex-1" onClick={(e) => e.stopPropagation()}>
            <input
              autoFocus
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onFocus={(e) => {
                const input = e.target;
                const dotIndex = input.value.lastIndexOf(".");
                if (dotIndex > 0) {
                  input.setSelectionRange(0, dotIndex);
                } else {
                  input.select();
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleFinishRename(file.id);
                if (e.key === "Escape") setRenamingId(null);
              }}
              onBlur={() => handleFinishRename(file.id)}
              className="flex-1 bg-(--color-bg-primary) border border-(--color-accent) rounded px-1 py-0.5 text-xs text-(--color-text-primary) outline-none"
            />
          </div>
        ) : (
          <>
            <span className="flex-1 truncate text-[11px]">{file.name}</span>

            {dirtyFiles?.[file.id] && (
              <span
                className="w-1.5 h-1.5 rounded-full bg-white shrink-0 mr-1 group-hover:hidden"
                title="Unsaved changes"
              />
            )}

            <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 touch-reveal shrink-0">
              <button
                onClick={(e) => handleSaveAs(file.id, e)}
                className="p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-emerald-400 transition-colors"
                title="Save As to Local Disk"
              >
                <Download size={11} />
              </button>
              <button
                onClick={(e) => handleStartRename(file, e)}
                className="p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-(--color-accent) transition-colors"
                title="Rename (F2)"
              >
                <Edit2 size={11} />
              </button>
              <button
                onClick={(e) => handleDeleteFile(file, e)}
                className="p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-(--color-error) transition-colors"
                title="Delete (Del)"
              >
                <Trash2 size={11} />
              </button>
            </div>
          </>
        )}
      </div>
    );
  };

  const renderBrowserFileRow = (file) => {
    const isSelected = selectedFileId === file.id;
    const isActive = activeTabId === file.id;
    const isBeingDragged = draggedItem?.id === file.id;

    return (
      <div
        key={file.id}
        draggable={renamingId !== file.id}
        onDragStart={(e) => handleDragStart(e, file, "browser")}
        onDragEnd={handleDragEnd}
        onClick={() => handleFileClick(file.id)}
        onDoubleClick={() => handleFileDoubleClick(file.id)}
        className={`group flex items-center gap-1.5 px-3 py-1.5 text-xs cursor-pointer transition-colors ${
          isBeingDragged ? "opacity-40" : ""
        } ${
          isSelected
            ? "bg-(--color-bg-primary) text-(--color-text-primary)"
            : "text-(--color-text-secondary) hover:bg-(--color-bg-tertiary)/60"
        } ${isActive ? "border-l-2 border-l-(--color-accent)" : ""}`}
      >
        <FileItemIcon
          fileName={file.name}
          isActive={isActive}
          isOpen={isFileOpen(file.id)}
          size={13}
        />

        {renamingId === file.id ? (
          <div className="flex items-center gap-1 flex-1" onClick={(e) => e.stopPropagation()}>
            <input
              autoFocus
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onFocus={(e) => {
                const input = e.target;
                const dotIndex = input.value.lastIndexOf(".");
                if (dotIndex > 0) {
                  input.setSelectionRange(0, dotIndex);
                } else {
                  input.select();
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleFinishRename(file.id);
                if (e.key === "Escape") setRenamingId(null);
              }}
              onBlur={() => handleFinishRename(file.id)}
              className="flex-1 bg-(--color-bg-primary) border border-(--color-accent) rounded px-1 py-0.5 text-xs text-(--color-text-primary) outline-none"
            />
          </div>
        ) : (
          <>
            <span className="flex-1 truncate text-[11px]">{file.name}</span>

            {dirtyFiles?.[file.id] && (
              <span
                className="w-1.5 h-1.5 rounded-full bg-white shrink-0 mr-1 group-hover:hidden"
                title="Unsaved changes"
              />
            )}

            <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 touch-reveal shrink-0">
              {workspace.isConnected && (
                <button
                  onClick={(e) => handleCopyToWorkspace(file, e)}
                  className="p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-(--color-accent) transition-colors"
                  title="Copy to Workspace Folder"
                >
                  <ArrowRight size={11} />
                </button>
              )}
              <button
                onClick={(e) => handleSaveAs(file.id, e)}
                className="p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-emerald-400 transition-colors"
                title="Save As to Local Disk"
              >
                <Download size={11} />
              </button>
              <button
                onClick={(e) => handleStartRename(file, e)}
                className="p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-(--color-accent) transition-colors"
                title="Rename (F2)"
              >
                <Edit2 size={11} />
              </button>
              <button
                onClick={(e) => handleDeleteFile(file, e)}
                className="p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-(--color-error) transition-colors"
                title="Delete (Del)"
              >
                <Trash2 size={11} />
              </button>
            </div>
          </>
        )}
      </div>
    );
  };

  return (
    <div
      ref={containerRef}
      className="livy-file-explorer flex flex-col h-full bg-(--color-bg-secondary) focus:outline-none select-none"
      onKeyDown={handleKeyDown}
      tabIndex={0}
    >
      {/* Header */}
      {showHeaderFooter && (
        <div className="flex items-center justify-between px-3 py-2 border-b border-(--color-border)">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs font-semibold text-(--color-text-secondary) uppercase tracking-wide truncate">
              {workspace.isConnected ? "Explorer" : "Files"}
            </span>
            {workspace.isConnected && (
              <span className="text-[9px] px-1 py-0.2 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-mono shrink-0">
                DISK & BROWSER
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={handleOpenWorkspace}
              className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) hover:text-(--color-accent) transition-colors cursor-pointer"
              title="Open or Create Local Workspace..."
            >
              <FolderOpen size={14} />
            </button>
            {workspace.isConnected && (
              <button
                onClick={() => handleStartCreate(workspace.handle, "", "folder")}
                className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) hover:text-amber-400 transition-colors cursor-pointer"
                title="New Folder on Disk"
              >
                <FolderPlus size={14} />
              </button>
            )}
            <button
              onClick={() => addFile({ fileType: "dashboard" })}
              className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) hover:text-indigo-400 transition-colors cursor-pointer"
              title="New Dashboard (*.dashboard.json)"
            >
              <LayoutDashboard size={14} />
            </button>
            <button
              onClick={() => handleStartCreate(workspace.isConnected ? workspace.handle : null, "", "file")}
              className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) hover:text-(--color-accent) transition-colors cursor-pointer"
              title={workspace.isConnected ? "New File" : `New File (${isMac ? "⌘⌥N" : "Ctrl+Alt+N"})`}
            >
              <FilePlus size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Connected Workspace Status Banner */}
      {showHeaderFooter && workspace.isConnected && (
        <div className="flex items-center justify-between px-3 py-1.5 bg-(--color-bg-primary) border-b border-(--color-border) text-xs">
          <div
            onClick={handleOpenWorkspace}
            className="flex items-center gap-1.5 min-w-0 flex-1 mr-2 cursor-pointer hover:opacity-80 transition-opacity"
            title={`Workspace: ${workspace.name}${workspace.git?.isGit ? ` (${workspace.git.branch})` : ""}`}
          >
            {workspace.git?.isGit ? (
              <div className="flex items-center gap-1 truncate text-blue-400 font-mono text-[10px]">
                <GitBranch size={12} className="shrink-0" />
                <span className="truncate font-semibold">{workspace.git.branch || "git"}</span>
                <span className="text-(--color-text-muted) truncate">· {workspace.name}</span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 truncate">
                <HardDrive size={12} className="text-(--color-accent) shrink-0" />
                <span className="font-semibold text-(--color-text-primary) truncate text-[11px]">
                  {workspace.name}
                </span>
              </div>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={handleRefresh}
              disabled={workspace.isSyncing}
              className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) hover:text-(--color-accent) transition-colors cursor-pointer"
              title="Sync & reload from disk"
            >
              <RefreshCw size={12} className={workspace.isSyncing ? "animate-spin text-(--color-accent)" : ""} />
            </button>
            <button
              onClick={handleDisconnect}
              className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) hover:text-(--color-error) transition-colors cursor-pointer"
              title="Disconnect folder (return to browser scratchpad)"
            >
              <X size={12} />
            </button>
          </div>
        </div>
      )}

      {/* Reconnect Banner */}
      {workspace.needsPermission && (
        <div className="px-3 py-2 bg-amber-500/10 border-b border-amber-500/30 flex flex-col gap-1.5 text-xs">
          <div className="flex items-center gap-1.5 text-amber-400 font-medium">
            <GitBranch size={14} className="shrink-0" />
            <span className="truncate">Folder "{workspace.name}"</span>
          </div>
          <p className="text-[10px] text-(--color-text-muted) leading-tight">
            Browser permission required to sync with your local folder.
          </p>
          <div className="flex gap-1.5 mt-0.5">
            <button
              onClick={handleReconnect}
              className="flex-1 py-1 px-2 text-[10px] font-semibold bg-amber-500 hover:bg-amber-400 text-black rounded transition-colors cursor-pointer"
            >
              Grant Permission
            </button>
            <button
              onClick={handleDisconnect}
              className="py-1 px-2 text-[10px] text-(--color-text-muted) hover:text-(--color-text-primary) rounded hover:bg-(--color-bg-tertiary) transition-colors cursor-pointer"
              title="Forget folder"
            >
              Forget
            </button>
          </div>
        </div>
      )}

      {/* Search & Category Filter Pills */}
      <div className="px-2 py-2 border-b border-(--color-border) space-y-1.5">
        <div className="relative">
          <Search
            size={12}
            className="absolute left-2 top-1/2 -translate-y-1/2 text-(--color-text-muted)"
          />
          <input
            ref={searchInputRef}
            type="text"
            placeholder={workspace.isConnected ? "Search workspace files..." : "Search files..."}
            value={searchQuery}
            onChange={(e) => handleSearchChange(e.target.value)}
            className="w-full pl-7 pr-7 py-1 text-xs bg-(--color-bg-primary) border border-(--color-border) rounded text-(--color-text-primary) placeholder-text-(--color-text-muted) outline-none focus:border-(--color-accent)"
          />
          {searchQuery && (
            <button
              onClick={() => handleSearchChange("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-(--color-text-muted) hover:text-(--color-text-primary)"
            >
              <X size={12} />
            </button>
          )}
        </div>
        <div className="flex items-center gap-1 pt-0.5 flex-nowrap overflow-x-auto no-scrollbar">
          {[
            { id: "all", label: "All" },
            { id: "sql", label: "SQL" },
            { id: "docs", label: "Docs" },
            { id: "data", label: "Data" },
          ].map((cat) => {
            const count = categoryCounts[cat.id];
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setFileCategoryFilter(cat.id)}
                title={`${cat.label} (${count})`}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold transition-colors cursor-pointer shrink-0 ${
                  fileCategoryFilter === cat.id
                    ? "bg-(--color-accent)/15 text-(--color-accent) border border-(--color-accent)/30"
                    : "text-(--color-text-muted) hover:text-(--color-text-primary) hover:bg-(--color-bg-tertiary)/50 border border-transparent"
                }`}
              >
                <span>{cat.label}</span>
                {count > 0 && <span className="text-[9px] opacity-70">{count}</span>}
              </button>
            );
          })}
        </div>
      </div>

      {/* File & Folder Tree / List */}
      <div className="flex-1 overflow-y-auto">
        {/* Quick Workspace Connect Banner when working in browser scratchpad */}
        {!workspace.isConnected && !searchQuery && (
          <div className="p-2 border-b border-(--color-border)/35 bg-(--color-bg-secondary)/40">
            <button
              onClick={handleOpenWorkspace}
              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) border border-(--color-border) hover:border-(--color-accent)/40 text-left transition-all text-xs group cursor-pointer shadow-2xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <div className="p-1 rounded bg-(--color-accent)/10 text-(--color-accent) group-hover:scale-105 transition-transform shrink-0">
                  <FolderOpen size={13} />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-(--color-text-primary) truncate">
                    Open Local Folder / Repo
                  </div>
                  <div className="text-[9px] text-(--color-text-muted) truncate">
                    Sync & auto-save to disk
                  </div>
                </div>
              </div>
              <ChevronRight size={12} className="text-(--color-text-muted) group-hover:text-(--color-accent) transition-colors shrink-0" />
            </button>
          </div>
        )}

        {/* If user is creating file/folder in root */}
        {creatingItem && creatingItem.parentHandle === workspace.handle && (
          <div className="flex items-center gap-1 px-3 py-1 bg-(--color-bg-primary) border-b border-(--color-border)">
            {getCreatingItemIcon(createItemName, creatingItem.type)}
            <input
              ref={createInputRef}
              value={createItemName}
              onChange={(e) => setCreateItemName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleFinishCreate();
                if (e.key === "Escape") setCreatingItem(null);
              }}
              onBlur={handleFinishCreate}
              placeholder={
                creatingItem.type === "folder"
                  ? "Folder name"
                  : "File name"
              }
              className="flex-1 bg-(--color-bg-secondary) border border-(--color-accent) rounded px-1.5 py-0.5 text-xs text-(--color-text-primary) outline-none"
            />
          </div>
        )}

        {searchQuery ? (
          // If searching, show categorized matches across disk and browser files
          <div className="py-1">
            {filteredFiles.length === 0 && filteredDataFiles.length === 0 ? (
              <div className="px-5 py-6 text-center text-xs text-(--color-text-muted)">
                No files matching "{searchQuery}"
              </div>
            ) : (
              renderCategorizedGroups(filteredFiles, (file) => {
                const isSelected = selectedFileId === file.id;
                const isActive = activeTabId === file.id;
                return (
                  <div
                    key={file.id}
                    onClick={() => handleFileClick(file.id)}
                    onDoubleClick={() => handleFileDoubleClick(file.id)}
                    className={`group flex items-center gap-2 px-3 py-1.5 text-xs cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-(--color-bg-primary) text-(--color-text-primary)"
                        : "text-(--color-text-secondary) hover:bg-(--color-bg-tertiary)"
                    } ${isActive ? "border-l-2 border-l-(--color-accent)" : ""}`}
                  >
                    <FileItemIcon fileName={file.name} isActive={isActive} isOpen={isFileOpen(file.id)} size={13} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="truncate font-medium">{file.name}</span>
                        {workspace.isConnected && (
                          file.isLocalDisk ? (
                            <span className="px-1 py-0.2 rounded text-[8px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
                              DISK
                            </span>
                          ) : (
                            <span className="px-1 py-0.2 rounded text-[8px] font-mono bg-sky-500/10 text-sky-400 border border-sky-500/20 shrink-0">
                              BROWSER
                            </span>
                          )
                        )}
                      </div>
                      {file.relativePath && file.relativePath !== file.name && (
                        <div className="text-[9px] text-(--color-text-muted) truncate font-mono">
                          {file.relativePath}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 touch-reveal shrink-0">
                      {!file.isLocalDisk && workspace.isConnected && (
                        <button
                          onClick={(e) => handleCopyToWorkspace(file, e)}
                          className="p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-(--color-accent) transition-colors"
                          title="Copy to Workspace Folder"
                        >
                          <ArrowRight size={11} />
                        </button>
                      )}
                      <button
                        onClick={(e) => handleSaveAs(file.id, e)}
                        className="p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-emerald-400 transition-colors"
                        title="Save As to Local Disk"
                      >
                        <Download size={11} />
                      </button>
                      <button
                        onClick={(e) => handleStartRename(file, e)}
                        className="p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-(--color-accent) transition-colors"
                        title="Rename (F2)"
                      >
                        <Edit2 size={11} />
                      </button>
                      <button
                        onClick={(e) => handleDeleteFile(file, e)}
                        className="p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-(--color-error) transition-colors"
                        title="Delete (Del)"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : workspace.isConnected ? (
          // WORKSPACE CONNECTED: Render Workspace Tree AND Browser Storage Sections
          <div className="flex flex-col">
            {/* SECTION 1: Local Workspace Directory Tree */}
            <div
              className={`border-b border-(--color-border)/40 transition-all ${
                dragOverTarget?.type === "workspace"
                  ? "ring-2 ring-emerald-500/70 bg-emerald-500/10 rounded-md m-1"
                  : ""
              }`}
              onDragOver={(e) => handleDragOver(e, { type: "workspace", handle: workspace.handle, name: workspace.name })}
              onDragLeave={(e) => handleDragLeave(e, { type: "workspace", handle: workspace.handle })}
              onDrop={(e) => handleDrop(e, { type: "workspace", handle: workspace.handle, name: workspace.name })}
            >
              <div
                onClick={() => toggleSection("workspace")}
                className="flex items-center justify-between px-2.5 py-1.5 bg-(--color-bg-secondary)/60 hover:bg-(--color-bg-tertiary)/30 cursor-pointer select-none group"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  {expandedSections.workspace ? (
                    <ChevronDown size={13} className="text-(--color-text-muted) shrink-0" />
                  ) : (
                    <ChevronRight size={13} className="text-(--color-text-muted) shrink-0" />
                  )}
                  <HardDrive size={12} className="text-emerald-400 shrink-0" />
                  <span className="text-[10px] font-bold text-(--color-text-secondary) uppercase tracking-wider truncate">
                    {workspace.name || "WORKSPACE"}
                  </span>
                  {workspace.git?.isGit && (
                    <span className="flex items-center gap-0.5 text-[9px] px-1 py-0.2 rounded bg-blue-500/10 text-blue-400 font-mono shrink-0">
                      <GitBranch size={9} />
                      <span className="truncate max-w-16">{workspace.git.branch || "git"}</span>
                    </span>
                  )}
                  <span className="px-1 py-0.2 text-[9px] bg-(--color-bg-tertiary) text-(--color-text-muted) rounded-full font-semibold shrink-0">
                    {workspaceFiles.length}
                  </span>
                  {dragOverTarget?.type === "workspace" && (
                    <span className="text-[9px] px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 font-mono shrink-0">
                      Drop to workspace root
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 touch-reveal shrink-0" onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => handleStartCreate(workspace.handle, "", "file")}
                    className="p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-(--color-accent) transition-colors cursor-pointer"
                    title="New File on Disk"
                  >
                    <FilePlus size={12} />
                  </button>
                  <button
                    onClick={() => handleStartCreate(workspace.handle, "", "folder")}
                    className="p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-amber-400 transition-colors cursor-pointer"
                    title="New Subfolder on Disk"
                  >
                    <FolderPlus size={12} />
                  </button>
                  <button
                    onClick={handleRefresh}
                    disabled={workspace.isSyncing}
                    className="p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-(--color-accent) transition-colors cursor-pointer"
                    title="Sync / Refresh Disk"
                  >
                    <RefreshCw size={11} className={workspace.isSyncing ? "animate-spin text-(--color-accent)" : ""} />
                  </button>
                  <button
                    onClick={handleOpenWorkspace}
                    className="p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-(--color-accent) transition-colors cursor-pointer"
                    title="Switch Workspace Folder..."
                  >
                    <FolderOpen size={12} />
                  </button>
                  <button
                    onClick={disconnectWorkspace}
                    className="p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-(--color-error) transition-colors cursor-pointer"
                    title="Close Workspace (Return to scratchpad)"
                  >
                    <X size={11} />
                  </button>
                </div>
              </div>

              {expandedSections.workspace && (
                <div className="py-1">
                  {workspace.tree?.children?.length ? (
                    workspace.tree.children.map((child) => renderTreeNode(child, 0))
                  ) : (
                    <div className="px-6 py-3 text-[11px] text-(--color-text-muted) italic">
                      Folder contains no SQL files
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* SECTION 2: Browser Storage Files */}
            <div
              className={`transition-all ${
                dragOverTarget?.type === "browser"
                  ? "ring-2 ring-sky-500/70 bg-sky-500/10 rounded-md m-1"
                  : ""
              }`}
              onDragOver={(e) => handleDragOver(e, { type: "browser" })}
              onDragLeave={(e) => handleDragLeave(e, { type: "browser" })}
              onDrop={(e) => handleDrop(e, { type: "browser" })}
            >
              <div
                onClick={() => toggleSection("browser")}
                className="flex items-center justify-between px-2.5 py-1.5 bg-(--color-bg-secondary)/60 hover:bg-(--color-bg-tertiary)/30 cursor-pointer select-none group"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  {expandedSections.browser ? (
                    <ChevronDown size={13} className="text-(--color-text-muted) shrink-0" />
                  ) : (
                    <ChevronRight size={13} className="text-(--color-text-muted) shrink-0" />
                  )}
                  <Globe size={12} className="text-sky-400 shrink-0" />
                  <span className="text-[10px] font-bold text-(--color-text-secondary) uppercase tracking-wider truncate">
                    Browser Storage
                  </span>
                  <span className="px-1 py-0.2 text-[9px] bg-(--color-bg-tertiary) text-(--color-text-muted) rounded-full font-semibold shrink-0">
                    {browserFiles.length}
                  </span>
                  {dragOverTarget?.type === "browser" && (
                    <span className="text-[9px] px-1.5 py-0.2 rounded bg-sky-500/20 text-sky-300 font-mono shrink-0">
                      Drop to browser storage
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 touch-reveal" onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => handleStartCreate("browser", "", "file")}
                    className="p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-(--color-accent) transition-colors cursor-pointer"
                    title="New File in Browser Storage"
                  >
                    <FilePlus size={12} />
                  </button>
                </div>
              </div>

              {expandedSections.browser && (
                <div className="py-1">
                  {creatingItem && creatingItem.parentHandle === "browser" && (
                    <div className="flex items-center gap-1 px-3 py-1 bg-(--color-bg-primary) border-b border-(--color-border)">
                      {getCreatingItemIcon(createItemName, creatingItem.type)}
                      <input
                        ref={createInputRef}
                        value={createItemName}
                        onChange={(e) => setCreateItemName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleFinishCreate();
                          if (e.key === "Escape") setCreatingItem(null);
                        }}
                        onBlur={handleFinishCreate}
                        placeholder="File name"
                        className="flex-1 bg-(--color-bg-secondary) border border-(--color-accent) rounded px-1.5 py-0.5 text-xs text-(--color-text-primary) outline-none"
                      />
                    </div>
                  )}
                  {browserFiles.length === 0 && !creatingItem ? (
                    <div className="px-6 py-3 text-[11px] text-(--color-text-muted) italic flex items-center justify-between">
                      <span>No in-browser files</span>
                      <button
                        onClick={() => handleStartCreate("browser", "", "file")}
                        className="text-[10px] text-(--color-accent) hover:underline cursor-pointer"
                      >
                        + Create
                      </button>
                    </div>
                  ) : (
                    renderCategorizedGroups(browserFiles, renderBrowserFileRow, { allowCreate: true })
                  )}
                </div>
              )}
            </div>
          </div>
        ) : fileCategoryFilter !== "data" ? (
          // WORKSPACE DISCONNECTED: Browser Storage Files List with Folder Open Option
          <div className="flex flex-col">
            <div
              className={`transition-all ${
                dragOverTarget?.type === "browser"
                  ? "ring-2 ring-sky-500/70 bg-sky-500/10 rounded-md m-1"
                  : ""
              }`}
              onDragOver={(e) => handleDragOver(e, { type: "browser" })}
              onDragLeave={(e) => handleDragLeave(e, { type: "browser" })}
              onDrop={(e) => handleDrop(e, { type: "browser" })}
            >
              <div
                onClick={() => toggleSection("browser")}
                className="flex items-center justify-between px-2.5 py-1.5 bg-(--color-bg-secondary)/60 hover:bg-(--color-bg-tertiary)/30 cursor-pointer select-none group border-b border-(--color-border)/40"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  {expandedSections.browser ? (
                    <ChevronDown size={13} className="text-(--color-text-muted) shrink-0" />
                  ) : (
                    <ChevronRight size={13} className="text-(--color-text-muted) shrink-0" />
                  )}
                  <Globe size={12} className="text-sky-400 shrink-0" />
                  <span className="text-[10px] font-bold text-(--color-text-secondary) uppercase tracking-wider truncate">
                    Browser Storage
                  </span>
                  <span className="px-1 py-0.2 text-[9px] bg-(--color-bg-tertiary) text-(--color-text-muted) rounded-full font-semibold shrink-0">
                    {browserFiles.length}
                  </span>
                  {dragOverTarget?.type === "browser" && (
                    <span className="text-[9px] px-1.5 py-0.2 rounded bg-sky-500/20 text-sky-300 font-mono shrink-0">
                      Drop to browser storage
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => handleStartCreate("browser", "", "file")}
                    className="p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-(--color-accent) transition-colors cursor-pointer"
                    title="New File in Browser Storage"
                  >
                    <FilePlus size={12} />
                  </button>
                </div>
              </div>
            </div>

            {expandedSections.browser && (
              <div className="py-1">
                {creatingItem && creatingItem.parentHandle === "browser" && (
                  <div className="flex items-center gap-1 px-3 py-1 bg-(--color-bg-primary) border-b border-(--color-border)">
                    {getCreatingItemIcon(createItemName, creatingItem.type)}
                    <input
                      ref={createInputRef}
                      value={createItemName}
                      onChange={(e) => setCreateItemName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleFinishCreate();
                        if (e.key === "Escape") setCreatingItem(null);
                      }}
                      onBlur={handleFinishCreate}
                      placeholder="File name"
                      className="flex-1 bg-(--color-bg-secondary) border border-(--color-accent) rounded px-1.5 py-0.5 text-xs text-(--color-text-primary) outline-none"
                    />
                  </div>
                )}
                {browserFiles.length === 0 && !creatingItem ? (
                  <div className="px-6 py-6 text-center text-xs text-(--color-text-muted)">
                    <p className="mb-2">No in-browser files</p>
                    <button
                      onClick={() => handleStartCreate("browser", "", "file")}
                      className="px-3 py-1 text-xs text-white bg-(--color-accent) rounded-md cursor-pointer hover:bg-(--color-accent-hover)"
                    >
                      Create File
                    </button>
                  </div>
                ) : (
                  renderCategorizedGroups(browserFiles, renderBrowserFileRow, { allowCreate: true })
                )}
              </div>
            )}
          </div>
        ) : null}

        {/* SECTION 3: Uploaded Data Files (DuckDB In-Browser Datasets) */}
        {(fileCategoryFilter === "all" || fileCategoryFilter === "data") && (
          <div
            className="border-t border-(--color-border)/40"
            onDragOver={(e) => {
              if (e.dataTransfer?.types?.includes("Files")) {
                e.preventDefault();
              }
            }}
            onDrop={(e) => {
              if (e.dataTransfer?.files?.length) {
                e.preventDefault();
                handleUploadDataFiles(e.dataTransfer.files);
              }
            }}
          >
            <input
              ref={dataFileInputRef}
              type="file"
              multiple
              accept=".csv,.tsv,.parquet,.xlsx,.xls,.json,.ndjson,.jsonl,.duckdb,.db"
              onChange={(e) => {
                handleUploadDataFiles(e.target.files);
                e.target.value = "";
              }}
              className="hidden"
            />
            <div
              onClick={() => toggleSection("dataFiles")}
              className="flex items-center justify-between px-2.5 py-1.5 bg-(--color-bg-secondary)/60 hover:bg-(--color-bg-tertiary)/30 cursor-pointer select-none group"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                {expandedSections.dataFiles ? (
                  <ChevronDown size={13} className="text-(--color-text-muted) shrink-0" />
                ) : (
                  <ChevronRight size={13} className="text-(--color-text-muted) shrink-0" />
                )}
                <Database size={12} className="text-yellow-400 shrink-0" />
                <span className="text-[10px] font-bold text-(--color-text-secondary) uppercase tracking-wider truncate">
                  Data Files
                </span>
                <span className="px-1 py-0.2 text-[9px] bg-(--color-bg-tertiary) text-(--color-text-muted) rounded-full font-semibold shrink-0">
                  {filteredDataFiles.length}
                </span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  dataFileInputRef.current?.click();
                }}
                className="p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-yellow-400 transition-colors cursor-pointer"
                title="Upload CSV, Parquet, Excel, JSON, or DuckDB file"
              >
                <Upload size={12} />
              </button>
            </div>

            {expandedSections.dataFiles && (
              <div className="py-1">
                {filteredDataFiles.length === 0 ? (
                  <div className="px-4 py-3 text-center text-[11px] text-(--color-text-muted)">
                    <p className="mb-1.5">
                      {searchQuery ? `No datasets matching "${searchQuery}"` : "Drop CSV, Parquet, Excel, or JSON"}
                    </p>
                    {!searchQuery && (
                      <button
                        type="button"
                        onClick={() => dataFileInputRef.current?.click()}
                        className="px-2.5 py-1 text-[10px] font-semibold bg-(--color-bg-tertiary)/60 hover:bg-(--color-bg-tertiary) text-(--color-text-primary) border border-(--color-border) rounded cursor-pointer transition-colors"
                      >
                        Upload Dataset
                      </button>
                    )}
                  </div>
                ) : (
                  filteredDataFiles.map((df) => (
                      <div
                        key={df.virtualPath}
                        onClick={() => handleOpenDataFile(df, { registerTable: true })}
                        className="group flex items-center justify-between gap-2 px-3 py-1.5 text-xs cursor-pointer hover:bg-(--color-bg-tertiary)/60 transition-colors"
                        title={
                          df.tableName
                            ? `Table: ${df.tableName} · Click to query in DuckDB`
                            : `Click to query ${df.name} in DuckDB`
                        }
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <FileItemIcon fileName={df.name} size={13} />
                          <span className="truncate text-(--color-text-primary)">{df.name}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {df.tableName &&
                            df.tableName.toLowerCase() !==
                              String(df.name || "")
                                .replace(/\.[^/.]+$/, "")
                                .replace(/[^a-zA-Z0-9_]/g, "_")
                                .replace(/^_+/, "")
                                .toLowerCase() && (
                              <span
                                className="text-[9px] px-1 py-0.2 rounded bg-emerald-500/10 text-emerald-400 font-mono truncate max-w-20"
                                title={`DuckDB table: ${df.tableName}`}
                              >
                                → {df.tableName}
                              </span>
                            )}
                          <span className="text-[9px] uppercase px-1 py-0.2 rounded bg-yellow-500/10 text-yellow-400 font-mono">
                            {df.format}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => handleRemoveDataFile(df.virtualPath, e)}
                            className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-(--color-bg-primary) text-(--color-text-muted) hover:text-(--color-error) transition-opacity cursor-pointer"
                            title="Unmount dataset"
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      </div>
                    ))
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer */}
      {showHeaderFooter && (
        <div className="flex items-center justify-between px-3 py-1.5 border-t border-(--color-border) text-[10px] text-(--color-text-muted)">
          <div className="truncate">
            {workspace.isConnected ? (
              <span>
                {workspaceFiles.length} disk · {browserFiles.length} browser
              </span>
            ) : (
              <span>
                {browserFiles.length} {browserFiles.length === 1 ? "file" : "files"}
              </span>
            )}
            {searchQuery && ` (filtered from ${files.length})`}
          </div>
          {workspace.isConnected && (
            <span className="text-[9px] text-emerald-400 font-mono truncate ml-1 flex items-center gap-1">
              ● Live Disk Sync
            </span>
          )}
        </div>
      )}

      {/* Confirm Delete Dialog */}
      {deleteConfirmTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => setDeleteConfirmTarget(null)}
        >
          <div
            className="bg-(--color-bg-secondary) border border-(--color-border) rounded-2xl shadow-2xl w-full max-w-sm mx-4 animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col items-center px-6 py-5 text-center">
              <div className="w-11 h-11 rounded-full bg-(--color-error)/10 flex items-center justify-center mb-3">
                <AlertTriangle size={22} className="text-(--color-error)" />
              </div>
              <h3 className="text-sm font-semibold text-(--color-text-primary) mb-1">
                Delete {deleteConfirmTarget.type === "folder" ? "Folder" : "File"}
              </h3>
              <p className="text-xs text-(--color-text-muted) leading-relaxed">
                Are you sure you want to delete{" "}
                <span className="text-(--color-text-primary) font-semibold">
                  "{deleteConfirmTarget.name}"
                </span>
                ?
                {deleteConfirmTarget.isLocalDisk || deleteConfirmTarget.type === "folder" ? (
                  <span className="block mt-1 text-amber-400 font-medium">
                    ⚠️ This will permanently remove the {deleteConfirmTarget.type} from your local disk.
                  </span>
                ) : null}
              </p>
            </div>
            <div className="flex gap-2 px-6 pb-5">
              <button
                onClick={() => setDeleteConfirmTarget(null)}
                className="flex-1 px-3 py-2 text-xs font-semibold text-(--color-text-secondary) bg-(--color-bg-tertiary)/40 hover:bg-(--color-bg-tertiary)/80 rounded-lg border border-(--color-border) transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDelete}
                className="flex-1 px-3 py-2 text-xs font-semibold text-white bg-(--color-error) hover:bg-(--color-error)/90 rounded-lg transition-colors cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unsupported Browser Info Modal */}
      {/* Unsupported Browser / Insecure Context Warning Modal */}
      {showUnsupportedModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => setShowUnsupportedModal(false)}
        >
          <div
            className="bg-(--color-bg-secondary) border border-(--color-border) rounded-2xl shadow-2xl w-full max-w-lg mx-4 animate-in zoom-in-95 duration-200 p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 mb-3">
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                  typeof window !== "undefined" && !window.isSecureContext
                    ? "bg-amber-500/10 text-amber-400"
                    : "bg-(--color-accent)/10 text-(--color-accent)"
                }`}
              >
                {typeof window !== "undefined" && !window.isSecureContext ? (
                  <AlertTriangle size={20} />
                ) : (
                  <Info size={20} />
                )}
              </div>
              <div>
                <h3 className="text-sm font-semibold text-(--color-text-primary)">
                  Local File System Access
                </h3>
                <p className="text-xs text-(--color-text-muted)">
                  {typeof window !== "undefined" && !window.isSecureContext
                    ? "Security Restriction (Insecure HTTP Origin)"
                    : "Browser Compatibility Information"}
                </p>
              </div>
            </div>

            {typeof window !== "undefined" && !window.isSecureContext ? (
              <div className="space-y-3 mb-5">
                <p className="text-xs text-(--color-text-secondary) leading-relaxed">
                  Your browser restricts direct local disk access (<code className="text-amber-400 font-mono text-[11px]">showDirectoryPicker</code>) on insecure HTTP network addresses (like <code className="text-amber-400 font-mono text-[11px]">{typeof window !== "undefined" ? window.location.origin : ""}</code>) to protect your files.
                </p>
                <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-xs text-amber-200 space-y-2 leading-relaxed">
                  <div className="font-semibold text-amber-300">How to enable local disk sync:</div>
                  <div className="text-[11px] space-y-1.5">
                    <div>
                      <strong>Option 1 (Easiest):</strong> If Livy UI is running on this computer, open it via:
                      <div className="mt-1">
                        <a
                          href={`http://localhost:${typeof window !== "undefined" ? window.location.port || "4173" : "4173"}${typeof window !== "undefined" ? window.location.pathname : ""}`}
                          className="text-amber-300 underline font-mono hover:text-white"
                        >
                          http://localhost:{typeof window !== "undefined" ? window.location.port || "4173" : "4173"}{typeof window !== "undefined" ? window.location.pathname : ""}
                        </a>
                      </div>
                    </div>
                    <div>
                      <strong>Option 2 (Network IP):</strong> In Chrome/Edge, go to{" "}
                      <code className="bg-black/30 px-1 py-0.5 rounded text-amber-100 font-mono text-[10px]">
                        chrome://flags/#unsafely-treat-insecure-origin-as-secure
                      </code>
                      , add <code className="bg-black/30 px-1 py-0.5 rounded text-amber-100 font-mono text-[10px]">{typeof window !== "undefined" ? window.location.origin : ""}</code>, enable it, and relaunch your browser.
                    </div>
                    <div>
                      <strong>Option 3:</strong> Configure HTTPS on your server or preview tunnel.
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3 mb-5">
                <p className="text-xs text-(--color-text-secondary) leading-relaxed">
                  The <strong>File System Access API</strong> enables browser applications to directly read and write files to your local disk (just like Microsoft Clipchamp and VS Code for the Web).
                </p>
                <p className="text-xs text-(--color-text-muted) leading-relaxed">
                  This feature requires a Chromium-based browser such as <strong>Google Chrome, Microsoft Edge, Brave, or Opera</strong>. Safari and Firefox currently restrict native folder picker access for security reasons.
                </p>
              </div>
            )}

            <button
              onClick={() => setShowUnsupportedModal(false)}
              className="w-full py-2 text-xs font-semibold bg-(--color-accent) hover:bg-(--color-accent-hover) text-black rounded-lg transition-colors cursor-pointer"
            >
              Understood
            </button>
          </div>
        </div>
      )}

      {/* Workspace Selector / Creator Modal (fallback if not handled by root) */}
      {!onOpenWorkspaceModal && (
        <WorkspaceModal
          isOpen={showWorkspaceModal}
          onClose={() => setShowWorkspaceModal(false)}
        />
      )}
    </div>
  );
});

FileExplorer.displayName = "FileExplorer";

export default FileExplorer;
