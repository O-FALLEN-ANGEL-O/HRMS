"use client";

import { useActionState, useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { RotateCcw, Save } from "lucide-react";
import { resetRules, saveRules } from "@/app/actions/payroll";
import { computePayslip, validateRules, type DeductionRule, type EmployerRule, type PayrollRules } from "@/lib/payroll/engine";
import { Button, Panel, Pill, SubmitButton } from "@/components/ui";
import { useFmt, useT } from "@/lib/i18n/client";

function describe(r: DeductionRule | EmployerRule, money: (n: number) => string): string {
  switch (r.type) {
    case "percent":
      return [
        `${r.rate}% of ${r.base}`,
        r.baseFrom ? `above ${money(r.baseFrom)}/mo` : "",
        r.baseCap ? `up to ${money(r.baseCap)}/mo` : "",
        r.annualBaseCap ? `up to ${money(r.annualBaseCap)}/yr` : "",
        r.maxGross ? `if gross ≤ ${money(r.maxGross)}` : "",
        r.minAmount !== undefined ? `min ${money(r.minAmount)}` : "",
        r.maxAmount !== undefined ? `max ${money(r.maxAmount)}` : "",
        r.preTax ? "pre-tax" : "",
        r.when ? `when ${r.when.option} = ${String(r.when.equals)}` : "",
      ]
        .filter(Boolean)
        .join(", ");
    case "banded":
      return r.bands.map((b) => `${b.rate}% from ${money(b.from)}`).join(" · ") + " (monthly)";
    case "threshold":
      return r.steps.map((s) => `${money(s.amount)} from ${money(s.min)}`).join(" · ");
    case "income_tax":
      return [
        r.standardDeduction ? `deduction ${money(r.standardDeduction)}` : "",
        r.allowance ? `allowance ${money(r.allowance.amount)}${r.allowance.taperFrom ? ` tapered above ${money(r.allowance.taperFrom)}` : ""}` : "",
        r.brackets.map((b) => `${b.rate}%${b.upTo ? ` to ${money(b.upTo)}` : "+"}`).join(", "),
        r.rebate ? `no tax up to ${money(r.rebate.limit)}` : "",
        r.surcharge ? `+${r.surcharge}% cess` : "",
      ]
        .filter(Boolean)
        .join(" · ");
  }
}

export function RulesEditor({ country, rules, isPreset, updatedAt }: { country: string; rules: PayrollRules; isPreset: boolean; updatedAt: string | null }) {
  const t = useT();
  const fmt = useFmt();
  const [text, setText] = useState(() => JSON.stringify(rules, null, 2));
  const [pay, setPay] = useState(() => (rules.currency === "INR" ? 1_200_000 : rules.currency === "AED" ? 240_000 : 60_000));
  const [state, action] = useActionState(saveRules, null);
  const [pending, start] = useTransition();
  const money = (n: number) => fmt.moneyExact(n, rules.currency);

  const parsed = useMemo(() => {
    try {
      const r = JSON.parse(text) as PayrollRules;
      const problems = validateRules(r);
      return problems.length ? { error: problems.join(" ") } : { rules: r };
    } catch {
      return { error: t("That isn't valid JSON yet.") };
    }
  }, [text, t]);
  const preview = parsed.rules ? computePayslip(parsed.rules, { annualPay: pay, daysInPeriod: 30 }) : null;
  const current = parsed.rules ?? rules;

  useEffect(() => {
    if (!state) return;
    state.ok ? toast.success(state.message) : toast.error(state.error);
  }, [state]);

  return (
    <div className="grid gap-6 xl:grid-cols-[1.2fr_1fr]">
      <Panel
        title={current.name}
        action={
          <span className="flex items-center gap-2">
            {isPreset ? <Pill t="info">{t("Built-in")}</Pill> : <Pill t="warn">{t("Customised")}</Pill>}
            {updatedAt ? <span className="text-ink-3 text-xs">{updatedAt}</span> : null}
          </span>
        }
      >
        <p className="text-ink-2 text-sm">{current.note}</p>
        <h3 className="font-display mt-4 mb-1 text-sm font-semibold">{t("Earnings")}</h3>
        <ul className="text-sm">
          {current.components.map((c) => (
            <li key={c.code} className="flex justify-between gap-3 py-1">
              <span>{t(c.label)}</span>
              <span className="text-ink-2">
                {c.kind === "remainder" ? t("the rest") : c.kind === "percent_of_pay" ? `${c.rate}% ${t("of pay")}` : `${c.rate}% ${t("of")} ${c.of}`}
              </span>
            </li>
          ))}
        </ul>
        {current.deductions.length ? (
          <>
            <h3 className="font-display mt-4 mb-1 text-sm font-semibold">{t("Deductions")}</h3>
            <ul className="text-sm">
              {current.deductions.map((r) => (
                <li key={r.code} className="py-1">
                  <span className="font-medium">{t(r.label)}</span>
                  <span className="text-ink-2 block text-xs">{describe(r, money)}</span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {current.employer.length ? (
          <>
            <h3 className="font-display mt-4 mb-1 text-sm font-semibold">{t("Paid by the company")}</h3>
            <ul className="text-sm">
              {current.employer.map((r) => (
                <li key={r.code} className="py-1">
                  <span className="font-medium">{t(r.label)}</span>
                  <span className="text-ink-2 block text-xs">{describe(r, money)}</span>
                </li>
              ))}
            </ul>
          </>
        ) : null}

        <details className="border-line mt-5 border-t pt-4">
          <summary className="cursor-pointer text-sm font-medium">{t("Edit the rules")}</summary>
          <form action={action} className="mt-3 space-y-3">
            <input type="hidden" name="country" value={country} />
            <textarea
              name="rules"
              value={text}
              onChange={(e) => setText(e.target.value)}
              spellCheck={false}
              dir="ltr"
              className="field min-h-[420px] font-mono text-xs leading-relaxed"
              aria-label={t("Payroll rules as JSON")}
            />
            {parsed.error ? <p className="bg-rose-soft text-rose rounded-lg px-3 py-2 text-sm">{parsed.error}</p> : null}
            <div className="flex flex-wrap justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                disabled={pending || isPreset}
                onClick={() =>
                  confirm(t("Go back to the built-in rules for this country?")) &&
                  start(async () => {
                    const r = await resetRules(country);
                    r.ok ? toast.success(r.message) : toast.error(r.error);
                  })
                }
              >
                <RotateCcw aria-hidden /> {t("Reset to built-in")}
              </Button>
              <SubmitButton disabled={!!parsed.error} pendingLabel={t("Saving")}>
                <Save aria-hidden /> {t("Save rules")}
              </SubmitButton>
            </div>
          </form>
        </details>
      </Panel>

      <Panel title={t("Try it")}>
        <label className="label" htmlFor="try-pay">
          {t("Annual pay ({currency})", { currency: current.currency })}
        </label>
        <input id="try-pay" type="number" className="field tabular" value={pay} min={0} step="any" onChange={(e) => setPay(Number(e.target.value) || 0)} />
        {preview ? (
          <dl className="divide-line mt-4 divide-y text-sm">
            {preview.earnings.map((l) => (
              <div key={l.code} className="flex justify-between py-1.5">
                <dt className="text-ink-2">{t(l.label)}</dt>
                <dd className="tabular">{money(l.amount)}</dd>
              </div>
            ))}
            <div className="flex justify-between py-1.5 font-medium">
              <dt>{t("Monthly gross")}</dt>
              <dd className="tabular">{money(preview.gross)}</dd>
            </div>
            {preview.deductions.map((l) => (
              <div key={l.code} className="text-ink-2 flex justify-between py-1.5">
                <dt>− {t(l.label)}</dt>
                <dd className="tabular">{money(l.amount)}</dd>
              </div>
            ))}
            <div className="flex justify-between py-2 text-base font-semibold">
              <dt>{t("Take-home")}</dt>
              <dd className="tabular">{money(preview.net)}</dd>
            </div>
            <div className="text-ink-3 flex justify-between py-1.5 text-xs">
              <dt>{t("Cost to the company per month")}</dt>
              <dd className="tabular">{money(preview.employerCost)}</dd>
            </div>
          </dl>
        ) : (
          <p className="text-ink-3 mt-4 text-sm">{t("Fix the rules to see a preview.")}</p>
        )}
      </Panel>
    </div>
  );
}
