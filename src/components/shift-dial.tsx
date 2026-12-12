"use client";

import { useEffect, useState } from "react";
import { minutesIn } from "@/lib/utils";

/**
 * The shift dial: a 24-hour ring of one workday in a time zone. The grey arc
 * is core hours (or the scheduled shift), the ink arc is time worked, the
 * marigold tick is now.
 */
export function ShiftDial({
  size = 260,
  checkIn,
  checkOut,
  label,
  sublabel,
  animateIn = true,
  timeZone = "Asia/Kolkata",
  window: win = { start: "11:00", end: "16:00" },
}: {
  size?: number;
  timeZone?: string;
  /** The highlighted part of the day, local HH:MM. Crosses midnight when end < start. */
  window?: { start: string; end: string } | null;
  checkIn?: string | null; // ISO
  checkOut?: string | null; // ISO
  label?: React.ReactNode;
  sublabel?: React.ReactNode;
  animateIn?: boolean;
}) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  const stroke = size * 0.075;
  const r = size / 2 - stroke;
  const c = size / 2;
  const circ = 2 * Math.PI * r;

  // Local time in the zone as a fraction of the day.
  const dayF = (d: Date) => minutesIn(timeZone, d) / 1440;
  const hm = (s: string) => {
    const [h, m] = s.split(":").map(Number) as [number, number];
    return (h * 60 + m) / 1440;
  };
  const nowF = now ? dayF(now) : null;
  const inF = checkIn ? dayF(new Date(checkIn)) : null;
  const outF = checkOut ? dayF(new Date(checkOut)) : nowF;
  const workedF = inF !== null && outF !== null ? (outF >= inF ? outF - inF : outF + 1 - inF) : 0;

  const core = win ? { start: hm(win.start), len: (hm(win.end) - hm(win.start) + 1) % 1 || 1 } : null;

  const arc = (start: number, len: number) => ({
    strokeDasharray: `${len * circ} ${circ}`,
    strokeDashoffset: -start * circ,
  });

  const tick = (f: number, inner: number, outer: number) => {
    const a = f * 2 * Math.PI - Math.PI / 2;
    return { x1: c + inner * Math.cos(a), y1: c + inner * Math.sin(a), x2: c + outer * Math.cos(a), y2: c + outer * Math.sin(a) };
  };

  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={c} cy={c} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={stroke} />
        {core ? (
          <circle
            cx={c}
            cy={c}
            r={r}
            fill="none"
            stroke="var(--line-strong)"
            strokeWidth={stroke}
            strokeLinecap="butt"
            style={arc(core.start, core.len)}
            opacity={0.7}
          />
        ) : null}
        {inF !== null ? (
          <circle
            cx={c}
            cy={c}
            r={r}
            fill="none"
            stroke="var(--ink)"
            strokeWidth={stroke}
            strokeLinecap="round"
            className={animateIn ? "dial-sweep" : undefined}
            style={{ ...arc(inF, workedF), ["--dial-from" as string]: `0 ${circ}` }}
          />
        ) : null}
      </svg>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="absolute inset-0" aria-hidden>
        {[0, 6, 12, 18].map((h) => {
          const t = tick(h / 24, r - stroke * 1.3, r - stroke * 0.9);
          return <line key={h} {...t} stroke="var(--ink-3)" strokeWidth={1.5} strokeLinecap="round" />;
        })}
        {nowF !== null ? (
          <g className={animateIn ? "dial-now" : undefined} style={{ transformOrigin: `${c}px ${c}px` }}>
            <line {...tick(nowF, r - stroke * 0.95, r + stroke * 0.95)} stroke="var(--marigold)" strokeWidth={stroke * 0.42} strokeLinecap="round" />
          </g>
        ) : null}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          {label ? (
            <div className="font-display tabular text-[1.9rem] leading-none font-semibold" style={{ fontSize: size * 0.13 }}>
              {label}
            </div>
          ) : null}
          {sublabel ? <div className="text-ink-2 mt-1.5 text-sm">{sublabel}</div> : null}
        </div>
      </div>
    </div>
  );
}

/** A live clock string for a time zone (the viewer's own when omitted). */
export function useClock(timeZone?: string, locale = "en") {
  const [t, setT] = useState<string>("");
  useEffect(() => {
    const fmt = new Intl.DateTimeFormat(locale, { timeZone, hour: "numeric", minute: "2-digit" });
    const tick = () => setT(fmt.format(new Date()));
    tick();
    const id = setInterval(tick, 15_000);
    return () => clearInterval(id);
  }, [timeZone, locale]);
  return t;
}
