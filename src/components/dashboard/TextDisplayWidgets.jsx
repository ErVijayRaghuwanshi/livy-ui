import { useEffect, useMemo, useRef, useState } from "react";

function useContainerHeight() {
  const ref = useRef(null);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const h = entries[0]?.contentRect?.height || 0;
      if (h > 0) setHeight(h);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, height];
}

const COLOR_PRESETS = {
  emerald: "#34d399",
  amber: "#f59e0b",
  cyan: "#22d3ee",
  red: "#f87171",
  blue: "#60a5fa",
  violet: "#a78bfa",
  white: "#f8fafc",
};

function resolveColor(input, fallback = "#34d399") {
  if (!input) return fallback;
  const trimmed = String(input).trim();
  return COLOR_PRESETS[trimmed.toLowerCase()] || trimmed;
}

function interpolateParams(text, parameters = {}) {
  return String(text || "").replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => {
    const val = parameters?.[key];
    return val === null || val === undefined ? "" : String(val);
  });
}

// Segment map: [a(top), b(top-right), c(bot-right), d(bot), e(bot-left), f(top-left), g(mid)]
const SEVEN_SEG_MAP = {
  "0": [1, 1, 1, 1, 1, 1, 0],
  "1": [0, 1, 1, 0, 0, 0, 0],
  "2": [1, 1, 0, 1, 1, 0, 1],
  "3": [1, 1, 1, 1, 0, 0, 1],
  "4": [0, 1, 1, 0, 0, 1, 1],
  "5": [1, 0, 1, 1, 0, 1, 1],
  "6": [1, 0, 1, 1, 1, 1, 1],
  "7": [1, 1, 1, 0, 0, 0, 0],
  "8": [1, 1, 1, 1, 1, 1, 1],
  "9": [1, 1, 1, 1, 0, 1, 1],
  A: [1, 1, 1, 0, 1, 1, 1],
  B: [0, 0, 1, 1, 1, 1, 1],
  C: [1, 0, 0, 1, 1, 1, 0],
  D: [0, 1, 1, 1, 1, 0, 1],
  E: [1, 0, 0, 1, 1, 1, 1],
  F: [1, 0, 0, 0, 1, 1, 1],
  "-": [0, 0, 0, 0, 0, 0, 1],
  " ": [0, 0, 0, 0, 0, 0, 0],
};

function SevenSegChar({ char, size = 40, color = "#f59e0b", showGhost = true }) {
  const height = Math.round(size * 1.45);
  const ghost = "rgba(255,255,255,0.065)";

  if (char === ":") {
    return (
      <svg width={Math.round(size * 0.36)} height={height} viewBox="0 0 18 72" aria-hidden="true">
        <circle cx="9" cy="24" r="3.6" fill={color} style={{ filter: `drop-shadow(0 0 6px ${color})` }} />
        <circle cx="9" cy="48" r="3.6" fill={color} style={{ filter: `drop-shadow(0 0 6px ${color})` }} />
      </svg>
    );
  }
  if (char === ".") {
    return (
      <svg width={Math.round(size * 0.28)} height={height} viewBox="0 0 14 72" aria-hidden="true">
        <circle cx="7" cy="64" r="3.6" fill={color} style={{ filter: `drop-shadow(0 0 6px ${color})` }} />
      </svg>
    );
  }

  const segs = SEVEN_SEG_MAP[String(char).toUpperCase()];
  if (!segs) {
    return (
      <span
        style={{
          fontSize: `${Math.round(size * 0.9)}px`,
          lineHeight: `${height}px`,
          color,
          textShadow: `0 0 10px ${color}88`,
        }}
        className="font-mono font-bold px-0.5 inline-flex items-center justify-center"
      >
        {char}
      </span>
    );
  }

  const paths = [
    "M8 6 L34 6 L30 12 L12 12 Z", // a
    "M35 8 L40 13 L38 33 L32 30 L33 13 Z", // b
    "M32 42 L38 39 L36 59 L31 64 L29 44 Z", // c
    "M6 66 L30 66 L26 60 L10 60 Z", // d
    "M5 42 L11 45 L10 59 L4 64 L2 44 Z", // e
    "M7 8 L13 13 L12 30 L6 33 L4 13 Z", // f
    "M8 36 L13 32 L31 32 L35 36 L30 40 L12 40 Z", // g
  ];

  return (
    <svg width={Math.round(size * 0.72)} height={height} viewBox="0 0 44 72" aria-hidden="true">
      {paths.map((d, idx) => {
        const active = segs[idx] === 1;
        if (!active && !showGhost) return null;
        return (
          <path
            key={idx}
            d={d}
            fill={active ? color : ghost}
            style={active ? { filter: `drop-shadow(0 0 5px ${color}99)` } : undefined}
          />
        );
      })}
    </svg>
  );
}

