import { useState, useCallback, useEffect, useRef } from "react";

/**
 * Feature-detect the Chromium Document Picture-in-Picture API.
 */
export function isDocumentPiPSupported() {
  return (
    typeof window !== "undefined" &&
    "documentPictureInPicture" in window &&
    typeof window.documentPictureInPicture?.requestWindow === "function"
  );
}

/**
 * Pick sensible default floating window dimensions based on widget type.
 */
export function getRecommendedPiPSize(widgetType) {
  switch (widgetType) {
    case "kpi":
    case "stat":
    case "countdown":
    case "digital_display":
      return { width: 340, height: 220 };
    case "gauge":
    case "grade_gauge":
    case "ring_gauge":
    case "gauge_clock":
      return { width: 340, height: 320 };
    case "reel_player":
      return { width: 380, height: 520 };
    case "table":
    case "geo_map":
    case "data_inspector":
    case "data_source":
      return { width: 620, height: 420 };
    default:
      return { width: 480, height: 340 };
  }
}

function copyStylesToPiP(targetDoc) {
  // Mirror theme class (e.g. "light" vs default dark) on <html>
  targetDoc.documentElement.className = document.documentElement.className;

  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const rules = sheet.cssRules;
      if (!rules) continue;
      const style = targetDoc.createElement("style");
      let cssText = "";
      for (const rule of Array.from(rules)) {
        cssText += `${rule.cssText}\n`;
      }
      style.textContent = cssText;
      targetDoc.head.appendChild(style);
    } catch {
      // Cross-origin stylesheet fallback
      if (sheet.href) {
        const link = targetDoc.createElement("link");
        link.rel = "stylesheet";
        link.href = sheet.href;
        targetDoc.head.appendChild(link);
      }
    }
  }

  targetDoc.body.style.margin = "0";
  targetDoc.body.style.padding = "0";
  targetDoc.body.style.height = "100vh";
  targetDoc.body.style.width = "100vw";
  targetDoc.body.style.overflow = "hidden";
  targetDoc.body.style.display = "flex";
  targetDoc.body.style.flexDirection = "column";
}

/**
 * React hook managing a Document Picture-in-Picture floating window for a single widget.
 */
export function useDocumentPiP() {
  const [pipWindow, setPipWindow] = useState(null);
  const pipRef = useRef(null);
  const supported = isDocumentPiPSupported();

  const closePiP = useCallback(() => {
    const win = pipRef.current;
    pipRef.current = null;
    setPipWindow(null);
    if (win && !win.closed) {
      try {
        win.close();
      } catch {
        // ignore
      }
    }
  }, []);

  const openPiP = useCallback(
    async ({ width = 460, height = 320, title = "Livy UI Widget" } = {}) => {
      if (!isDocumentPiPSupported()) {
        return { ok: false, reason: "Picture-in-Picture is only supported in Chromium desktop browsers." };
      }
      // Close any existing PiP window for this widget first
      if (pipRef.current && !pipRef.current.closed) {
        try {
          pipRef.current.close();
        } catch {
          // ignore
        }
      }

      try {
        const win = await window.documentPictureInPicture.requestWindow({
          width: Math.max(240, Math.round(width)),
          height: Math.max(160, Math.round(height)),
        });
        win.document.title = title;
        copyStylesToPiP(win.document);

        const onPageHide = () => {
          if (pipRef.current === win) {
            pipRef.current = null;
            setPipWindow(null);
          }
        };
        win.addEventListener("pagehide", onPageHide);

        pipRef.current = win;
        setPipWindow(win);
        return { ok: true, window: win };
      } catch (err) {
        return { ok: false, reason: err?.message || "Could not open Picture-in-Picture window." };
      }
    },
    []
  );

  // Keep Dark/Light theme class mirrored into the open PiP window
  useEffect(() => {
    if (!pipWindow || pipWindow.closed) return;
    const observer = new MutationObserver(() => {
      try {
        if (!pipWindow.closed) {
          pipWindow.document.documentElement.className = document.documentElement.className;
        }
      } catch {
        // ignore
      }
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, [pipWindow]);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      const win = pipRef.current;
      pipRef.current = null;
      if (win && !win.closed) {
        try {
          win.close();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  return { supported, pipWindow, isPiPOpen: Boolean(pipWindow), openPiP, closePiP };
}
