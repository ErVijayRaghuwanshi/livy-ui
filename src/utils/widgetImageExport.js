import { toBlob } from "html-to-image";

const MAX_CANVAS_AREA = 14_000_000; // Safe ceiling under Safari's ~16.7M pixel limit

/**
 * Convert a widget/dashboard title into a safe PNG filename slug.
 */
export function slugifyFilename(title, fallback = "widget") {
  const cleaned = String(title || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
  const base = cleaned || fallback;
  return base.endsWith(".png") ? base : `${base}.png`;
}

/**
 * Compute a safe device pixel ratio so large/tall dashboards never exceed browser canvas limits.
 */
export function computeSafePixelRatio(width, height, preferredRatio = 2) {
  const w = Math.max(1, Number(width) || 1);
  const h = Math.max(1, Number(height) || 1);
  const cappedPref = Math.min(Math.max(Number(preferredRatio) || 1.5, 1), 2);
  const maxByArea = Math.sqrt(MAX_CANVAS_AREA / (w * h));
  return Math.max(1, Math.min(cappedPref, maxByArea));
}

function readCssVar(name, fallback) {
  if (typeof window === "undefined") return fallback;
  const val = window.getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return val || fallback;
}

function resolveBackgroundColor(node, cssVarFallback = "--color-bg-secondary") {
  if (!node || typeof window === "undefined") return "#18191a";
  const computed = window.getComputedStyle(node).backgroundColor;
  if (computed && computed !== "rgba(0, 0, 0, 0)" && computed !== "transparent") {
    return computed;
  }
  return readCssVar(cssVarFallback, "#18191a");
}

function shouldIncludeNode(el, { skipImages = false } = {}) {
  if (!el || el.nodeType !== 1) return true;
  if (el.getAttribute?.("data-no-capture") === "true") return false;
  if (skipImages && (el.tagName === "IMG" || el.tagName === "VIDEO")) {
    const src = el.getAttribute?.("src") || "";
    if (/^https?:\/\//i.test(src) && !src.startsWith(window.location.origin)) {
      return false;
    }
  }
  return true;
}

async function renderNodeToBlob(node, { width, height, backgroundColor, pixelRatio } = {}) {
  if (!node) {
    throw new Error("Element is not available.");
  }
  const baseOpts = {
    pixelRatio,
    backgroundColor,
    cacheBust: false,
    ...(width ? { width } : {}),
    ...(height ? { height } : {}),
  };

  try {
    const blob = await toBlob(node, {
      ...baseOpts,
      filter: (el) => shouldIncludeNode(el, { skipImages: false }),
    });
    if (blob) return { blob, warning: null };
  } catch (firstErr) {
    // Retry once without external cross-origin images/videos/fonts
    const blob = await toBlob(node, {
      ...baseOpts,
      skipFonts: true,
      filter: (el) => shouldIncludeNode(el, { skipImages: true }),
    });
    if (blob) {
      return {
        blob,
        warning: "Copied without external media blocked by CORS.",
      };
    }
    throw firstErr;
  }

  throw new Error("Failed to render image.");
}

/**
 * Capture a single widget card DOM node as a PNG Blob.
 */
export async function captureWidgetBlob(node) {
  if (!node) {
    throw new Error("Widget element is not available.");
  }
  const pixelRatio = Math.min(Math.max(window.devicePixelRatio || 2, 1.5), 2);
  const backgroundColor = resolveBackgroundColor(node, "--color-bg-secondary");
  return renderNodeToBlob(node, { backgroundColor, pixelRatio });
}

function loadImageFromBlob(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err || new Error("Failed to decode captured image."));
    };
    img.src = url;
  });
}

function canvasToPngBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Failed to encode report PNG."));
    }, "image/png");
  });
}

/**
 * Composite the captured dashboard grid onto a padded canvas with a minimal report header.
 */
