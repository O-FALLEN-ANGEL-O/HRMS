"use client";

import { Plus } from "lucide-react";
import { submitExpense } from "@/app/actions/workday";
import { FormDialog } from "@/components/form-dialog";
import { Button, Field, SubmitButton } from "@/components/ui";
import { addDays } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";

export function NewExpense({ today, currency, currencies }: { today: string; currency: string; currencies: string[] }) {
  const t = useT();
  const options = [...new Set([currency, ...currencies])];
  return (
    <FormDialog
      openParam="new"
      title={t("File an expense")}
      description={t("Your manager approves it; Finance pays it with the next payroll.")}
      action={submitExpense}
      trigger={
        <Button variant="accent">
          <Plus aria-hidden /> {t("File an expense")}
        </Button>
      }
    >
      {({ fieldErrors }) => (
        <>
          <Field label={t("Category")} htmlFor="category">
            <select id="category" name="category" className="field" required defaultValue="travel">
              <option value="travel">{t("Travel")}</option>
              <option value="meals">{t("Meals")}</option>
              <option value="internet">{t("Internet")}</option>
              <option value="equipment">{t("Equipment (pre-approved)")}</option>
              <option value="learning">{t("Learning")}</option>
              <option value="other">{t("Other")}</option>
            </select>
          </Field>
          <div className="grid grid-cols-[1fr_7rem] gap-3">
            <Field label={t("Amount")} htmlFor="amount">
              <input
                id="amount"
                name="amount"
                type="number"
                inputMode="decimal"
                min={0.01}
                step={0.01}
                required
                className="field tabular"
                placeholder="0"
                aria-invalid={!!fieldErrors?.amount}
              />
            </Field>
            <Field label={t("Currency")} htmlFor="currency">
              <select id="currency" name="currency" className="field" defaultValue={currency}>
                {options.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label={t("Date spent")} htmlFor="spentOn">
            <input id="spentOn" name="spentOn" type="date" className="field" required defaultValue={today} max={today} min={addDays(today, -30)} />
          </Field>
          <Field label={t("What was it for?")} htmlFor="description">
            <textarea id="description" name="description" className="field min-h-20" required minLength={4} placeholder={t("e.g. Taxi to a client meeting")} />
          </Field>
          <div className="flex justify-end">
            <SubmitButton variant="accent" pendingLabel={t("Filing")}>
              {t("File expense")}
            </SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}
