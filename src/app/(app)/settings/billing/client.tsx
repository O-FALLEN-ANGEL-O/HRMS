"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { cancelPlan, startUpgrade } from "@/app/actions/billing";
import { Button, Panel, Segmented } from "@/components/ui";
import { useFmt, useT } from "@/lib/i18n/client";
import { FREE_LIMIT, quote, type BillingCurrency } from "@/lib/plans";

export function UpgradeCard({ active, currency, unit, online }: { active: number; currency: BillingCurrency; unit: number; online: boolean }) {
  const t = useT();
  const fmt = useFmt();
  const [yearly, setYearly] = useState(true);
  const [pending, start] = useTransition();
  const seats = Math.max(FREE_LIMIT + 1, active);
  const q = quote(seats, currency, yearly);
  return (
    <Panel title={t("Upgrade to Growth")}>
      <div className="space-y-4 text-sm">
        <Segmented
          value={yearly ? "y" : "m"}
          onChange={(v) => setYearly(v === "y")}
          label={t("Billing period")}
          options={[
            { value: "m", label: t("Monthly") },
            { value: "y", label: t("Yearly · 2 months free") },
          ]}
        />
        <p>
          <span className="font-display text-3xl font-semibold">{fmt.money(unit, currency, { exact: true })}</span>{" "}
          <span className="text-ink-2">{t("per person a month")}</span>
        </p>
        <dl className="text-ink-2 space-y-1">
          <div className="flex justify-between">
            <dt>{t("{n} people × {months}", { n: seats, months: yearly ? t("12 months") : t("1 month") })}</dt>
            <dd className="tabular">{fmt.money(q.list, currency, { exact: true })}</dd>
          </div>
          {q.discount ? (
            <div className="flex justify-between">
              <dt>{t("2 months free")}</dt>
              <dd className="tabular">−{fmt.money(q.discount, currency, { exact: true })}</dd>
            </div>
          ) : null}
          {q.tax ? (
            <div className="flex justify-between">
              <dt>{t("GST 18%")}</dt>
              <dd className="tabular">{fmt.money(q.tax, currency, { exact: true })}</dd>
            </div>
          ) : null}
          <div className="text-ink flex justify-between border-t pt-1 font-semibold">
            <dt>{yearly ? t("Per year") : t("Per month")}</dt>
            <dd className="tabular">{fmt.money(q.total, currency, { exact: true })}</dd>
          </div>
        </dl>
        <Button
          variant="accent"
          className="w-full"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await startUpgrade(yearly);
              if (r.ok && r.data?.url) window.location.href = r.data.url;
              else if (!r.ok) toast.error(r.error);
            })
          }
        >
          {pending ? t("Opening Razorpay…") : online ? t("Continue to payment") : t("Upgrade")}
        </Button>
        <p className="text-ink-3 text-xs">
          {t("Paid securely on Razorpay (UPI, cards, net banking). Seats follow your headcount at each renewal, never below {n}. Cancel any time.", {
            n: FREE_LIMIT + 1,
          })}{" "}
          <a className="link" href="/refunds" target="_blank" rel="noopener">
            {t("Refund policy")}
          </a>
        </p>
      </div>
    </Panel>
  );
}

export function CancelPlan() {
  const t = useT();
  const [sure, setSure] = useState(false);
  const [pending, start] = useTransition();
  return sure ? (
    <div className="flex gap-2">
      <Button
        variant="danger"
        size="sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await cancelPlan();
            if (r.ok) toast.success(r.message);
            else toast.error(r.error);
          })
        }
      >
        {t("Yes, cancel at renewal")}
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setSure(false)}>
        {t("Keep Growth")}
      </Button>
    </div>
  ) : (
    <Button variant="outline" size="sm" onClick={() => setSure(true)}>
      {t("Cancel plan")}
    </Button>
  );
}
