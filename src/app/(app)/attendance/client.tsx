"use client";

import { motion } from "motion/react";
import { ClockAlert, Fingerprint } from "lucide-react";
import { importPunches, requestRegularization } from "@/app/actions/workday";
import { FormDialog } from "@/components/form-dialog";
import { Button, Field, SubmitButton } from "@/components/ui";
import { addDays, cn } from "@/lib/utils";
import { useFmt, useT } from "@/lib/i18n/client";

type DayState = "office" | "remote" | "field" | "leave" | "holiday" | "missing" | "weekend" | "future" | "partial";

const STYLE: Record<DayState, { cls: string; label: string }> = {
  office: { cls: "bg-ink text-paper", label: "Office" },
  remote: { cls: "bg-sky text-white dark:text-[#0c1a33]", label: "Remote" },
  field: { cls: "bg-sky/70 text-white", label: "Field" },
  leave: { cls: "bg-teal-soft text-teal", label: "Leave" },
  holiday: { cls: "bg-sky-soft text-sky", label: "Holiday" },
  missing: { cls: "border border-dashed border-rose text-rose", label: "Missing" },
  partial: { cls: "border border-rose bg-rose-soft text-rose", label: "No clock-out" },
  weekend: { cls: "text-ink-3 bg-[repeating-linear-gradient(135deg,transparent_0_5px,var(--surface-2)_5px_6px)]", label: "Day off" },
  future: { cls: "bg-surface-2 text-ink-3", label: "" },
};

export function MonthGrid({
  days,
  today,
}: {
  days: { date: string; state: DayState; hours: number | null; checkIn: string | null; checkOut: string | null }[];
  today: string;
}) {
  const t = useT();
  const fmt = useFmt();
  const ws = fmt.cfg.weekStart;
  const lead = (new Date(`${days[0]!.date}T00:00:00Z`).getUTCDay() - ws + 7) % 7;
  const legend: DayState[] = ["office", "remote", "leave", "holiday", "missing", "partial"];
  // 2023-01-01 was a Sunday.
  const heads = Array.from({ length: 7 }, (_, i) => fmt.date(addDays("2023-01-01", (i + ws) % 7), { weekday: "narrow" }));
  return (
    <div>
      <div className="grid grid-cols-7 gap-1.5 text-center text-xs" role="grid" aria-label={t("This month's attendance")}>
        {heads.map((d, i) => (
          <div key={i} className="text-ink-3 pb-1" aria-hidden>
            {d}
          </div>
        ))}
        {Array.from({ length: lead }).map((_, i) => (
          <div key={`l${i}`} />
        ))}
        {days.map((d, i) => (
          <motion.div
            key={d.date}
            role="gridcell"
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: i * 0.012, duration: 0.2 }}
            title={`${fmt.date(d.date, { weekday: "long", day: "numeric", month: "long" })}: ${t(STYLE[d.state].label || "Upcoming")}${d.checkIn ? `, ${fmt.time(d.checkIn)}–${fmt.time(d.checkOut)}` : ""}`}
            aria-label={`${fmt.date(d.date, { day: "numeric", month: "long" })}, ${t(STYLE[d.state].label || "Upcoming")}${d.hours ? `, ${t("{n} hours", { n: d.hours.toFixed(1) })}` : ""}`}
            className={cn(
              "tabular grid aspect-square place-items-center rounded-[7px] text-[0.8rem] font-medium",
              STYLE[d.state].cls,
              d.date === today && "ring-marigold ring-offset-surface ring-2 ring-offset-2",
            )}
          >
            {Number(d.date.slice(8))}
          </motion.div>
        ))}
      </div>
      <ul className="text-ink-2 mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
        {legend.map((s) => (
          <li key={s} className="flex items-center gap-1.5">
            <span className={cn("size-3 rounded-[3px]", STYLE[s].cls)} aria-hidden />
            {t(STYLE[s].label)}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function CorrectionDialog({ today, suggest }: { today: string; suggest: string }) {
  const t = useT();
  return (
    <FormDialog
      title={t("Correct your attendance")}
      description={t("For a day in the last week where you forgot to clock in or out.")}
      action={requestRegularization}
      trigger={
        <Button variant="outline">
          <ClockAlert aria-hidden /> {t("Correct a day")}
        </Button>
      }
    >
      {() => (
        <>
          <Field label={t("Day")} htmlFor="date">
            <input
              id="date"
              name="date"
              type="date"
              className="field"
              required
              defaultValue={suggest < today ? suggest : addDays(today, -1)}
              min={addDays(today, -7)}
              max={addDays(today, -1)}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("Clocked in at")} htmlFor="checkIn">
              <input id="checkIn" name="checkIn" type="time" className="field" required defaultValue="09:30" />
            </Field>
            <Field label={t("Clocked out at")} htmlFor="checkOut">
              <input id="checkOut" name="checkOut" type="time" className="field" required defaultValue="18:30" />
            </Field>
          </div>
          <Field label={t("What happened?")} htmlFor="reason">
            <textarea
              id="reason"
              name="reason"
              className="field min-h-20"
              required
              minLength={8}
              placeholder={t("e.g. At a client site all day and forgot to clock in")}
            />
          </Field>
          <div className="flex justify-end">
            <SubmitButton pendingLabel={t("Sending")}>{t("Send to manager")}</SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}

/** People team: import punches from a biometric or door-access device. */
export function ImportPunches() {
  const t = useT();
  return (
    <FormDialog
      title={t("Import device punches")}
      description={t(
        "Upload the CSV your biometric or door device exports: one punch per line as employee_code,timestamp. First punch of the day is clock-in, last is clock-out.",
      )}
      action={importPunches}
      trigger={
        <Button variant="outline">
          <Fingerprint aria-hidden /> {t("Import punches")}
        </Button>
      }
    >
      {() => (
        <>
          <Field label={t("CSV file")} htmlFor="punchfile">
            <input id="punchfile" name="file" type="file" accept=".csv,.txt" className="field py-1.5" />
          </Field>
          <Field label={t("Or paste punches")} htmlFor="punchtext">
            <textarea id="punchtext" name="text" rows={5} className="field font-mono text-xs" placeholder={"E004,2026-12-14 09:02\nE004,2026-12-14 18:11"} />
          </Field>
          <div className="flex justify-end">
            <SubmitButton pendingLabel={t("Importing")}>{t("Import")}</SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}
