import { useState, useMemo, useEffect, useRef } from "react";
import { useSharedWidgetState } from "../../hooks/useWidgetSharedState";
import {
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Copy,
  Check,
  ExternalLink,
  Eye,
  Heart,
  MessageCircle,
  Share2,
  Clock,
  Search,
  X,
  User,
  Film,
  Image as ImageIcon,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Play,
  Pause,
  Repeat,
  Volume2,
  VolumeX,
  SkipForward,
} from "lucide-react";

const REEL_ASPECT_OPTIONS = [
  { id: "auto", label: "Auto", ratio: null },
  { id: "16:9", label: "16:9", ratio: "16 / 9" },
  { id: "9:16", label: "9:16", ratio: "9 / 16" },
  { id: "4:3", label: "4:3", ratio: "4 / 3" },
  { id: "3:4", label: "3:4", ratio: "3 / 4" },
  { id: "1:1", label: "1:1", ratio: "1 / 1" },
];

function normalizeAspectRatio(val) {
  if (!val) return "auto";
  const key = String(val).trim().toLowerCase();
  return REEL_ASPECT_OPTIONS.some((o) => o.id === key) ? key : "auto";
}

function formatCompact(val) {
  if (val === null || val === undefined || val === "") return "—";
  const num = Number(val);
  if (Number.isFinite(num)) return num.toLocaleString();
  return String(val);
}

function parseTags(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map((t) => String(t).trim()).filter(Boolean);
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed.map((t) => String(t).trim()).filter(Boolean);
      } catch {}
    }
    return trimmed.split(",").map((t) => t.trim()).filter(Boolean);
  }
  return [];
}

/**
 * Declarative Entity / Social Profile Card widget.
 */
