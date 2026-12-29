import { useCallback, useEffect, useState } from "react";
import EChartBox from "./EChartBox";

function getClockParts(date, timezone) {
  const tz = String(timezone || "").trim();
  if (tz) {
    try {
      const fmt = new Intl.DateTimeFormat("en-US", {
        timeZone: tz,
        hour12: false,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
      const parts = fmt.formatToParts(date);
      const getNum = (t) => Number(parts.find((p) => p.type === t)?.value || 0);
      const h24 = getNum("hour") % 24;
      const m = getNum("minute");
      const s = getNum("second");
      return { h24, m, s, label: tz };
    } catch {
      // Fallback to local time if timezone string is invalid
    }
  }
  return {
    h24: date.getHours(),
    m: date.getMinutes(),
    s: date.getSeconds(),
    label: Intl.DateTimeFormat().resolvedOptions().timeZone || "Local",
  };
}

/**
 * Live ticking analog clock widget modeled on the ECharts gauge-clock example.
 */
export default function ClockGaugeWidget({ mapping = {}, isMaximizedView = false }) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const { h24, m, s, label } = getClockParts(now, mapping?.timezone);
  const second = s;
  const minute = m + second / 60;
  const hour = (h24 % 12) + minute / 60;
  const pad2 = (n) => String(n).padStart(2, "0");
  const digitalStr = `${pad2(h24)}:${pad2(m)}:${pad2(s)}`;

  const getOption = useCallback(
    (tokens) => {
      const radius = isMaximizedView ? "88%" : "92%";
      const bezelWidth = isMaximizedView ? 14 : 7;
      const fontSize = isMaximizedView ? 26 : 12;
      const handShadow = {
        shadowColor: "rgba(0, 0, 0, 0.35)",
        shadowBlur: isMaximizedView ? 6 : 3,
        shadowOffsetX: 1,
        shadowOffsetY: 2,
      };
      return {
        animationDurationUpdate: 300,
        animationEasingUpdate: "bounceOut",
        series: [
          {
            name: "hour",
            type: "gauge",
            center: ["50%", "50%"],
            radius,
            startAngle: 90,
            endAngle: -270,
            min: 0,
            max: 12,
            splitNumber: 12,
            clockwise: true,
            axisLine: {
              lineStyle: {
                width: bezelWidth,
                color: [[1, tokens.textMuted]],
                shadowColor: "rgba(0, 0, 0, 0.45)",
                shadowBlur: isMaximizedView ? 12 : 6,
                shadowOffsetY: 2,
              },
            },
            splitLine: {
              distance: isMaximizedView ? 8 : 4,
              length: isMaximizedView ? 14 : 7,
              lineStyle: { width: isMaximizedView ? 3 : 2, color: tokens.textPrimary },
            },
            axisTick: {
              distance: isMaximizedView ? 8 : 4,
              splitNumber: 5,
              length: isMaximizedView ? 7 : 3.5,
              lineStyle: { width: 1, color: tokens.textMuted },
            },
            axisLabel: {
              distance: isMaximizedView ? 26 : 13,
              color: tokens.textPrimary,
              fontSize,
              fontWeight: 600,
              formatter: (v) => (v === 0 ? "" : String(v)),
            },
            pointer: {
              icon: "path://M2.9,0.7L2.9,0.7c1.4,0,2.6,1.2,2.6,2.6v115c0,1.4-1.2,2.6-2.6,2.6l0,0c-1.4,0-2.6-1.2-2.6-2.6V3.3C0.3,1.9,1.4,0.7,2.9,0.7z",
              width: isMaximizedView ? 8 : 4.5,
              length: "50%",
              offsetCenter: [0, "8%"],
              itemStyle: { color: "#d4a024", ...handShadow },
            },
            anchor: {
              show: true,
              showAbove: true,
              size: isMaximizedView ? 18 : 10,
              itemStyle: {
                color: "#d4a024",
                borderWidth: 2,
                borderColor: tokens.bgPrimary,
                ...handShadow,
              },
            },
            title: {
              show: true,
              offsetCenter: [0, "-32%"],
              color: tokens.textMuted,
              fontSize: isMaximizedView ? 15 : 8,
              fontWeight: 700,
              fontFamily: "monospace",
            },
            detail: { show: false },
            data: [{ value: hour, name: "LIVY UI" }],
            animation: Math.floor(hour) !== 0,
          },
          {
            name: "minute",
            type: "gauge",
            center: ["50%", "50%"],
            radius,
            startAngle: 90,
            endAngle: -270,
            min: 0,
            max: 60,
            clockwise: true,
            axisLine: { show: false },
            splitLine: { show: false },
            axisTick: { show: false },
            axisLabel: { show: false },
            pointer: {
              icon: "path://M2.9,0.7L2.9,0.7c1.4,0,2.6,1.2,2.6,2.6v115c0,1.4-1.2,2.6-2.6,2.6l0,0c-1.4,0-2.6-1.2-2.6-2.6V3.3C0.3,1.9,1.4,0.7,2.9,0.7z",
              width: isMaximizedView ? 5.5 : 3.2,
              length: "72%",
              offsetCenter: [0, "8%"],
              itemStyle: { color: "#d4a024", ...handShadow },
            },
            anchor: { show: false },
            title: { show: false },
            detail: { show: false },
            data: [{ value: minute }],
            animation: Math.floor(minute) !== 0,
          },
          {
            name: "second",
            type: "gauge",
            center: ["50%", "50%"],
            radius,
            startAngle: 90,
            endAngle: -270,
            min: 0,
            max: 60,
            clockwise: true,
            axisLine: { show: false },
            splitLine: { show: false },
            axisTick: { show: false },
            axisLabel: { show: false },
            pointer: {
              icon: "path://M2.9,0.7L2.9,0.7c1.4,0,2.6,1.2,2.6,2.6v115c0,1.4-1.2,2.6-2.6,2.6l0,0c-1.4,0-2.6-1.2-2.6-2.6V3.3C0.3,1.9,1.4,0.7,2.9,0.7z",
              width: isMaximizedView ? 3 : 1.8,
              length: "82%",
              offsetCenter: [0, "10%"],
              itemStyle: { color: "#ef4444", ...handShadow },
            },
            anchor: {
              show: true,
              showAbove: true,
              size: isMaximizedView ? 8 : 5,
              itemStyle: { color: "#ef4444" },
            },
            title: { show: false },
            detail: { show: false },
            data: [{ value: second }],
            animation: second !== 0,
          },
        ],
      };
    },
    [hour, minute, second, isMaximizedView]
  );

  return (
    <div className="flex flex-col items-center justify-between h-full min-h-[120px] overflow-hidden">
      <div className="flex-1 w-full min-h-[100px]">
        <EChartBox getOption={getOption} className="w-full h-full min-h-[100px]" />
      </div>
      <div className="flex items-center gap-2 text-[11px] font-mono text-(--color-text-secondary) pb-0.5 shrink-0">
        <span className="font-semibold text-(--color-text-primary) tabular-nums">{digitalStr}</span>
        <span className="text-(--color-text-muted) truncate max-w-[140px]">{label}</span>
      </div>
    </div>
  );
}
