"use client";

import { useMemo, useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { motion } from "motion/react";
import { toast } from "sonner";
import { CalendarPlus, ChevronLeft, ChevronRight, Repeat2, TreePalm } from "lucide-react";
import { applyLeave, cancelLeave, claimCompOff } from "@/app/actions/workday";
import { FormDialog } from "@/components/form-dialog";
import { Button, EmptyState, Field, StatusPill, SubmitButton } from "@/components/ui";
import { addDays, cn, isWeekend, workingDays } from "@/lib/utils";
import Link from "@/components/link";
import { useFmt, useT } from "@/lib/i18n/client";

export function ApplyLeave({
  types,
  balances,
  today,
  holidays,
}: {
  types: { id: string; name: string; code: string; paid: boolean; quota: number; creditOnly?: boolean }[];
  balances: { id: string; remaining: number }[];
  today: string;
  holidays: string[];
}) {
  const t = useT();
  const fmt = useFmt();
  // Pip and links can prefill: /time-off?new=1&from=YYYY-MM-DD&to=YYYY-MM-DD&type=CODE
  const sp = useSearchParams();
  const iso = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const [typeId, setTypeId] = useState(types.find((x) => x.code === sp.get("type")?.toUpperCase())?.id ?? types[0]?.id ?? "");
  const [start, setStart] = useState(iso(sp.get("from")) ?? addDays(today, 1));
  const [end, setEnd] = useState(iso(sp.get("to")) ?? iso(sp.get("from")) ?? addDays(today, 1));
  const [half, setHalf] = useState(false);
  const days = start && end && end >= start ? (half ? 0.5 : workingDays(start, end, holidays, fmt.cfg.weekend)) : 0;
  const remaining = balances.find((b) => b.id === typeId)?.remaining;
  const sel = types.find((x) => x.id === typeId);
  const isLop = !!sel && (!sel.paid || (sel.quota === 0 && !sel.creditOnly));

  return (
    <FormDialog
      openParam="new"
      title={t("Apply for time off")}
      description={t("Your manager gets notified right away.")}
      action={applyLeave}
      trigger={
        <Button variant="accent">
          <CalendarPlus aria-hidden /> {t("Apply for time off")}
        </Button>
      }
    >
      {({ fieldErrors }) => (
        <>
          <Field label={t("Type")} htmlFor="leaveTypeId">
            <select id="leaveTypeId" name="leaveTypeId" className="field" value={typeId} onChange={(e) => setTypeId(e.target.value)}>
              {types.map((x) => (
                <option key={x.id} value={x.id}>
                  {t(x.name)}
                  {x.paid && (x.quota > 0 || x.creditOnly) ? ` (${t("{n} left", { n: balances.find((b) => b.id === x.id)?.remaining ?? 0 })})` : ""}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("From")} htmlFor="startDate">
              <input
                id="startDate"
                name="startDate"
                type="date"
                required
                className="field"
                value={start}
                onChange={(e) => {
                  setStart(e.target.value);
                  if (end < e.target.value) setEnd(e.target.value);
                }}
              />
            </Field>
            <Field label={t("To")} htmlFor="endDate">
              <input
                id="endDate"
                name="endDate"
                type="date"
                required
                min={start}
                className="field"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
                aria-invalid={!!fieldErrors?.endDate}
              />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="halfDay"
              className="size-4 accent-[var(--ink)]"
              checked={half}
              disabled={start !== end}
              onChange={(e) => setHalf(e.target.checked)}
            />
            {t("Half day")}
          </label>
          <p
            className={cn(
              "rounded-lg px-3 py-2 text-sm",
              !isLop && remaining !== undefined && days > remaining ? "bg-rose-soft text-rose" : "bg-surface-2 text-ink-2",
            )}
            aria-live="polite"
          >
            {days === 0 ? t("Those dates are weekends or holidays.") : t.plural(days, "{n} working day", "{n} working days")}
            {!isLop && remaining !== undefined
              ? `, ${t("{n} left after this", { n: Math.max(0, remaining - days) })}`
              : isLop
                ? `, ${t("deducted from salary")}`
                : ""}
          </p>
          <Field label={t("Reason")} htmlFor="reason">
            <textarea id="reason" name="reason" required minLength={3} className="field min-h-20" placeholder={t("A few words for your manager")} />
          </Field>
          <div className="flex justify-end">
            <SubmitButton variant="accent" pendingLabel={t("Sending")}>
              {t("Send request")}
            </SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}

export function Balances({
  balances,
}: {
  balances: { id: string; name: string; code: string; paid: boolean; quota: number; used: number; pending: number; remaining: number; hue: number }[];
}) {
  const t = useT();
  return (
    <section aria-label={t("Balances")} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {balances.map((b, i) => {
        const isLop = !b.paid || b.quota === 0;
        const usedPct = b.quota ? b.used / b.quota : 0;
        const pendPct = b.quota ? b.pending / b.quota : 0;
        return (
          <div key={b.id} className="panel p-4">
            <p className="text-ink-2 text-sm">{t(b.name)}</p>
            {isLop ? (
              <>
                <p className="font-display tabular mt-1 text-3xl font-semibold">{b.used}</p>
                <p className="text-ink-3 text-xs">{t("days taken this year")}</p>
              </>
            ) : (
              <>
                <p className="font-display tabular mt-1 text-3xl font-semibold">
                  {b.remaining}
                  <span className="text-ink-3 ms-1 text-base font-normal">/ {b.quota}</span>
                </p>
                <div className="bg-surface-2 mt-3 flex h-2 overflow-hidden rounded-full" aria-hidden>
                  <motion.div
                    className="h-full"
                    style={{ background: `oklch(0.62 0.12 ${b.hue})` }}
                    initial={{ width: 0 }}
                    animate={{ width: `${usedPct * 100}%` }}
                    transition={{ delay: i * 0.06, type: "spring", stiffness: 120, damping: 20 }}
                  />
                  <motion.div
                    className="h-full opacity-40"
                    style={{ background: `oklch(0.62 0.12 ${b.hue})` }}
                    initial={{ width: 0 }}
                    animate={{ width: `${pendPct * 100}%` }}
                    transition={{ delay: 0.2 + i * 0.06 }}
                  />
                </div>
                <p className="text-ink-3 mt-1.5 text-xs">
                  {t("{n} used", { n: b.used })}
                  {b.pending ? `, ${t("{n} pending", { n: b.pending })}` : ""}
                </p>
              </>
            )}
          </div>
        );
      })}
    </section>
  );
}

export function MyRequests({
  rows,
  today,
}: {
  rows: {
    id: string;
    type: string;
    hue: number;
    start: string;
    end: string;
    days: number;
    status: string;
    reason: string;
    approver: string | null;
    note: string | null;
  }[];
  today: string;
}) {
  const [pending, start] = useTransition();
  const t = useT();
  const fmt = useFmt();
  if (!rows.length)
    return (
      <EmptyState icon={<TreePalm />} title={t("No time off yet this year")}>
        {t("When you apply, your requests and their status show up here.")}
      </EmptyState>
    );
  return (
    <ul className="divide-line divide-y">
      {rows.map((r) => (
        <li key={r.id} className="px-5 py-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-sm font-medium">
                <span className="size-2 rounded-full" style={{ background: `oklch(0.62 0.12 ${r.hue})` }} aria-hidden />
                {t(r.type)}, {t.plural(r.days, "{n} day", "{n} days")}
              </p>
              <p className="text-ink-2 text-sm">
                {fmt.date(r.start)}
                {r.end !== r.start ? ` – ${fmt.date(r.end)}` : ""}
              </p>
              {r.note ? (
                <p className="text-ink-2 mt-1 text-sm">
                  {r.approver?.split(" ")[0]}: &ldquo;{r.note}&rdquo;
                </p>
              ) : null}
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1.5">
              <StatusPill status={r.status} />
              {r.status === "pending" || (r.status === "approved" && r.start > today) ? (
                <button
                  className="text-ink-3 hover:text-rose text-xs underline-offset-2 hover:underline disabled:opacity-50"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const res = await cancelLeave(r.id);
                      res.ok ? toast.success(res.message) : toast.error(res.error);
                    })
                  }
                >
                  {t("Cancel")}
                </button>
              ) : null}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

type CalLeave = { id: string; employeeId: string; name: string; hue: number; start: string; end: string; status: string; type: string };

/** A month of who's away. The arrows change `?month=`, so any month can be opened, linked and reloaded. */
export function TeamCalendar({
  start,
  weeks,
  month,
  prevHref,
  nextHref,
  canPrev,
  canNext,
  isThisMonth,
  today,
  leave,
  holidays,
  meId,
}: {
  start: string;
  weeks: number;
  month: string;
  prevHref: string;
  nextHref: string;
  canPrev: boolean;
  canNext: boolean;
  isThisMonth: boolean;
  today: string;
  leave: CalLeave[];
  holidays: { date: string; name: string }[];
  meId: string;
}) {
  const t = useT();
  const fmt = useFmt();
  const days = useMemo(() => Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i)), [start, weeks]);
  const hol = new Map(holidays.map((h) => [h.date, h.name]));
  const wk = fmt.cfg.weekend;
  const outOn = (d: string) => leave.filter((l) => l.start <= d && l.end >= d && !isWeekend(d, wk) && !hol.has(d));
  const label = fmt.date(`${month}-01`, { month: "long", year: "numeric" });
  const nav = (href: string, enabled: boolean, label: string, icon: React.ReactNode) =>
    enabled ? (
      <Button variant="ghost" size="icon" asChild>
        <Link href={href} scroll={false} aria-label={label}>
          {icon}
        </Link>
      </Button>
    ) : (
      <Button variant="ghost" size="icon" disabled aria-label={label}>
        {icon}
      </Button>
    );

  return (
    <div>
      <div className="mb-3 flex items-center justify-between px-2">
        <p className="font-display font-semibold">{label}</p>
        <div className="flex gap-1">
          {nav(prevHref, canPrev, t("Previous month"), <ChevronLeft className="rtl:-scale-x-100" />)}
          {isThisMonth ? (
            <Button variant="ghost" size="sm" disabled>
              {t("Today")}
            </Button>
          ) : (
            <Button variant="ghost" size="sm" asChild>
              <Link href="/time-off" scroll={false}>
                {t("Today")}
              </Link>
            </Button>
          )}
          {nav(nextHref, canNext, t("Next month"), <ChevronRight className="rtl:-scale-x-100" />)}
        </div>
      </div>
      <div
        className="border-line bg-line grid grid-cols-7 gap-px overflow-hidden rounded-[10px] border text-xs"
        role="grid"
        aria-label={`${t("Leave calendar")}, ${label}`}
      >
        {days.slice(0, 7).map((d) => (
          <div key={d} role="columnheader" className="bg-surface-2 text-ink-3 px-2 py-1.5 text-center font-medium">
            {fmt.date(d, { weekday: "short" })}
          </div>
        ))}
        {days.map((d) => {
          const out = outOn(d);
          const weekend = isWeekend(d, wk);
          const holiday = hol.get(d);
          return (
            <div
              key={d}
              role="gridcell"
              aria-label={`${fmt.date(d, { weekday: "long", day: "numeric", month: "long" })}${holiday ? `, ${t(holiday)}` : ""}${out.length ? `, ${t("off")}: ${out.map((o) => o.name).join(", ")}` : ""}`}
              className={cn(
                "bg-surface min-h-[84px] p-1.5",
                (weekend || d.slice(0, 7) !== month) && "bg-surface/60",
                weekend && "bg-[repeating-linear-gradient(135deg,transparent_0_6px,var(--surface-2)_6px_7px)]",
              )}
            >
              <div className="mb-1 flex items-center justify-between">
                <span
                  className={cn(
                    "tabular grid size-6 place-items-center rounded-full",
                    d === today ? "bg-marigold text-on-marigold font-semibold" : d.slice(0, 7) === month ? "text-ink" : "text-ink-3",
                  )}
                >
                  {Number(d.slice(8))}
                </span>
              </div>
              {holiday ? <p className="bg-sky-soft text-sky truncate rounded px-1 py-0.5 text-[0.7rem]">{t(holiday)}</p> : null}
              <div className="space-y-0.5">
                {out.slice(0, 3).map((o) => (
                  <div
                    key={o.id}
                    className={cn(
                      "flex items-center gap-1 truncate rounded px-1 py-0.5 text-[0.7rem]",
                      o.status === "pending" ? "border-line-strong border border-dashed" : "",
                    )}
                    style={o.status === "approved" ? { background: `oklch(0.93 0.04 ${o.hue})`, color: `oklch(0.35 0.08 ${o.hue})` } : undefined}
                  >
                    <span className="truncate">{o.employeeId === meId ? t("You") : o.name.split(" ")[0]}</span>
                  </div>
                ))}
                {out.length > 3 ? <p className="text-ink-3 px-1 text-[0.7rem]">{t("+{n} more", { n: out.length - 3 })}</p> : null}
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-ink-3 mt-2 px-2 text-xs">{t("Dashed means waiting for approval.")}</p>
    </div>
  );
}

/** Claim a day off for working on a weekend or holiday. */
export function ClaimCompOff({ today }: { today: string }) {
  const t = useT();
  return (
    <FormDialog
      title={t("Claim comp-off")}
      description={t("Worked on a weekend or holiday? Pick the day; HR+ checks your clock-in and adds the time to your balance.")}
      action={claimCompOff}
      trigger={
        <Button variant="outline">
          <Repeat2 aria-hidden /> {t("Comp-off")}
        </Button>
      }
    >
      {() => (
        <>
          <Field label={t("Day you worked")} htmlFor="workedOn">
            <input id="workedOn" name="workedOn" type="date" max={today} min={addDays(today, -30)} className="field" required />
          </Field>
          <Field label={t("What you worked on")} htmlFor="coreason">
            <input id="coreason" name="reason" className="field" required maxLength={200} />
          </Field>
          <div className="flex justify-end">
            <SubmitButton pendingLabel={t("Checking")}>{t("Claim")}</SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}
