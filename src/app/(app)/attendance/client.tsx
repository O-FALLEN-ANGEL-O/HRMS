"use client";

import { ClockAlert, Fingerprint } from "lucide-react";
import { importPunches, requestRegularization } from "@/app/actions/workday";
import { FormDialog } from "@/components/form-dialog";
import { Button, Field, SubmitButton } from "@/components/ui";
import { addDays } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";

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
