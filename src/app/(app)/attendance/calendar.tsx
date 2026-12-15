"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { ArrowLeftRight, CalendarPlus, ChevronLeft, ChevronRight, ClockAlert } from "lucide-react";
import { requestRegularization } from "@/app/actions/workday";
import Link from "@/components/link";
import { Button, Dialog, DialogContent, Field, Pill } from "@/components/ui";
import { useFmt, useT } from "@/lib/i18n/client";
import { addDays, cn } from "@/lib/utils";
import type { CalDay, DayState } from "@/lib/calendar";
import { DAY_STYLE } from "./day-style";

const hhmm = (iso: string, tz: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));

const LEGEND: DayState[] = ["office", "remote", "half", "leave", "holiday", "missing", "partial", "weekend"];

export function AttendanceCalendar({
  days,
  month,
  today,
  prev,
  next,
  self,
  basePath,
}: {
  days: CalDay[];
  month: string;
  today: string;
  prev: string | null;
  next: string | null;
  /** Viewing your own calendar: show actions. */
  self: boolean;
  basePath: string;
}) {
  const t = useT();
  const fmt = useFmt();
  const router = useRouter();
  const [dir, setDir] = useState(0);
  const [open, setOpen] = useState<CalDay | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const ws = fmt.cfg.weekStart;
  const lead = (new Date(`${month}-01T00:00:00Z`).getUTCDay() - ws + 7) % 7;
  const heads = Array.from({ length: 7 }, (_, i) => fmt.date(addDays("2023-01-01", (i + ws) % 7), { weekday: "narrow" }));
  const href = (m: string) => `${basePath}${basePath.includes("?") ? "&" : "?"}month=${m}`;
  const go = (m: string | null, d: number) => {
    if (!m) return;
    setDir(d);
    router.push(href(m), { scroll: false });
  };

  const count = (s: DayState[]) => days.filter((d) => s.includes(d.state)).length;
  const stats = [
    { label: t("Present"), n: count(["office", "remote", "field"]) + count(["half"]) / 2, cls: "text-teal" },
    { label: t("Absent"), n: count(["missing"]), cls: "text-rose" },
    { label: t("Leave"), n: count(["leave"]) + count(["half"]) / 2, cls: "text-sky" },
    { label: t("Late"), n: days.filter((d) => d.late).length, cls: "text-marigold-ink" },
    { label: t("Holidays"), n: count(["holiday"]), cls: "" },
  ];

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <Button variant="ghost" size="icon" aria-label={t("Previous month")} disabled={!prev} onClick={() => go(prev, -1)}>
          <ChevronLeft className="rtl:rotate-180" />
        </Button>
        <div className="text-center">
          <p className="font-display text-lg font-semibold">{fmt.date(`${month}-01`, { month: "long", year: "numeric" })}</p>
          {month !== today.slice(0, 7) ? (
            <button type="button" className="text-ink-3 hover:text-ink text-xs underline" onClick={() => go(today.slice(0, 7), month > today ? -1 : 1)}>
              {t("Back to this month")}
            </button>
          ) : null}
        </div>
        <Button variant="ghost" size="icon" aria-label={t("Next month")} disabled={!next} onClick={() => go(next, 1)}>
          <ChevronRight className="rtl:rotate-180" />
        </Button>
      </div>

      <div
        className="touch-pan-y overflow-hidden"
        onPointerDown={(e) => {
          if (e.pointerType !== "mouse") start.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={(e) => {
          const s = start.current;
          start.current = null;
          if (!s) return;
          const dx = e.clientX - s.x;
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - s.y) * 1.5) {
            const rtl = document.documentElement.dir === "rtl";
            const forward = rtl ? dx > 0 : dx < 0;
            go(forward ? next : prev, forward ? 1 : -1);
          }
        }}
      >
        <div className="grid grid-cols-7 gap-1.5 text-center text-xs" aria-hidden>
          {heads.map((d, i) => (
            <div key={i} className="text-ink-3 pb-1">
              {d}
            </div>
          ))}
        </div>
        <AnimatePresence mode="popLayout" initial={false} custom={dir}>
          <motion.div
            key={month}
            custom={dir}
            initial={{ x: dir * 60, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: dir * -60, opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 34 }}
            className="grid grid-cols-7 gap-1.5 text-center"
            role="grid"
            aria-label={t("Attendance for {month}", { month: fmt.date(`${month}-01`, { month: "long", year: "numeric" }) })}
          >
            {Array.from({ length: lead }).map((_, i) => (
              <div key={`l${i}`} />
            ))}
            {days.map((d) => (
              <button
                key={d.date}
                type="button"
                role="gridcell"
                data-date={d.date}
                data-state={d.state}
                onClick={() => setOpen(d)}
                aria-label={`${fmt.date(d.date, { weekday: "long", day: "numeric", month: "long" })}, ${t(DAY_STYLE[d.state].label)}${d.late ? `, ${t("late")}` : ""}${d.holiday ? `, ${d.holiday}` : ""}`}
                className={cn(
                  "tabular relative flex aspect-square flex-col items-center justify-center rounded-[9px] text-[0.85rem] font-semibold transition-transform active:scale-90",
                  DAY_STYLE[d.state].cls,
                  d.date === today && "ring-ink ring-offset-surface ring-2 ring-offset-2",
                )}
              >
                {Number(d.date.slice(8))}
                <span className="absolute bottom-1 flex gap-0.5" aria-hidden>
                  {d.late ? <span className="bg-marigold size-1.5 rounded-full ring-1 ring-white/70" /> : null}
                  {d.leave?.status === "pending" ? <span className="border-sky size-1.5 rounded-full border bg-white" /> : null}
                  {d.correction === "pending" ? <span className="bg-ink-2 size-1.5 rounded-full" /> : null}
                  {d.shift && d.state === "future" ? (
                    <span className="size-1.5 rounded-full" style={{ background: `oklch(0.65 0.14 ${d.shift.hue})` }} />
                  ) : null}
                </span>
              </button>
            ))}
          </motion.div>
        </AnimatePresence>
      </div>

      <ul className="text-ink-2 mt-4 flex flex-wrap gap-x-3.5 gap-y-1.5 text-xs">
        {LEGEND.map((s) => (
          <li key={s} className="flex items-center gap-1.5">
            <span className={cn("size-3 rounded-[3px]", DAY_STYLE[s].cls)} aria-hidden />
            {t(DAY_STYLE[s].label)}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span className="bg-marigold size-2 rounded-full" aria-hidden />
          {t("Late")}
        </li>
        <li className="flex items-center gap-1.5">
          <span className="border-sky size-2 rounded-full border" aria-hidden />
          {t("Leave pending")}
        </li>
      </ul>

      <dl className="border-line mt-4 grid grid-cols-5 gap-2 border-t pt-3 text-center">
        {stats.map((s) => (
          <div key={s.label}>
            <dd className={cn("font-display tabular text-lg font-semibold", s.cls)}>{s.n}</dd>
            <dt className="text-ink-3 text-[0.7rem]">{s.label}</dt>
          </div>
        ))}
      </dl>

      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        {open ? (
          <DialogContent
            title={fmt.date(open.date, { weekday: "long", day: "numeric", month: "long" })}
            className="max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:max-h-[85dvh] max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none"
          >
            <DaySheet day={open} today={today} self={self} onDone={() => setOpen(null)} />
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}

function DaySheet({ day, today, self, onDone }: { day: CalDay; today: string; self: boolean; onDone: () => void }) {
  const t = useT();
  const fmt = useFmt();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [fix, setFix] = useState(false);
  const past = day.date < today;
  const canFix = self && past && day.date >= addDays(today, -7) && !day.dayOff && day.correction !== "pending" && day.state !== "holiday";
  const canLeave = self && day.date >= today && !day.dayOff && !day.holiday && !day.leave;
  const canSwap = self && !!day.shift && day.date > today;
  const tone = day.state === "missing" || day.state === "partial" ? "bad" : day.state === "office" || day.state === "remote" ? "good" : undefined;
  const rows: [string, string][] = [];
  if (day.holiday) rows.push([t("Holiday"), day.holiday]);
  if (day.shift) rows.push([t("Shift"), `${day.shift.name}, ${day.shift.start}–${day.shift.end}`]);
  if (day.checkIn) rows.push([t("Clocked in"), fmt.time(day.checkIn) + (day.late ? ` · ${t("late")}` : "")]);
  if (day.checkIn) rows.push([t("Clocked out"), day.checkOut ? fmt.time(day.checkOut) : t("Not yet")]);
  if (day.hours !== null) rows.push([t("Worked"), `${Math.floor(day.hours)}h ${String(Math.round((day.hours % 1) * 60)).padStart(2, "0")}m`]);
  if (day.leave)
    rows.push([
      t("Leave"),
      `${day.leave.type}${day.leave.half ? ` (${t("half day")})` : ""} · ${t(day.leave.status === "approved" ? "Approved" : "Waiting for approval")}`,
    ]);
  if (day.correction) rows.push([t("Correction"), t(day.correction === "pending" ? "Waiting for your manager" : "Approved")]);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Pill t={tone}>{t(DAY_STYLE[day.state].label)}</Pill>
        {day.late ? <Pill t="warn">{t("Late")}</Pill> : null}
      </div>
      {rows.length ? (
        <dl className="divide-line divide-y text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 py-2">
              <dt className="text-ink-2">{k}</dt>
              <dd className="text-end font-medium">{v}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-ink-2 text-sm">{day.dayOff ? t("A day off. Enjoy it.") : t("Nothing recorded for this day yet.")}</p>
      )}

      {fix ? (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            fd.set("date", day.date);
            start(async () => {
              const r = await requestRegularization(null, fd);
              if (!r.ok) toast.error(r.error);
              else {
                toast.success(r.message ?? t("Saved."));
                onDone();
                router.refresh();
              }
            });
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("Clocked in at")} htmlFor="ds-in">
              <input
                id="ds-in"
                name="checkIn"
                type="time"
                className="field"
                required
                defaultValue={day.checkIn ? hhmm(day.checkIn, fmt.cfg.timeZone) : "09:30"}
              />
            </Field>
            <Field label={t("Clocked out at")} htmlFor="ds-out">
              <input
                id="ds-out"
                name="checkOut"
                type="time"
                className="field"
                required
                defaultValue={day.checkOut ? hhmm(day.checkOut, fmt.cfg.timeZone) : "18:30"}
              />
            </Field>
          </div>
          <Field label={t("What happened?")} htmlFor="ds-why">
            <textarea
              id="ds-why"
              name="reason"
              className="field min-h-16"
              required
              minLength={8}
              placeholder={t("e.g. At a client site all day and forgot to clock in")}
            />
          </Field>
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? t("Sending") : t("Send to manager")}
          </Button>
        </form>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {canFix ? (
            <Button variant="outline" onClick={() => setFix(true)}>
              <ClockAlert aria-hidden /> {t("Correct this day")}
            </Button>
          ) : null}
          {canLeave ? (
            <Button asChild variant="outline">
              <Link href={`/time-off?new=1&from=${day.date}`}>
                <CalendarPlus aria-hidden /> {t("Apply for leave")}
              </Link>
            </Button>
          ) : null}
          {canSwap ? (
            <Button asChild variant="outline">
              <Link href="/shifts">
                <ArrowLeftRight aria-hidden /> {t("Swap this shift")}
              </Link>
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
