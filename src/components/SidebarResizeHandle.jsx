/**
 * Shared VS Code-style vertical sash resize handle with 3-dot grip,
 * hover/drag accent line, and double-click-to-reset support.
 */
export default function SidebarResizeHandle({
  isDragging = false,
  onPointerDown,
  onMouseDown,
  onDoubleClick,
  title = "Drag to resize sidebar width, double-click to reset",
  className = "",
}) {
  return (
    <div
      onPointerDown={onPointerDown}
      onMouseDown={onMouseDown}
      onDoubleClick={onDoubleClick}
      className={`dg-sidebar-resize-handle group ${isDragging ? "is-dragging" : ""} ${className}`}
      title={title}
    >
      {/* Hit area */}
      <div className="absolute -inset-x-2 inset-y-0 z-10" />

      {/* Thin accent line - visible only on hover or dragging */}
      <div
        className={`h-full w-[2px] rounded-full transition-opacity duration-150 ${
          isDragging
            ? "bg-(--color-accent) opacity-100"
            : "bg-(--color-accent) opacity-0 group-hover:opacity-100"
        }`}
      />

      {/* Authentic 3-dot sash grip */}
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-[3px] pointer-events-none">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className={`w-[2.5px] h-[2.5px] rounded-full transition-colors duration-150 ${
              isDragging ? "bg-white" : "bg-[#6e6e6e] group-hover:bg-white"
            }`}
          />
        ))}
      </div>
    </div>
  );
}
