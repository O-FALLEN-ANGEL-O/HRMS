"use client";

import { useT } from "@/lib/i18n/client";
import { useState } from "react";
import { Panel, Stat } from "@/components/ui";

/*
 * Hand-drawn SVG charts. These replaced recharts, which added ~370 KB of
 * JavaScript for four simple single-series charts.
 */

type Point = { label: string; value: number };

/** Each chart can flip to a plain table, so no reading depends on the picture. */
function ChartPanel({ title, data, unit = "", children }: { title: string; data: Point[]; unit?: string; children: React.ReactNode }) {
  const [table, setTable] = useState(false);
  return (
    <Panel
      title={title}
      action={
        <button className="text-sky text-sm hover:underline" onClick={() => setTable((t) => !t)} aria-pressed={table}>
          {table ? "Show chart" : "Show table"}
        </button>
      }
    >
      {table ? (
        <div className="max-h-64 overflow-y-auto">
          <table className="w-full text-sm">
            <tbody className="divide-line divide-y">
              {data.map((d) => (
                <tr key={d.label}>
                  <td className="text-ink-2 py-1.5">{d.label}</td>
                  <td className="tabular py-1.5 text-right">
                    {d.value}
                    {unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="h-64" role="img" aria-label={`${title}: ${data.map((d) => `${d.label} ${d.value}${unit}`).join(", ")}`}>
          {children}
        </div>
      )}
    </Panel>
  );
}

/** A tidy tick step (1, 2, 5 × 10ⁿ) giving about four intervals up to `v`. */
function niceStep(v: number) {
  if (v <= 0) return 1;
  const raw = v / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  const n = raw / p;
  return Math.max(1, (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p);
}

function Readout({ left, top, label, value }: { left: string; top: string; label: string; value: string }) {
  return (
    <div
      className="border-line bg-surface pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-[8px] border px-3 py-2 text-sm whitespace-nowrap shadow-[var(--shadow)]"
      style={{ left, top: `calc(${top} - 8px)` }}
    >
      <p className="text-ink-2">{label}</p>
      <p className="font-display tabular font-semibold">{value}</p>
    </div>
  );
}

const W = 600;
const H = 256;
const PAD = { top: 12, right: 8, bottom: 24, left: 34 };

/** Single-series column or area chart with a y axis, gridlines and a hover readout. */
function ColumnChart({
  data,
  kind,
  max,
  unit,
  color,
  tickEvery = 1,
  format = (v: number) => String(v),
}: {
  data: Point[];
  kind: "area" | "bars";
  max?: number;
  unit: string;
  color: string;
  tickEvery?: number;
  format?: (v: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const stepV = max ? max / 4 : niceStep(Math.max(...data.map((d) => d.value)));
  const top = max ?? stepV * Math.max(1, Math.ceil(Math.max(...data.map((d) => d.value)) / stepV));
  const iw = W - PAD.left - PAD.right;
  const ih = H - PAD.top - PAD.bottom;
  const step = iw / Math.max(1, data.length);
  const x = (i: number) => PAD.left + step * i + step / 2;
  const y = (v: number) => PAD.top + ih - (v / top) * ih;
  const ticks = Array.from({ length: Math.round(top / stepV) + 1 }, (_, i) => i * stepV);
  const line = data.map((d, i) => `${i ? "L" : "M"}${x(i)},${y(d.value)}`).join(" ");
  const area = `${line} L${x(data.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
  const gid = `g-${color.replace(/[^a-z]/g, "")}`;

  return (
    <div className="relative h-full w-full" onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-full w-full overflow-visible" aria-hidden>
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.16} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <line key={t} x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--line)" vectorEffect="non-scaling-stroke" />
        ))}
        {kind === "area" ? (
          <>
            <path d={area} fill={`url(#${gid})`} />
            <path d={line} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            {hover !== null ? (
              <>
                <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={y(0)} stroke="var(--ink-3)" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
                <circle cx={x(hover)} cy={y(data[hover]!.value)} r={5} fill={color} stroke="var(--surface)" strokeWidth={2} />
              </>
            ) : null}
          </>
        ) : (
          data.map((d, i) => {
            const bw = Math.max(2, step - 4);
            const h = y(0) - y(d.value);
            return (
              <path
                key={d.label}
                d={roundedTop(x(i) - bw / 2, y(d.value), bw, h, Math.min(4, h))}
                fill={color}
                opacity={hover === null || hover === i ? 1 : 0.55}
              />
            );
          })
        )}
        {/* Hit targets wider than the marks. */}
        {data.map((d, i) => (
          <rect key={d.label} x={PAD.left + step * i} y={PAD.top} width={step} height={ih} fill="transparent" onMouseEnter={() => setHover(i)} />
        ))}
      </svg>
      {/* Axis labels as HTML so the stretched SVG doesn't distort the text. */}
      {ticks.map((t) => (
        <span
          key={t}
          className="text-ink-3 tabular pointer-events-none absolute -translate-y-1/2 pr-1.5 text-right text-[11px]"
          style={{ top: `${(y(t) / H) * 100}%`, left: 0, width: `${(PAD.left / W) * 100}%` }}
        >
          {format(t)}
        </span>
      ))}
      {data.map((d, i) =>
        i % tickEvery === 0 ? (
          <span
            key={d.label}
            className="text-ink-3 pointer-events-none absolute bottom-0 -translate-x-1/2 text-[11px] whitespace-nowrap"
            style={{ left: `${(x(i) / W) * 100}%` }}
          >
            {d.label}
          </span>
        ) : null,
      )}
      {hover !== null ? (
        <Readout
          left={`${(x(hover) / W) * 100}%`}
          top={`${(y(data[hover]!.value) / H) * 100}%`}
          label={data[hover]!.label}
          value={`${data[hover]!.value}${unit}`}
        />
      ) : null}
    </div>
  );
}

function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  if (h <= 0) return "";
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

/** Horizontal bars with category labels on the left and values on the right. */
function BarList({ data, unit, color }: { data: Point[]; unit: string; color: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <ul className="flex h-full flex-col justify-center gap-2.5">
      {data.map((d) => (
        <li key={d.label} className="group grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm" title={`${d.label}: ${d.value}${unit}`}>
          <span className="text-ink-2 truncate">{d.label}</span>
          <span className="bg-surface-2 h-[18px] overflow-hidden rounded-r-[4px]">
            <span
              className="block h-full rounded-r-[4px] transition-[width,opacity] duration-700 ease-out group-hover:opacity-80"
              style={{ width: `${(d.value / max) * 100}%`, background: color }}
            />
          </span>
          <span className="tabular text-ink-2 w-8 text-right">{d.value}</span>
        </li>
      ))}
    </ul>
  );
}

export function Charts({
  tiles,
  headcount,
  byDept,
  byCountry,
  attendance,
  leaveByType,
  company,
}: {
  tiles: { label: string; value: string; sub: string }[];
  headcount: Point[];
  byDept: Point[];
  byCountry: Point[];
  attendance: Point[];
  leaveByType: Point[];
  company: boolean;
}) {
  const t = useT();
  return (
    <div className="space-y-6">
      <section aria-label={t("Key numbers")} className="panel bg-line grid grid-cols-2 gap-px overflow-hidden sm:grid-cols-3 lg:grid-cols-5">
        {tiles.map((t) => (
          <div key={t.label} className="bg-surface px-4 py-4">
            <Stat label={t.label} value={t.value} sub={t.sub} />
          </div>
        ))}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <ChartPanel title={t("Headcount, last 12 months")} data={headcount}>
          <ColumnChart data={headcount} kind="area" unit={` ${t("people")}`} color="var(--ink)" tickEvery={2} />
        </ChartPanel>

        <ChartPanel title={t("Attendance, last 20 working days")} data={attendance} unit="%">
          <ColumnChart data={attendance} kind="bars" max={100} unit={`% ${t("present")}`} color="var(--sky)" tickEvery={4} format={(v) => `${v}%`} />
        </ChartPanel>

        {company ? (
          <ChartPanel title={t("People by team")} data={byDept}>
            <BarList data={byDept} unit="" color="var(--ink)" />
          </ChartPanel>
        ) : null}
        {company && byCountry.length > 1 ? (
          <ChartPanel title={t("People by country")} data={byCountry}>
            <BarList data={byCountry} unit="" color="var(--sky)" />
          </ChartPanel>
        ) : null}

        <ChartPanel title={t("Leave days taken this year")} data={leaveByType} unit={` ${t("days")}`}>
          <BarList data={leaveByType} unit={` ${t("days")}`} color="var(--teal)" />
        </ChartPanel>
      </div>
    </div>
  );
}
