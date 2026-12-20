/**
 * Client-side Haptic & Web Audio Feedback Utilities for Query Execution.
 * Zero external audio assets — uses browser Web Audio API and navigator.vibrate.
 */

let sharedAudioCtx = null;

function getAudioContext() {
  if (typeof window === "undefined") return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === "suspended") {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

let startupAudioRef = null;

/**
 * Plays the bundled startup sound (`public/startup.mp3`) if enabled via `workbench.startupSound`.
 * Gracefully defers to first valid user gesture (`click`, `touchstart`, `keydown`) if browser
 * autoplay policy blocks immediate playback.
 * @param {Object} [settings]
 */
export function playStartupChime(settings = {}) {
  if (settings?.["workbench.startupSound"] === false) return;
  if (typeof window === "undefined" || typeof Audio === "undefined") return;
  if (window.__livyStartupSoundStarted) return;
  window.__livyStartupSoundStarted = true;

  const base = (import.meta.env.BASE_URL || "/").replace(/\/?$/, "/");
  if (!startupAudioRef) {
    startupAudioRef = window.__livyStartupAudio || new Audio(`${base}startup.m4a`);
    startupAudioRef.volume = 0.85;
    startupAudioRef.preload = "auto";
  }

  const audio = startupAudioRef;
  audio.addEventListener("ended", () => {
    startupAudioRef = null;
    if (typeof window !== "undefined") window.__livyStartupAudio = null;
  }, { once: true });
  audio.currentTime = 0;

  const cleanup = (handler) => {
    window.removeEventListener("click", handler, true);
    window.removeEventListener("touchstart", handler, true);
    window.removeEventListener("keydown", handler, true);
  };

  audio.play().catch((err) => {
    if (err?.name && err.name !== "NotAllowedError") {
      console.warn("[Livy UI] Startup sound failed to play:", err.message || err);
      return;
    }
    const playOnce = () => {
      cleanup(playOnce);
      audio.currentTime = 0;
      audio.play().catch((e) => {
        if (e?.name && e.name !== "NotAllowedError") {
          console.warn("[Livy UI] Startup sound failed to play:", e.message || e);
        }
      });
    };
    window.addEventListener("click", playOnce, { capture: true, passive: true });
    window.addEventListener("touchstart", playOnce, { capture: true, passive: true });
    window.addEventListener("keydown", playOnce, { capture: true, passive: true });
  });
}

function playTone(ctx, freq, startOffset, duration, type = "sine", peakGain = 0.06) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.01);
}

/**
 * Triggers haptic vibration and/or subtle Web Audio chime on query completion.
 * @param {"ok" | "error" | "cancelled"} status
 * @param {Object} [settings]
 */
export function triggerQueryFeedback(status, settings = {}) {
  if (status !== "ok" && status !== "error") return;

  const enableHaptics = settings["workbench.hapticFeedback"] !== false;
  const enableSound = settings["workbench.soundFeedback"] !== false;

  if (enableHaptics && typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(status === "ok" ? [15] : [35, 45, 35]);
    } catch {
      // Ignore vibration errors on unsupported platforms
    }
  }

  if (enableSound) {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      if (status === "ok") {
        // Subtle ascending two-tone chime (C5 -> E5)
        playTone(ctx, 523.25, 0, 0.09, "sine", 0.055);
        playTone(ctx, 659.25, 0.07, 0.14, "sine", 0.055);
      } else {
        // Distinct low descending two-tone alert (G3 -> D3)
        playTone(ctx, 196.0, 0, 0.11, "triangle", 0.07);
        playTone(ctx, 146.83, 0.09, 0.16, "triangle", 0.07);
      }
    } catch {
      // Ignore audio errors when autoplay/context is blocked
    }
  }
}