export function ProfileCardWidget({ data, mapping = {} }) {
  const row = data?.rows?.[0];
  if (!row) {
    return (
      <div className="flex items-center justify-center h-full text-xs text-(--color-text-muted)">
        No profile data
      </div>
    );
  }

  const avatar = mapping.avatarField ? row[mapping.avatarField] : row.avatar_url || row.avatar;
  const cover = mapping.coverField ? row[mapping.coverField] : row.cover_url || row.cover;
  const title = mapping.titleField ? row[mapping.titleField] : row.nickname || row.name || row.title;
  const subtitle = mapping.subtitleField ? row[mapping.subtitleField] : row.username || row.handle;
  const badge = mapping.badgeField ? row[mapping.badgeField] : row.verified_info || row.badge;
  const bio = mapping.bioField ? row[mapping.bioField] : row.bio || row.description;
  const tags = parseTags(mapping.tagsField ? row[mapping.tagsField] : row.tags || row.tag_list);

  const statsFields = Array.isArray(mapping.statsFields) ? mapping.statsFields : [];
  const metaFields = Array.isArray(mapping.metaFields) ? mapping.metaFields : [];

  return (
    <div className="flex flex-col h-full overflow-y-auto rounded-lg bg-(--color-bg-primary)/60 border border-(--color-border)/60">
      {cover ? (
        <div className="relative h-24 shrink-0 overflow-hidden bg-(--color-bg-tertiary)">
          <img src={String(cover)} alt="" className="w-full h-full object-cover opacity-80" />
          <div className="absolute inset-0 bg-gradient-to-t from-(--color-bg-primary) via-transparent to-transparent" />
        </div>
      ) : (
        <div className="h-8 shrink-0 bg-gradient-to-r from-indigo-500/20 via-purple-500/15 to-cyan-500/20" />
      )}

      <div className="px-4 pb-4 flex flex-col gap-3">
        <div className={`flex items-end gap-3 ${cover ? "-mt-8" : "-mt-4"} relative z-10`}>
          {avatar ? (
            <img
              src={String(avatar)}
              alt={String(title || "Avatar")}
              className="w-16 h-16 rounded-full object-cover border-2 border-(--color-bg-primary) shadow-md bg-(--color-bg-secondary) shrink-0"
            />
          ) : (
            <div className="w-16 h-16 rounded-full border-2 border-(--color-bg-primary) bg-(--color-bg-tertiary) flex items-center justify-center shrink-0">
              <User size={24} className="text-(--color-text-muted)" />
            </div>
          )}
          <div className="min-w-0 flex-1 pt-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h3 dir="auto" className="text-base font-semibold text-(--color-text-primary) truncate">
                {title || "Unknown"}
              </h3>
              {badge && String(badge).trim() !== "" && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-medium shrink-0">
                  <BadgeCheck size={11} />
                  {String(badge)}
                </span>
              )}
            </div>
            {subtitle && (
              <p className="text-xs font-mono text-(--color-text-muted) truncate">
                {String(subtitle).startsWith("@") ? String(subtitle) : `@${subtitle}`}
              </p>
            )}
          </div>
        </div>

        {bio && String(bio).trim() !== "" && (
          <p dir="auto" className="text-xs text-(--color-text-secondary) leading-relaxed whitespace-pre-wrap">
            {String(bio)}
          </p>
        )}

        {tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {tags.map((tag, idx) => (
              <span
                key={`${tag}-${idx}`}
                dir="auto"
                className="px-2 py-0.5 rounded-md bg-(--color-bg-secondary) border border-(--color-border) text-[11px] text-(--color-text-secondary)"
              >
                {tag}
              </span>
            ))}
          </div>
        )}

        {statsFields.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
            {statsFields.map((st, idx) => (
              <div
                key={st.field || idx}
                className="rounded-lg border border-(--color-border)/70 bg-(--color-bg-secondary) px-2.5 py-1.5 text-center"
              >
                <div className="text-sm font-semibold text-(--color-text-primary) font-mono">
                  {formatCompact(row[st.field])}
                </div>
                <div className="text-[10px] text-(--color-text-muted) truncate">
                  {st.label || st.field}
                </div>
              </div>
            ))}
          </div>
        )}

        {metaFields.length > 0 && (
          <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 border-t border-(--color-border)/50 text-[11px] text-(--color-text-muted)">
            {metaFields.map((mf, idx) => {
              const val = row[mf.field];
              if (val === null || val === undefined || val === "") return null;
              return (
                <div key={mf.field || idx} className="flex items-center gap-1 min-w-0">
                  <span className="font-medium text-(--color-text-secondary)">{mf.label || mf.field}:</span>
                  <span className="font-mono truncate">{String(val)}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Declarative Visual Media / Badge / Cover Gallery Grid with zoomable lightbox & optional slideshow.
 */
export function MediaGalleryWidget({ data, mapping = {} }) {
  const rows = data?.rows || [];
  const imageField = mapping.imageField || "image_url";
  const titleField = mapping.titleField || "title";
  const subtitleField = mapping.subtitleField || "subtitle";
  const badgeField = mapping.badgeField || "badge";
  const linkField = mapping.linkField || "link";
  const slideshowIntervalMs = Math.max(1500, (Number(mapping.slideshowIntervalSec) || 3.5) * 1000);

  const items = useMemo(
    () =>
      rows
        .map((row) => ({
          img: row[imageField],
          title: row[titleField],
          subtitle: row[subtitleField],
          badge: row[badgeField],
          link: row[linkField],
        }))
        .filter((it) => Boolean(it.img)),
    [rows, imageField, titleField, subtitleField, badgeField, linkField]
  );

  const [lightboxIdx, setLightboxIdx] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isSlideshowPlaying, setIsSlideshowPlaying] = useState(false);
  const dragRef = useRef(null);

  const isOpen = lightboxIdx !== null && items.length > 0;
  const safeIdx = isOpen ? Math.min(lightboxIdx, items.length - 1) : 0;
  const activeItem = isOpen ? items[safeIdx] : null;

  const resetTransform = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const openLightbox = (idx) => {
    resetTransform();
    setLightboxIdx(idx);
    setIsSlideshowPlaying(Boolean(mapping.autoSlideshow));
  };

  const closeLightbox = () => {
    setIsSlideshowPlaying(false);
    setLightboxIdx(null);
    resetTransform();
  };

  const goPrev = () => {
    resetTransform();
    setLightboxIdx((i) => (i === null ? 0 : (i - 1 + items.length) % items.length));
  };

  const goNext = () => {
    resetTransform();
    setLightboxIdx((i) => (i === null ? 0 : (i + 1) % items.length));
  };

  const adjustZoom = (delta) => {
    setZoom((z) => {
      const next = Math.min(4, Math.max(0.5, Number((z + delta).toFixed(2))));
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  useEffect(() => {
    if (!isOpen || !isSlideshowPlaying || items.length <= 1) return;
    const id = setInterval(() => {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      setLightboxIdx((i) => (i === null ? 0 : (i + 1) % items.length));
    }, slideshowIntervalMs);
    return () => clearInterval(id);
  }, [isOpen, isSlideshowPlaying, items.length, slideshowIntervalMs]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        closeLightbox();
      } else if (e.key === "ArrowLeft" && items.length > 1) {
        goPrev();
      } else if (e.key === "ArrowRight" && items.length > 1) {
        goNext();
      } else if (e.key === "+" || e.key === "=") {
        adjustZoom(0.25);
      } else if (e.key === "-") {
        adjustZoom(-0.25);
      } else if (e.key === "0") {
        resetTransform();
      } else if (e.key === " " && items.length > 1) {
        e.preventDefault();
        setIsSlideshowPlaying((p) => !p);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, items.length]);

  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-1.5 text-xs text-(--color-text-muted)">
        <ImageIcon size={20} className="opacity-50" />
        <span>No media items</span>
      </div>
    );
  }

  return (
    <>
      <div className="h-full overflow-y-auto pr-1">
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
          {rows.map((row, idx) => {
            const img = row[imageField];
            const title = row[titleField];
            const subtitle = row[subtitleField];
            const badge = row[badgeField];
            const itemIdx = items.findIndex((it) => it.img === img && it.title === title);
            return (
              <div
                key={idx}
                onClick={() => img && openLightbox(itemIdx >= 0 ? itemIdx : 0)}
                className="group relative flex flex-col rounded-lg border border-(--color-border)/70 bg-(--color-bg-primary)/70 hover:border-(--color-accent)/60 overflow-hidden cursor-pointer transition-colors"
              >
                <div className="aspect-square bg-(--color-bg-tertiary) flex items-center justify-center overflow-hidden">
                  {img ? (
                    <img
                      src={String(img)}
                      alt={String(title || `Item ${idx + 1}`)}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                    />
                  ) : (
                    <ImageIcon size={20} className="text-(--color-text-muted)" />
                  )}
                </div>
                {badge && (
                  <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/70 text-[9px] font-mono text-white">
                    {String(badge)}
                  </span>
                )}
                {(title || subtitle) && (
                  <div className="p-2 space-y-0.5 min-w-0">
                    {title && (
                      <div dir="auto" className="text-[11px] font-medium text-(--color-text-primary) truncate">
                        {String(title)}
                      </div>
                    )}
                    {subtitle && (
                      <div dir="auto" className="text-[10px] text-(--color-text-muted) truncate">
                        {String(subtitle)}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {activeItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-xs p-3 sm:p-5"
          onClick={closeLightbox}
        >
          <div
            className="w-[94vw] max-w-6xl h-[90vh] flex flex-col rounded-xl border border-(--color-border) bg-(--color-bg-secondary) overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header & Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-(--color-border) shrink-0">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-(--color-bg-primary) border border-(--color-border) text-(--color-text-muted) shrink-0">
                    {safeIdx + 1} / {items.length}
                  </span>
                  <div dir="auto" className="text-xs sm:text-sm font-semibold text-(--color-text-primary) truncate">
                    {activeItem.title || "Media Preview"}
                  </div>
                </div>
                {activeItem.subtitle && (
                  <div dir="auto" className="text-[11px] text-(--color-text-muted) truncate mt-0.5">
                    {activeItem.subtitle}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <div className="inline-flex items-center rounded-lg border border-(--color-border) bg-(--color-bg-primary) overflow-hidden">
                  <button
                    type="button"
                    onClick={() => adjustZoom(-0.25)}
                    className="p-1.5 hover:bg-(--color-bg-tertiary) text-(--color-text-secondary) hover:text-(--color-text-primary) cursor-pointer"
                    title="Zoom Out (-)"
                  >
                    <ZoomOut size={13} />
                  </button>
                  <span className="px-1.5 text-[10px] font-mono text-(--color-text-muted) min-w-[40px] text-center">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => adjustZoom(0.25)}
                    className="p-1.5 hover:bg-(--color-bg-tertiary) text-(--color-text-secondary) hover:text-(--color-text-primary) cursor-pointer"
                    title="Zoom In (+)"
                  >
                    <ZoomIn size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={resetTransform}
                    className="p-1.5 hover:bg-(--color-bg-tertiary) text-(--color-text-secondary) hover:text-(--color-text-primary) cursor-pointer border-l border-(--color-border)"
                    title="Reset Zoom (0)"
                  >
                    <RotateCcw size={12} />
                  </button>
                </div>

                {items.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setIsSlideshowPlaying((p) => !p)}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                      isSlideshowPlaying
                        ? "border-(--color-accent)/50 bg-(--color-accent)/15 text-(--color-accent)"
                        : "border-(--color-border) bg-(--color-bg-primary) text-(--color-text-primary) hover:bg-(--color-bg-tertiary)"
                    }`}
                    title="Toggle Slideshow (Space)"
                  >
                    {isSlideshowPlaying ? <Pause size={12} /> : <Play size={12} />}
                    <span className="hidden sm:inline">{isSlideshowPlaying ? "Pause" : "Slideshow"}</span>
                  </button>
                )}

                {activeItem.link && String(activeItem.link).startsWith("http") && (
                  <a
                    href={String(activeItem.link)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-(--color-border) bg-(--color-bg-primary) text-[11px] text-(--color-text-primary) hover:bg-(--color-bg-tertiary)"
                  >
                    <ExternalLink size={11} />
                    <span className="hidden sm:inline">Open</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={closeLightbox}
                  className="p-1.5 rounded-lg hover:bg-(--color-bg-tertiary) text-(--color-text-muted) hover:text-(--color-text-primary) cursor-pointer"
                  title="Close (Esc)"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Zoomable Viewport */}
            <div
              className={`relative flex-1 min-h-0 bg-black/70 flex items-center justify-center overflow-hidden select-none ${
                zoom > 1 ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in"
              }`}
              onWheel={(e) => {
                e.preventDefault();
                adjustZoom(e.deltaY < 0 ? 0.25 : -0.25);
              }}
              onDoubleClick={() => {
                if (zoom > 1) {
                  resetTransform();
                } else {
                  setZoom(2);
                }
              }}
              onPointerDown={(e) => {
                if (zoom <= 1) return;
                dragRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
              }}
              onPointerMove={(e) => {
                if (!dragRef.current) return;
                setPan({ x: e.clientX - dragRef.current.x, y: e.clientY - dragRef.current.y });
              }}
              onPointerUp={() => {
                dragRef.current = null;
              }}
              onPointerLeave={() => {
                dragRef.current = null;
              }}
            >
              <img
                src={String(activeItem.img)}
                alt={String(activeItem.title || "Preview")}
                draggable={false}
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transition: dragRef.current ? "none" : "transform 150ms ease-out",
                }}
                className="max-w-full max-h-full object-contain rounded"
              />

              {items.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      goPrev();
                    }}
                    className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/65 hover:bg-black/90 text-white cursor-pointer border border-white/15"
                    title="Previous (←)"
                  >
                    <ChevronLeft size={20} />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      goNext();
                    }}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/65 hover:bg-black/90 text-white cursor-pointer border border-white/15"
                    title="Next (→)"
                  >
                    <ChevronRight size={20} />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/**
 * Declarative Short Video / Reel Player widget with autoplay, loop, auto-next & engagement stats.
 */
export function ReelPlayerWidget({ widgetId = null, data, mapping = {} }) {
  const rows = data?.rows || [];
  const [activeIdx, setActiveIdx] = useSharedWidgetState(widgetId, "reelActiveIdx", 0);
  const [autoPlay, setAutoPlay] = useSharedWidgetState(widgetId, "reelAutoPlay", () => Boolean(mapping.autoPlay));
  const [loop, setLoop] = useSharedWidgetState(widgetId, "reelLoop", () => Boolean(mapping.loop));
  const [autoPlayNext, setAutoPlayNext] = useSharedWidgetState(widgetId, "reelAutoPlayNext", () => mapping.autoPlayNext !== false);
  const [muted, setMuted] = useSharedWidgetState(widgetId, "reelMuted", () => Boolean(mapping.autoPlay));
  const [aspectRatio, setAspectRatio] = useSharedWidgetState(widgetId, "reelAspectRatio", () => normalizeAspectRatio(mapping.aspectRatio));
  const [objectFit, setObjectFit] = useSharedWidgetState(widgetId, "reelObjectFit", () => (mapping.objectFit === "cover" ? "cover" : "contain"));
  const [naturalAspect, setNaturalAspect] = useState(null);

  useEffect(() => {
    setAspectRatio(normalizeAspectRatio(mapping.aspectRatio));
  }, [mapping.aspectRatio]);

  useEffect(() => {
    setObjectFit(mapping.objectFit === "cover" ? "cover" : "contain");
  }, [mapping.objectFit]);

  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-1.5 text-xs text-(--color-text-muted)">
        <Film size={20} className="opacity-50" />
        <span>No reels available</span>
      </div>
    );
  }

  const safeIdx = Math.min(activeIdx, rows.length - 1);
  const current = rows[safeIdx] || {};

  const videoField = mapping.videoField || "video_url";
  const posterField = mapping.posterField || "poster_url";
  const titleField = mapping.titleField || "title";
  const subtitleField = mapping.subtitleField || "created_at";
  const viewsField = mapping.viewsField || "views";
  const likesField = mapping.likesField || "likes";
  const commentsField = mapping.commentsField || "comments";
  const sharesField = mapping.sharesField || "shares";
  const durationField = mapping.durationField || "duration";
  const linkField = mapping.linkField || "share_link";

  const videoUrl = current[videoField];
  const posterUrl = current[posterField];
  const shareLink = current[linkField];
  const duration = current[durationField];
  const durationLabel =
    duration === null || duration === undefined || duration === ""
      ? ""
      : Number.isFinite(Number(duration))
      ? `${Number(duration).toFixed(1)}s`
      : String(duration);

  const selectedAspectOpt = REEL_ASPECT_OPTIONS.find((o) => o.id === aspectRatio) || REEL_ASPECT_OPTIONS[0];
  const resolvedAspect = selectedAspectOpt.ratio || naturalAspect || "16 / 9";
  const fitClass = objectFit === "cover" ? "object-cover" : "object-contain";

  const handleVideoEnded = () => {
    if (autoPlayNext && rows.length > 1) {
      if (safeIdx < rows.length - 1) {
        setActiveIdx(safeIdx + 1);
      } else if (loop) {
        setActiveIdx(0);
      }
    }
  };

  return (
    <div className="flex flex-col sm:flex-row h-full gap-3 min-h-0">
      {/* Main Video Stage Wrapper */}
      <div className="flex-1 min-h-[220px] min-w-0 flex items-center justify-center rounded-xl bg-black/40 overflow-hidden">
        <div
          className="relative max-w-full max-h-full h-full rounded-xl bg-black border border-(--color-border)/70 overflow-hidden flex items-center justify-center"
          style={{ aspectRatio: resolvedAspect }}
        >
          {videoUrl ? (
            <video
              key={String(videoUrl)}
              src={String(videoUrl)}
              poster={posterUrl ? String(posterUrl) : undefined}
              controls
              playsInline
              autoPlay={autoPlay}
              muted={muted}
              loop={loop && (!autoPlayNext || rows.length <= 1)}
              onLoadedMetadata={(e) => {
                const { videoWidth, videoHeight } = e.currentTarget;
                if (videoWidth > 0 && videoHeight > 0) {
                  setNaturalAspect(`${videoWidth} / ${videoHeight}`);
                }
              }}
              onEnded={handleVideoEnded}
              className={`w-full h-full max-h-full ${fitClass}`}
            />
          ) : posterUrl ? (
            <img
              src={String(posterUrl)}
              alt=""
              onLoad={(e) => {
                const { naturalWidth, naturalHeight } = e.currentTarget;
                if (naturalWidth > 0 && naturalHeight > 0) {
                  setNaturalAspect(`${naturalWidth} / ${naturalHeight}`);
                }
              }}
              className={`w-full h-full ${fitClass}`}
            />
          ) : (
            <span className="text-xs text-(--color-text-muted)">No video URL</span>
          )}

          {rows.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => setActiveIdx((i) => (i - 1 + rows.length) % rows.length)}
                className="absolute left-2 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-black/60 hover:bg-black/80 text-white cursor-pointer"
                title="Previous reel"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                onClick={() => setActiveIdx((i) => (i + 1) % rows.length)}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-black/60 hover:bg-black/80 text-white cursor-pointer"
                title="Next reel"
              >
                <ChevronRight size={16} />
              </button>
            </>
          )}

          <div className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/70 text-[10px] font-mono text-white">
            Reel {safeIdx + 1} / {rows.length}
            {durationLabel ? ` • ${durationLabel}` : ""}
          </div>
        </div>
      </div>

      {/* Metadata + Controls + Filmstrip Sidebar */}
      <div className="w-full sm:w-56 shrink-0 flex flex-col gap-2.5 min-h-0">
        <div className="rounded-lg border border-(--color-border)/70 bg-(--color-bg-primary)/70 p-2.5 space-y-2">
          {current[titleField] && (
            <div dir="auto" className="text-xs font-medium text-(--color-text-primary) truncate">
              {String(current[titleField])}
            </div>
          )}
          {current[subtitleField] && (
            <div className="text-[10px] font-mono text-(--color-text-muted) truncate">
              {String(current[subtitleField])}
            </div>
          )}

          {/* Playback Controls */}
          <div className="grid grid-cols-4 gap-1 pt-0.5">
            <button
              type="button"
              onClick={() =>
                setAutoPlay((prev) => {
                  const next = !prev;
                  if (next) setMuted(true);
                  return next;
                })
              }
              className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-md border text-[9px] font-medium cursor-pointer transition-colors ${
                autoPlay
                  ? "border-(--color-accent)/50 bg-(--color-accent)/15 text-(--color-accent)"
                  : "border-(--color-border) bg-(--color-bg-secondary) text-(--color-text-muted) hover:text-(--color-text-primary)"
              }`}
              title="Autoplay videos (mutes automatically for browser autoplay)"
            >
              <Play size={11} />
              <span>Auto</span>
            </button>
            <button
              type="button"
              onClick={() => setLoop((v) => !v)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-md border text-[9px] font-medium cursor-pointer transition-colors ${
                loop
                  ? "border-(--color-accent)/50 bg-(--color-accent)/15 text-(--color-accent)"
                  : "border-(--color-border) bg-(--color-bg-secondary) text-(--color-text-muted) hover:text-(--color-text-primary)"
              }`}
              title="Loop reel / playlist"
            >
              <Repeat size={11} />
              <span>Loop</span>
            </button>
            <button
              type="button"
              onClick={() => setAutoPlayNext((v) => !v)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-md border text-[9px] font-medium cursor-pointer transition-colors ${
                autoPlayNext
                  ? "border-(--color-accent)/50 bg-(--color-accent)/15 text-(--color-accent)"
                  : "border-(--color-border) bg-(--color-bg-secondary) text-(--color-text-muted) hover:text-(--color-text-primary)"
              }`}
              title="Auto-play next reel when finished"
            >
              <SkipForward size={11} />
              <span>Next</span>
            </button>
            <button
              type="button"
              onClick={() => setMuted((v) => !v)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-md border text-[9px] font-medium cursor-pointer transition-colors ${
                muted
                  ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                  : "border-(--color-border) bg-(--color-bg-secondary) text-(--color-text-muted) hover:text-(--color-text-primary)"
              }`}
              title={muted ? "Unmute audio" : "Mute audio"}
            >
              {muted ? <VolumeX size={11} /> : <Volume2 size={11} />}
              <span>{muted ? "Muted" : "Sound"}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono">
            <div className="flex items-center gap-1 text-(--color-text-secondary)">
              <Eye size={12} className="text-cyan-400 shrink-0" />
              <span>{formatCompact(current[viewsField])}</span>
            </div>
            <div className="flex items-center gap-1 text-(--color-text-secondary)">
              <Heart size={12} className="text-rose-400 shrink-0" />
              <span>{formatCompact(current[likesField])}</span>
            </div>
            <div className="flex items-center gap-1 text-(--color-text-secondary)">
              <MessageCircle size={12} className="text-indigo-400 shrink-0" />
              <span>{formatCompact(current[commentsField])}</span>
            </div>
            <div className="flex items-center gap-1 text-(--color-text-secondary)">
              <Share2 size={12} className="text-emerald-400 shrink-0" />
              <span>{formatCompact(current[sharesField])}</span>
            </div>
          </div>
          {shareLink && String(shareLink).startsWith("http") && (
            <a
              href={String(shareLink)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] text-(--color-accent) hover:underline"
            >
              <ExternalLink size={11} />
              Open Original Reel
            </a>
          )}
        </div>

        {/* Reel Filmstrip */}
        <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
          {rows.map((r, idx) => {
            const isActive = idx === safeIdx;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className={`w-full flex items-center gap-2 p-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                  isActive
                    ? "border-(--color-accent) bg-(--color-accent)/10"
                    : "border-(--color-border)/60 bg-(--color-bg-primary)/50 hover:bg-(--color-bg-tertiary)/50"
                }`}
              >
                {r[posterField] ? (
                  <img
                    src={String(r[posterField])}
                    alt=""
                    className="w-10 h-12 object-cover rounded shrink-0 bg-black"
                  />
                ) : (
                  <div className="w-10 h-12 rounded bg-(--color-bg-tertiary) flex items-center justify-center shrink-0">
                    <Film size={14} className="text-(--color-text-muted)" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-medium text-(--color-text-primary) truncate">
                    {r[titleField] ? String(r[titleField]) : `Reel #${idx + 1}`}
                  </div>
                  <div className="text-[10px] font-mono text-(--color-text-muted) truncate">
                    {formatCompact(r[viewsField])} views • {formatCompact(r[likesField])} likes
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * Declarative Chronological Event Timeline widget.
 */
export function TimelineWidget({ data, mapping = {} }) {
  const rows = data?.rows || [];
  if (rows.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-xs text-(--color-text-muted)">
        No timeline events
      </div>
    );
  }

  const timeField = mapping.timeField || "timestamp";
  const titleField = mapping.titleField || "title";
  const descField = mapping.descriptionField || "description";
  const statusField = mapping.statusField || "status";
  const actorField = mapping.actorField || "actor";

  const statusColor = (s) => {
    const lower = String(s || "").toLowerCase();
    if (lower.includes("err") || lower.includes("fail") || lower.includes("mute") || lower.includes("warn")) {
      return "bg-amber-400";
    }
    if (lower.includes("ok") || lower.includes("creat") || lower.includes("active") || lower.includes("success")) {
      return "bg-emerald-400";
    }
    return "bg-indigo-400";
  };

  return (
    <div className="h-full overflow-y-auto pr-2">
      <div className="relative pl-5 space-y-3 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-px before:bg-(--color-border)">
        {rows.map((row, idx) => {
          const ts = row[timeField];
          const title = row[titleField];
          const desc = row[descField];
          const status = row[statusField];
          const actor = row[actorField];
          return (
            <div key={idx} className="relative">
              <span
                className={`absolute -left-5 top-1.5 w-3 h-3 rounded-full border-2 border-(--color-bg-primary) ${statusColor(status)}`}
              />
              <div className="rounded-lg border border-(--color-border)/60 bg-(--color-bg-primary)/60 px-3 py-2 space-y-1">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span dir="auto" className="text-xs font-semibold text-(--color-text-primary)">
                    {title ? String(title) : `Event ${idx + 1}`}
                  </span>
                  <div className="flex items-center gap-1.5 text-[10px] font-mono text-(--color-text-muted)">
                    {actor && (
                      <span className="px-1.5 py-0.5 rounded bg-(--color-bg-secondary) border border-(--color-border)">
                        {String(actor)}
                      </span>
                    )}
                    {ts && (
                      <span className="inline-flex items-center gap-1">
                        <Clock size={10} />
                        {String(ts)}
                      </span>
                    )}
                  </div>
                </div>
                {desc && (
                  <p dir="auto" className="text-[11px] text-(--color-text-secondary) break-words">
                    {String(desc)}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function JsonNode({ name, value, depth = 0, search = "" }) {
  const isObj = value !== null && typeof value === "object";
  const [expanded, setExpanded] = useState(depth < 2);

  if (!isObj) {
    const strVal = value === null ? "null" : typeof value === "string" ? `"${value}"` : String(value);
    const matches =
      !search ||
      String(name).toLowerCase().includes(search) ||
      strVal.toLowerCase().includes(search);
    if (!matches) return null;
    const valClass =
      value === null
        ? "text-(--color-text-muted)"
        : typeof value === "number"
          ? "text-amber-300"
          : typeof value === "boolean"
            ? "text-purple-300"
            : "text-emerald-300";
    return (
      <div className="flex items-start gap-1.5 py-0.5 pl-4 text-[11px] font-mono leading-relaxed">
        {name !== null && <span className="text-sky-300 shrink-0">{name}:</span>}
        <span dir="auto" className={`${valClass} break-all`}>{strVal}</span>
      </div>
    );
  }

  const entries = Array.isArray(value)
    ? value.map((v, i) => [String(i), v])
    : Object.entries(value);
  const label = Array.isArray(value) ? `[${entries.length}]` : `{${entries.length}}`;

  return (
    <div className="text-[11px] font-mono">
      <button
        type="button"
        onClick={() => setExpanded((e) => !e)}
        className="flex items-center gap-1 py-0.5 hover:bg-(--color-bg-tertiary)/50 rounded px-1 w-full text-left cursor-pointer"
      >
        {expanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
        {name !== null && <span className="text-sky-300">{name}:</span>}
        <span className="text-(--color-text-muted)">{label}</span>
      </button>
      {expanded && (
        <div className="pl-3 border-l border-(--color-border)/50 ml-1.5">
          {entries.map(([k, v]) => (
            <JsonNode key={k} name={k} value={v} depth={depth + 1} search={search} />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Declarative Collapsible JSON / Struct Inspector widget.
 */
export function JsonInspectorWidget({ widgetId = null, data, mapping = {} }) {
  const rows = data?.rows || [];
  const [search, setSearch] = useSharedWidgetState(widgetId, "jsonSearch", "");
  const [copied, setCopied] = useState(false);

  const parsedValue = useMemo(() => {
    if (rows.length === 0) return null;
    const raw = mapping.jsonField ? rows[0]?.[mapping.jsonField] : rows.length === 1 ? rows[0] : rows;
    if (typeof raw === "string") {
      try {
        return JSON.parse(raw);
      } catch {
        return raw;
      }
    }
    return raw;
  }, [rows, mapping.jsonField]);

  if (parsedValue === null || parsedValue === undefined) {
    return (
      <div className="flex items-center justify-center h-full text-xs text-(--color-text-muted)">
        No JSON data
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full gap-2 min-h-0">
      <div className="flex items-center gap-2 shrink-0">
        <div className="relative flex-1">
          <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-(--color-text-muted)" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter keys or values…"
            className="w-full pl-7 pr-2 py-1 rounded-md bg-(--color-bg-primary) border border-(--color-border) text-[11px] text-(--color-text-primary) outline-none focus:border-(--color-accent)"
          />
        </div>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(JSON.stringify(parsedValue, null, 2));
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-(--color-border) bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) text-[11px] text-(--color-text-primary) cursor-pointer shrink-0"
        >
          {copied ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
          {copied ? "Copied" : "Copy JSON"}
        </button>
      </div>
      <div className="flex-1 overflow-auto rounded-lg border border-(--color-border)/60 bg-(--color-bg-primary)/70 p-2">
        <JsonNode name={null} value={parsedValue} depth={0} search={search.trim().toLowerCase()} />
      </div>
    </div>
  );
}