async function composeDashboardReportBlob(gridBlob, { title, timeRangeLabel, pixelRatio }) {
  const img = await loadImageFromBlob(gridBlob);
  const bg = readCssVar("--color-bg-primary", "#121314");
  const textPrimary = readCssVar("--color-text-primary", "#bcbebf");
  const textMuted = readCssVar("--color-text-muted", "#848484");
  const border = readCssVar("--color-border", "#242526");

  const padX = Math.round(24 * pixelRatio);
  const padBottom = Math.round(24 * pixelRatio);
  const headerH = Math.round(54 * pixelRatio);

  const canvas = document.createElement("canvas");
  canvas.width = img.width + padX * 2;
  canvas.height = img.height + headerH + padBottom;
  const ctx = canvas.getContext("2d");

  // Background
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Title (left)
  const titleText = String(title || "Dashboard");
  ctx.fillStyle = textPrimary;
  ctx.font = `600 ${Math.round(16 * pixelRatio)}px Inter, system-ui, -apple-system, sans-serif`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(titleText, padX, Math.round(headerH / 2), Math.max(200, img.width * 0.6));

  // Metadata (right): Time range + timestamp
  const stamp = new Date().toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const metaParts = [];
  if (timeRangeLabel) metaParts.push(timeRangeLabel);
  metaParts.push(stamp);
  metaParts.push("Livy UI");
  ctx.fillStyle = textMuted;
  ctx.font = `500 ${Math.round(11.5 * pixelRatio)}px Inter, system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "right";
  ctx.fillText(metaParts.join("  •  "), padX + img.width, Math.round(headerH / 2));

  // Subtle divider
  const dividerY = headerH - Math.round(10 * pixelRatio);
  ctx.fillStyle = border;
  ctx.fillRect(padX, dividerY, img.width, Math.max(1, Math.round(pixelRatio)));

  // Grid image
  ctx.drawImage(img, padX, headerH);

  return canvasToPngBlob(canvas);
}

/**
 * Capture the entire dashboard grid (including below-the-fold widgets) with a clean report header.
 */
export async function captureDashboardBlob(gridNode, { title = "Dashboard", timeRangeLabel = "" } = {}) {
  if (!gridNode) {
    throw new Error("Dashboard grid is not available.");
  }
  const width = Math.max(gridNode.scrollWidth, gridNode.clientWidth);
  const height = Math.max(gridNode.scrollHeight, gridNode.clientHeight);
  if (!width || !height) {
    throw new Error("Dashboard grid has no visible content to capture.");
  }

  const headerPadH = 78;
  const headerPadW = 48;
  const pixelRatio = computeSafePixelRatio(
    width + headerPadW,
    height + headerPadH,
    window.devicePixelRatio || 2
  );
  const backgroundColor = readCssVar("--color-bg-primary", "#121314");

  const { blob: gridBlob, warning } = await renderNodeToBlob(gridNode, {
    width,
    height,
    backgroundColor,
    pixelRatio,
  });

  const reportBlob = await composeDashboardReportBlob(gridBlob, {
    title,
    timeRangeLabel,
    pixelRatio,
  });
  return { blob: reportBlob, warning };
}

/**
 * Trigger a browser download for a PNG Blob.
 */
export function triggerBlobDownload(blob, title, fallback = "widget") {
  const filename = slugifyFilename(title, fallback);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

async function writeBlobPromiseToClipboard(blobPromise, getWarning, title, fallback) {
  const canWriteClipboard =
    typeof navigator !== "undefined" &&
    typeof navigator.clipboard?.write === "function" &&
    typeof window !== "undefined" &&
    typeof window.ClipboardItem === "function";

  if (canWriteClipboard) {
    try {
      const item = new window.ClipboardItem({ "image/png": blobPromise });
      await navigator.clipboard.write([item]);
      return { ok: true, mode: "clipboard", warning: getWarning() };
    } catch (clipErr) {
      try {
        const blob = await blobPromise;
        const filename = triggerBlobDownload(blob, title, fallback);
        return {
          ok: true,
          mode: "download-fallback",
          filename,
          warning: getWarning() || "Clipboard blocked — downloaded PNG instead.",
        };
      } catch (captureErr) {
        return {
          ok: false,
          reason: captureErr?.message || clipErr?.message || "Could not export image.",
        };
      }
    }
  }

  try {
    const blob = await blobPromise;
    const filename = triggerBlobDownload(blob, title, fallback);
    return {
      ok: true,
      mode: "download-fallback",
      filename,
      warning: getWarning() || "Clipboard unavailable — downloaded PNG instead.",
    };
  } catch (captureErr) {
    return {
      ok: false,
      reason: captureErr?.message || "Could not export image.",
    };
  }
}

/**
 * Capture and download a widget card as a PNG file.
 */
export async function downloadWidgetAsImage(node, title) {
  const { blob, warning } = await captureWidgetBlob(node);
  const filename = triggerBlobDownload(blob, title, "widget");
  return { ok: true, mode: "download", filename, warning };
}

/**
 * Copy a widget card as a PNG image to the system clipboard (falls back to download).
 */
export async function copyWidgetAsImage(node, title) {
  if (!node) {
    return { ok: false, reason: "Widget element is not available." };
  }
  let captureWarning = null;
  const blobPromise = captureWidgetBlob(node).then(({ blob, warning }) => {
    captureWarning = warning;
    return blob;
  });
  return writeBlobPromiseToClipboard(blobPromise, () => captureWarning, title, "widget");
}

/**
 * Capture and download the entire dashboard as a PNG file.
 */
export async function downloadDashboardAsImage(gridNode, meta = {}) {
  const { blob, warning } = await captureDashboardBlob(gridNode, meta);
  const filename = triggerBlobDownload(blob, meta.title || "dashboard", "dashboard");
  return { ok: true, mode: "download", filename, warning };
}

/**
 * Copy the entire dashboard as a PNG image to the system clipboard (falls back to download).
 */
export async function copyDashboardAsImage(gridNode, meta = {}) {
  if (!gridNode) {
    return { ok: false, reason: "Dashboard grid is not available." };
  }
  let captureWarning = null;
  const blobPromise = captureDashboardBlob(gridNode, meta).then(({ blob, warning }) => {
    captureWarning = warning;
    return blob;
  });
  return writeBlobPromiseToClipboard(
    blobPromise,
    () => captureWarning,
    meta.title || "dashboard",
    "dashboard"
  );
}
