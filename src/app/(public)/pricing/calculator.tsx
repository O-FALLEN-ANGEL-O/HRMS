"use client";

import { useState } from "react";
import { Segmented } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { FREE_LIMIT, quote, type BillingCurrency } from "@/lib/plans";

/** Live price for a headcount. The maths runs in the Rust core once it has loaded. */
export function Calculator() {
  const t = useT();
  const [people, setPeople] = useState(25);
  const [yearly, setYearly] = useState(true);
  const [currency, setCurrency] = useState<BillingCurrency>("INR");
  const q = quote(people, currency, yearly);
  const money = (n: number) =>
    new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", { style: "currency", currency, maximumFractionDigits: 2 }).format(n);
  const free = people <= FREE_LIMIT;
  return (
    <div className="border-line bg-surface mt-5 space-y-5 rounded-[16px] border p-6">
      <div className="flex flex-wrap gap-3">
        <Segmented
          label={t("Billing period")}
          value={yearly ? "y" : "m"}
          onChange={(v) => setYearly(v === "y")}
          options={[
            { value: "m", label: t("Monthly") },
            { value: "y", label: t("Yearly · 2 months free") },
          ]}
        />
        <Segmented
          label={t("Currency")}
          value={currency}
          onChange={(v) => setCurrency(v)}
          options={[
            { value: "INR", label: t("India (₹)") },
            { value: "USD", label: t("Elsewhere ($)") },
          ]}
        />
      </div>
      <div>
        <label htmlFor="people" className="flex items-baseline justify-between text-sm font-medium">
          <span>{t("Active people")}</span>
          <output htmlFor="people" className="font-display tabular text-2xl font-semibold">
            {people}
          </output>
        </label>
        <input
          id="people"
          type="range"
          min={1}
          max={500}
          value={people}
          onChange={(e) => setPeople(Number(e.target.value))}
          className="mt-2 w-full accent-[var(--ink)]"
        />
      </div>
      {free ? (
        <p className="text-lg">
          <span className="font-display text-3xl font-semibold">{money(0)}</span> <span className="text-ink-2">{t("on Free, with every feature.")}</span>
        </p>
      ) : (
        <dl className="text-ink-2 space-y-1 text-sm">
          <div className="flex justify-between">
            <dt>{t("{n} people × {months}", { n: people, months: yearly ? t("12 months") : t("1 month") })}</dt>
            <dd className="tabular">{money(q.list)}</dd>
          </div>
          {q.discount ? (
            <div className="flex justify-between">
              <dt>{t("2 months free")}</dt>
              <dd className="tabular">−{money(q.discount)}</dd>
            </div>
          ) : null}
          {q.tax ? (
            <div className="flex justify-between">
              <dt>{t("GST 18%")}</dt>
              <dd className="tabular">{money(q.tax)}</dd>
            </div>
          ) : null}
          <div className="text-ink border-line flex items-baseline justify-between border-t pt-2">
            <dt className="font-semibold">{yearly ? t("Per year") : t("Per month")}</dt>
            <dd className="font-display tabular text-2xl font-semibold">{money(q.total)}</dd>
          </div>
          {yearly ? <p className="text-ink-3 text-right text-xs">{t("{amount} a month on average", { amount: money(q.perMonth) })}</p> : null}
        </dl>
      )}
    </div>
  );
}