/**
 * Declarative animated text banner / ticker widget.
 * Supports static text (`mapping.text`) or live SQL rows (`mapping.textField`).
 */
export function TextMarqueeWidget({ data, mapping = {}, parameters = {} }) {
  const animation = mapping.animation || "scroll_left"; // scroll_left | scroll_right | bounce | typewriter | fade_cycle | pulse
  const fontStyle = mapping.fontStyle || "mono"; // sans | mono | seven_segment | dot_matrix | neon
  const autoFit = mapping.autoFit !== false;
  const [containerRef, containerHeight] = useContainerHeight();
  const manualFontSize = Math.min(180, Math.max(12, Number(mapping.fontSize) || 24));
  const fontSize =
    autoFit && containerHeight > 0
      ? Math.min(180, Math.max(14, Math.round(containerHeight * 0.48)))
      : manualFontSize;
  const speedSec = Math.min(60, Math.max(1, Number(mapping.speedSec) || 18));
  const pauseOnHover = mapping.pauseOnHover !== false;
  const neonGlow = Boolean(mapping.neonGlow) || fontStyle === "neon";
  const separator = mapping.separator ?? " • ";
  const fg = resolveColor(mapping.color, "#34d399");
  const bg = mapping.bgColor ? resolveColor(mapping.bgColor, "#090d16") : "transparent";

  const items = useMemo(() => {
    const rows = Array.isArray(data?.rows) ? data.rows : [];
    const textField = mapping.textField || data?.fields?.[0]?.name || "text";
    const badgeField = mapping.badgeField || "";
    const colorField = mapping.colorField || "";
    if (rows.length > 0) {
      const hasMappedCol =
        !mapping.textField ||
        data?.fields?.some((f) => f.name === mapping.textField) ||
        rows.some((r) => r[mapping.textField] !== undefined);
      if (hasMappedCol) {
        const mapped = rows
          .map((r) => ({
            text: String(r[textField] ?? "").trim(),
            badge: badgeField && r[badgeField] != null ? String(r[badgeField]).trim() : "",
            color: colorField && r[colorField] ? resolveColor(r[colorField], fg) : fg,
          }))
          .filter((item) => item.text);
        if (mapped.length > 0) return mapped;
      }
    }
    const staticText = interpolateParams(
      mapping.text || "LIVY UI • LIVE ANALYTICS TICKER",
      parameters
    );
    return staticText ? [{ text: staticText, badge: "", color: fg }] : [];
  }, [data, mapping, parameters, fg]);

  const [cycleIdx, setCycleIdx] = useState(0);
  const [typedLen, setTypedLen] = useState(0);

  const activeItem = items[cycleIdx % Math.max(1, items.length)] || { text: "", badge: "", color: fg };

  useEffect(() => {
    if (animation !== "fade_cycle" || items.length <= 1) return;
    const id = setInterval(() => {
      setCycleIdx((i) => (i + 1) % items.length);
    }, Math.max(1800, speedSec * 220));
    return () => clearInterval(id);
  }, [animation, items.length, speedSec]);

  useEffect(() => {
    if (animation !== "typewriter") return;
    const full = activeItem.text || "";
    setTypedLen(0);
    let idx = 0;
    const tickMs = Math.max(12, Math.min(220, Math.round((speedSec * 1000) / Math.max(10, full.length))));
    const id = setInterval(() => {
      idx += 1;
      if (idx > full.length) {
        if (items.length > 1) {
          setCycleIdx((c) => (c + 1) % items.length);
        }
        idx = 0;
      }
      setTypedLen(idx);
    }, tickMs);
    return () => clearInterval(id);
  }, [animation, activeItem.text, items.length, speedSec]);

  const fontClass =
    fontStyle === "sans"
      ? "font-sans font-semibold tracking-tight"
      : fontStyle === "dot_matrix"
      ? "font-mono font-bold tracking-[0.18em] uppercase"
      : fontStyle === "seven_segment"
      ? "font-mono font-bold tracking-[0.14em] uppercase tabular-nums"
      : "font-mono font-semibold tracking-wide";

  const textStyle = (itemColor) => ({
    fontSize: `${fontSize}px`,
    color: fontStyle === "neon" ? "#ffffff" : itemColor,
    textShadow: neonGlow
      ? `0 0 4px #ffffffcc, 0 0 10px ${itemColor}, 0 0 22px ${itemColor}, 0 0 42px ${itemColor}bb`
      : fontStyle === "seven_segment" || fontStyle === "dot_matrix"
      ? `0 0 8px ${itemColor}99, 0 0 18px ${itemColor}44`
      : undefined,
    animation: fontStyle === "neon" ? "livy-neon-flicker 4.5s infinite" : undefined,
  });

  const bgStyle = {
    backgroundColor: bg,
    backgroundImage:
      fontStyle === "dot_matrix"
        ? "radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)"
        : neonGlow
        ? `radial-gradient(circle at 50% 50%, ${fg}26 0%, transparent 72%)`
        : undefined,
    backgroundSize: fontStyle === "dot_matrix" ? "6px 6px" : undefined,
    boxShadow: neonGlow ? `inset 0 0 22px ${fg}33, 0 0 12px ${fg}22` : undefined,
    border: neonGlow ? `1px solid ${fg}66` : undefined,
  };

  if (items.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-xs text-(--color-text-muted)">
        No text configured
      </div>
    );
  }

  const renderTrackItems = (keyPrefix) =>
    items.map((item, i) => (
      <span key={`${keyPrefix}-${i}`} className="inline-flex items-center gap-2 shrink-0">
        {item.badge && (
          <span
            className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border shrink-0"
            style={{
              color: item.color,
              borderColor: `${item.color}66`,
              backgroundColor: `${item.color}18`,
            }}
          >
            {item.badge}
          </span>
        )}
        <span className={fontClass} style={textStyle(item.color)}>
          {item.text}
        </span>
        <span className="opacity-45 px-3" style={{ fontSize: `${Math.round(fontSize * 0.8)}px`, color: fg }}>
          {separator}
        </span>
      </span>
    ));

  if (animation === "typewriter") {
    return (
      <div
        ref={containerRef}
        className="flex items-center justify-center h-full w-full px-4 overflow-hidden rounded-lg"
        style={bgStyle}
      >
        <div className={`truncate max-w-full ${fontClass}`} style={textStyle(activeItem.color)}>
          {activeItem.text.slice(0, typedLen)}
          <span
            className="inline-block w-[0.5ch] h-[0.95em] ml-0.5 align-middle"
            style={{
              backgroundColor: activeItem.color,
              animation: "livy-caret-blink 0.9s step-end infinite",
            }}
          />
        </div>
      </div>
    );
  }

  if (animation === "fade_cycle" || animation === "pulse") {
    return (
      <div
        ref={containerRef}
        className="flex items-center justify-center h-full w-full px-4 overflow-hidden rounded-lg text-center"
        style={bgStyle}
      >
        <div
          key={cycleIdx}
          className={`inline-flex items-center gap-2.5 max-w-full ${fontClass}`}
          style={{
            ...textStyle(activeItem.color),
            animation:
              animation === "pulse" ? "livy-text-pulse 2.2s ease-in-out infinite" : "livy-flip-tile 0.45s ease-out",
          }}
        >
          {activeItem.badge && (
            <span
              className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border shrink-0"
              style={{
                color: activeItem.color,
                borderColor: `${activeItem.color}66`,
                backgroundColor: `${activeItem.color}18`,
              }}
            >
              {activeItem.badge}
            </span>
          )}
          <span className="truncate">{activeItem.text}</span>
        </div>
      </div>
    );
  }

  const animName =
    animation === "scroll_right"
      ? "livy-marquee-right"
      : animation === "bounce"
      ? "livy-marquee-bounce"
      : "livy-marquee-left";

  return (
    <div
      ref={containerRef}
      className={`flex items-center h-full w-full overflow-hidden rounded-lg px-2 ${
        pauseOnHover ? "livy-marquee-pause" : ""
      }`}
      style={bgStyle}
    >
      <div
        key={`${animation}-${speedSec}`}
        className="livy-marquee-track"
        style={{
          animationName: animName,
          animationDuration: `${speedSec}s`,
          animationTimingFunction: animation === "bounce" ? "ease-in-out" : "linear",
          animationIterationCount: "infinite",
        }}
      >
        {renderTrackItems("a")}
        {animation !== "bounce" && renderTrackItems("b")}
      </div>
    </div>
  );
}

