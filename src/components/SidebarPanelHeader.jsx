import { PanelLeftClose } from "lucide-react";

const isMac = typeof window !== "undefined" && navigator.platform.toUpperCase().indexOf("MAC") >= 0;
const collapseTitle = isMac ? "Collapse Sidebar (⌘B)" : "Collapse Sidebar (Ctrl+B)";

/**
 * Shared header component used across all left sidebars in SQL Studio and Dashboards
 * (Explorer, Search, Schema Explorer, Compute, Settings, Dashboards).
 */
export default function SidebarPanelHeader({
  title,
  count = null,
  icon: Icon = null,
  iconClassName = "text-(--color-accent)",
  actions = null,
  onCollapse,
}) {
  return (
    <div className="flex items-center justify-between px-3 h-9 border-b border-(--color-border) bg-(--color-bg-secondary)/40 shrink-0 select-none">
      <div className="flex items-center gap-1.5 min-w-0">
        {Icon && <Icon size={13} className={`shrink-0 ${iconClassName}`} />}
        <span className="text-[11px] font-bold text-(--color-text-primary) uppercase tracking-wider truncate">
          {title}
        </span>
        {count !== null && count !== undefined && (
          <span className="text-[11px] font-normal text-(--color-text-muted) shrink-0">
            ({count})
          </span>
        )}
      </div>

      <div className="flex items-center gap-0.5 shrink-0">
        {actions}
        {onCollapse && (
          <button
            type="button"
            onClick={onCollapse}
            className="p-1 rounded hover:bg-(--color-bg-tertiary) text-(--color-text-muted) hover:text-(--color-text-primary) transition-colors cursor-pointer"
            title={collapseTitle}
          >
            <PanelLeftClose size={13} />
          </button>
        )}
      </div>
    </div>
  );
}
