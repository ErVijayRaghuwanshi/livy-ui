import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useSharedWidgetState } from "../../hooks/useWidgetSharedState";
import { Bell, BellOff, Volume2, VolumeX, CheckCircle2, Clock, Sparkles } from "lucide-react";

function parseTargetTimestampMs(raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  const s = String(raw).trim();
  if (!s) return null;
  const normalized = s.includes(" ") && !s.includes("T") ? s.replace(" ", "T") : s;
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? null : ms;
}

function formatCountdown(totalSec) {
  const safe = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n) => String(n).padStart(2, "0");
  if (hrs > 0) return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  return `${pad(mins)}:${pad(secs)}`;
}

function playGentleChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [587.33, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.16);
      gain.gain.setValueAtTime(0.001, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.16 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.48);
    });
  } catch {
    // Ignore audio context errors
  }
}

/**
 * Live ticking countdown widget with browser Notification API & optional Web Audio chime.
 */
export default function CountdownWidget({ widget, data }) {
  const mapping = widget?.mapping || {};
  const rows = data?.rows || [];
  const fields = data?.fields || [];
  const firstRow = rows[0] || {};

  const targetField = mapping.targetField || fields[0]?.name || "target_ts";
  const remainingSecField = mapping.remainingSecondsField || "remaining_sec";
  const activeMsgTpl = mapping.activeMessage || "After {time} you can leave office";
  const completedMsg = mapping.completedMessage || "Target hours achieved — you can leave office now!";
  const notifyTitle = mapping.notifyTitle || widget?.title || "Target Time Reached";
  const notifyBody = mapping.notifyBody || completedMsg;

  const rawTarget = firstRow[targetField];
  const rawRemSec = firstRow[remainingSecField];

  const [notifyEnabled, setNotifyEnabled] = useSharedWidgetState(widget?.id, "cdNotify", () => mapping.enableNotification !== false);
  const [soundEnabled, setSoundEnabled] = useSharedWidgetState(widget?.id, "cdSound", () => Boolean(mapping.enableSound));
  const [permState, setPermState] = useState(() =>
    typeof Notification !== "undefined" ? Notification.permission : "unsupported"
  );
  const [nowMs, setNowMs] = useState(() => Date.now());

  const targetMs = useMemo(() => {
    const parsed = parseTargetTimestampMs(rawTarget);
    if (parsed !== null) return parsed;
    if (rawRemSec !== null && rawRemSec !== undefined && Number.isFinite(Number(rawRemSec))) {
      return Date.now() + Math.max(0, Number(rawRemSec)) * 1000;
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawTarget, rawRemSec, data?.updatedAt]);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const remainingSec = useMemo(() => {
    if (targetMs === null) return null;
    return Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  }, [targetMs, nowMs]);

  const targetClockLabel = useMemo(() => {
    if (targetMs === null) return null;
    const dt = new Date(targetMs);
    const pad = (n) => String(n).padStart(2, "0");
    return `${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  }, [targetMs]);

  const triggerAlert = useCallback(
    (isTest = false) => {
      if (soundEnabled || isTest) {
        playGentleChime();
      }
      if ((notifyEnabled || isTest) && typeof Notification !== "undefined") {
        const title = isTest ? `${notifyTitle} (Test)` : notifyTitle;
        if (Notification.permission === "granted") {
          new Notification(title, { body: notifyBody, icon: "/livy-ui/favicon.ico" });
        } else if (Notification.permission !== "denied") {
          Notification.requestPermission().then((perm) => {
            setPermState(perm);
            if (perm === "granted") {
              new Notification(title, { body: notifyBody, icon: "/livy-ui/favicon.ico" });
            }
          });
        }
      }
    },
    [notifyEnabled, soundEnabled, notifyTitle, notifyBody]
  );

  const wasPositiveRef = useRef(false);
  const notifiedTargetRef = useRef(null);

  useEffect(() => {
    if (remainingSec === null || targetMs === null) return;
    if (remainingSec > 0) {
      wasPositiveRef.current = true;
      return;
    }
    if (remainingSec === 0 && wasPositiveRef.current && notifiedTargetRef.current !== targetMs) {
      notifiedTargetRef.current = targetMs;
      wasPositiveRef.current = false;
      triggerAlert(false);
    }
  }, [remainingSec, targetMs, triggerAlert]);

  const toggleNotify = async () => {
    if (typeof Notification === "undefined") return;
    if (!notifyEnabled && Notification.permission === "default") {
      try {
        const perm = await Notification.requestPermission();
        setPermState(perm);
        if (perm === "granted") setNotifyEnabled(true);
        return;
      } catch {}
    }
    setNotifyEnabled((v) => !v);
  };

  if (remainingSec === null) {
    return (
      <div className="flex items-center justify-center h-full text-xs text-(--color-text-muted)">
        No target timestamp available. Run query to compute countdown.
      </div>
    );
  }

  const isDone = remainingSec === 0;
  const formatted = formatCountdown(remainingSec);
  const displayMsg = isDone ? completedMsg : activeMsgTpl.replace(/\{time\}/g, formatted);

  return (
    <div
      className={`flex items-center justify-between h-full gap-3 px-3 py-1.5 rounded-lg border transition-colors ${
        isDone
          ? "bg-emerald-500/12 border-emerald-500/35"
          : "bg-sky-500/8 border-sky-500/25"
      }`}
    >
      <div className="flex flex-col justify-center min-w-0 flex-1 gap-0.5">
        <div className="flex items-baseline gap-2.5 flex-wrap">
          <span
            className={`text-2xl sm:text-[28px] font-bold tracking-tight tabular-nums leading-none ${
              isDone ? "text-emerald-400" : "text-sky-400"
            }`}
          >
            {isDone ? "00:00" : formatted}
          </span>
          {targetClockLabel && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-(--color-bg-primary)/80 border border-(--color-border) text-[11px] font-mono text-(--color-text-secondary)">
              <Clock size={10} />
              Target {targetClockLabel}
            </span>
          )}
        </div>

        <div
          className={`flex items-center gap-1.5 text-xs font-medium truncate ${
            isDone ? "text-emerald-300" : "text-(--color-text-secondary)"
          }`}
        >
          {isDone && <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />}
          <span className="truncate">{displayMsg}</span>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={toggleNotify}
          title={
            permState === "denied"
              ? "Browser notifications blocked in site settings"
              : notifyEnabled
              ? "Browser notification enabled (click to mute)"
              : "Enable browser notification"
          }
          className={`p-1.5 rounded-lg border cursor-pointer transition-colors ${
            notifyEnabled && permState !== "denied"
              ? "bg-(--color-accent)/15 border-(--color-accent)/40 text-(--color-accent)"
              : "bg-(--color-bg-primary) border-(--color-border) text-(--color-text-muted)"
          }`}
        >
          {notifyEnabled && permState !== "denied" ? <Bell size={13} /> : <BellOff size={13} />}
        </button>

        <button
          type="button"
          onClick={() => setSoundEnabled((v) => !v)}
          title={soundEnabled ? "Chime sound enabled (click to mute)" : "Enable chime sound"}
          className={`p-1.5 rounded-lg border cursor-pointer transition-colors ${
            soundEnabled
              ? "bg-(--color-accent)/15 border-(--color-accent)/40 text-(--color-accent)"
              : "bg-(--color-bg-primary) border-(--color-border) text-(--color-text-muted)"
          }`}
        >
          {soundEnabled ? <Volume2 size={13} /> : <VolumeX size={13} />}
        </button>

        <button
          type="button"
          onClick={() => triggerAlert(true)}
          title="Send test notification & chime"
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-(--color-border) bg-(--color-bg-primary) hover:bg-(--color-bg-tertiary) text-[11px] text-(--color-text-secondary) cursor-pointer"
        >
          <Sparkles size={11} />
          <span className="hidden sm:inline">Test</span>
        </button>
      </div>
    </div>
  );
}