/**
 * Declarative 7-segment LED, split-flap departure board, or neon monospace readout.
 * Supports SQL value (`mapping.valueField`), static text (`mapping.text`), or live clock (`mapping.mode === "clock"`).
 */
export function DigitalDisplayWidget({ data, mapping = {}, parameters = {} }) {
  const displayStyle = mapping.displayStyle || "seven_segment"; // seven_segment | split_flap | neon_mono
  const mode = mapping.mode || "value"; // value | clock
  const autoFit = mapping.autoFit !== false;
  const [containerRef, containerHeight] = useContainerHeight();
  const manualDigitSize = Math.min(140, Math.max(20, Number(mapping.digitSize) || 40));
  const color = resolveColor(mapping.color, "#f59e0b");
  const bg = mapping.bgColor ? resolveColor(mapping.bgColor, "#090d16") : "#090d16";
  const showGhost = mapping.showGhostSegments !== false;
  const timezone = (mapping.timezone || "").trim();

  const [nowStr, setNowStr] = useState("");

  useEffect(() => {
    if (mode !== "clock") return;
    const formatNow = () => {
      try {
        return new Date().toLocaleTimeString("en-GB", {
          hour12: false,
          ...(timezone ? { timeZone: timezone } : {}),
        });
      } catch {
        return new Date().toLocaleTimeString("en-GB", { hour12: false });
      }
    };
    setNowStr(formatNow());
    const id = setInterval(() => setNowStr(formatNow()), 1000);
    return () => clearInterval(id);
  }, [mode, timezone]);

  const { displayText, label } = useMemo(() => {
    if (mode === "clock") {
      return {
        displayText: nowStr || "00:00:00",
        label: mapping.label || (timezone ? timezone : "LOCAL TIME"),
      };
    }
    const row = data?.rows?.[0];
    const valueField = mapping.valueField || data?.fields?.[0]?.name || "val";
    const labelField = mapping.labelField || "";
    if (row && row[valueField] !== undefined && row[valueField] !== null) {
      const raw = row[valueField];
      const text = typeof raw === "number" ? raw.toLocaleString("en-US") : String(raw);
      return {
        displayText: text,
        label: labelField && row[labelField] != null ? String(row[labelField]) : mapping.label || "",
      };
    }
    return {
      displayText: interpolateParams(mapping.text || "0000", parameters),
      label: mapping.label || "",
    };
  }, [mode, nowStr, timezone, data, mapping, parameters]);

  const digitSize =
    autoFit && containerHeight > 0
      ? Math.min(140, Math.max(20, Math.round((containerHeight - (label ? 28 : 10)) * 0.56)))
      : manualDigitSize;

  const chars = String(displayText).split("");

  return (
    <div
      ref={containerRef}
      className="flex flex-col items-center justify-center h-full w-full gap-2 px-3 py-2 rounded-lg border border-(--color-border)/50 overflow-hidden"
      style={{ backgroundColor: bg }}
    >
      {displayStyle === "seven_segment" ? (
        <div className="flex items-center justify-center gap-0.5 flex-wrap max-w-full">
          {chars.map((ch, idx) => (
            <SevenSegChar
              key={`${idx}-${ch}`}
              char={ch}
              size={digitSize}
              color={color}
              showGhost={showGhost}
            />
          ))}
        </div>
      ) : displayStyle === "split_flap" ? (
        <div className="flex items-center justify-center gap-1 flex-wrap max-w-full">
          {chars.map((ch, idx) => (
            <div
              key={`${idx}-${ch}`}
              className="relative flex items-center justify-center rounded-md border border-white/10 bg-[#14161a] shadow-inner font-mono font-bold select-none"
              style={{
                width: `${Math.round(digitSize * 0.78)}px`,
                height: `${Math.round(digitSize * 1.15)}px`,
                fontSize: `${Math.round(digitSize * 0.76)}px`,
                color,
                animation: "livy-flip-tile 0.32s ease-out",
              }}
            >
              <span>{ch === " " ? "\u00A0" : ch}</span>
              <span className="absolute left-0 right-0 top-1/2 h-px bg-black/70 pointer-events-none" />
            </div>
          ))}
        </div>
      ) : (
        <div
          className="font-mono font-bold tracking-widest text-center truncate max-w-full"
          style={{
            fontSize: `${digitSize}px`,
            color,
            textShadow: `0 0 10px ${color}aa, 0 0 24px ${color}55`,
          }}
        >
          {displayText}
        </div>
      )}

      {label && (
        <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-(--color-text-muted) truncate max-w-full">
          {label}
        </div>
      )}
    </div>
  );
}
