import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { planState } from "@/lib/billing";
import { getFmt } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { billingConfigured, listInvoices, type RzInvoice } from "@/lib/razorpay";
import { FREE_LIMIT, PRICE } from "@/lib/plans";
import { daysBetween } from "@/lib/utils";
import { Panel, Pill, Progress } from "@/components/ui";
import { CONTACT } from "@/lib/site-facts";
import { CancelPlan, UpgradeCard } from "./client";

export const metadata = { title: "Plan & billing" };

export default async function BillingPage() {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/settings/time-off");
  const [t, fmt, s, online] = await Promise.all([getT(), getFmt(), planState(user.orgId), billingConfigured()]);
  // Same day the plan was decided on (trials are counted in UTC days), so day one shows 30 days left.
  const today = new Date().toISOString().slice(0, 10);
  const paid = s.plan === "growth" || s.plan === "enterprise";
  let invoices: RzInvoice[] = [];
  if (paid && s.billing?.provider_sub_id && online) invoices = await listInvoices(s.billing.provider_sub_id).catch(() => []);
  const unit = PRICE[s.currency];
  const name = { free: t("Free"), trial: t("Growth trial"), growth: t("Growth"), enterprise: t("Enterprise") }[s.plan];

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-6">
        <Panel title={t("Your plan")}>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <p className="font-display text-2xl font-semibold">{name}</p>
              {s.plan === "trial" && s.trialEnds ? (
                <Pill t={daysBetween(today, s.trialEnds) <= 7 ? "warn" : "neutral"}>
                  {t("{n} days left", { n: Math.max(0, daysBetween(today, s.trialEnds)) })}
                </Pill>
              ) : null}
              {s.billing?.status === "past_due" ? <Pill t="bad">{t("Payment failed, Razorpay is retrying")}</Pill> : null}
              {s.billing?.cancel_at_period_end ? <Pill t="warn">{t("Cancelled, ends at renewal")}</Pill> : null}
            </div>
            <p className="text-ink-2 max-w-prose text-sm">
              {s.plan === "free"
                ? t("Everything in HR+ for up to {n} people. Over that, your records stay and nothing is locked; only adding people waits for an upgrade.", {
                    n: FREE_LIMIT,
                  })
                : s.plan === "trial"
                  ? t("Every feature, no limit on people, until {date}. After that you stay on Free (up to {n} people) unless you upgrade.", {
                      date: fmt.date(s.trialEnds!, { day: "numeric", month: "long", year: "numeric" }),
                      n: FREE_LIMIT,
                    })
                  : s.billing?.current_period_end
                    ? t("Renews on {date} for {seats} people. Seats follow your headcount at each renewal.", {
                        date: fmt.date(s.billing.current_period_end.slice(0, 10), { day: "numeric", month: "long", year: "numeric" }),
                        seats: s.billing.seats,
                      })
                    : t("Growth is on.")}
            </p>
            {s.limit !== null ? (
              <div className="max-w-md">
                <Progress
                  value={Math.min(100, (s.active / s.limit) * 100)}
                  tone={s.active > s.limit ? "rose" : s.active >= s.limit - 1 ? "marigold" : "teal"}
                  label={t("{a} of {b} people", { a: s.active, b: s.limit })}
                />
              </div>
            ) : (
              <p className="text-ink-3 text-sm">{t(s.active === 1 ? "{n} active person" : "{n} active people", { n: s.active })}</p>
            )}
          </div>
        </Panel>

        {paid ? (
          <Panel title={t("Invoices")} bodyClassName="p-0">
            {invoices.length ? (
              <ul className="divide-line divide-y text-sm">
                {invoices.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-3 px-5 py-3">
                    <span>{i.issued_at ? fmt.date(new Date(i.issued_at * 1000).toISOString().slice(0, 10)) : "—"}</span>
                    <span className="tabular">{fmt.money(i.amount / 100, i.currency, { exact: true })}</span>
                    <Pill t={i.status === "paid" ? "good" : "warn"}>{t(i.status)}</Pill>
                    {i.short_url ? (
                      <a className="link" href={i.short_url} target="_blank" rel="noopener noreferrer">
                        {t("GST invoice")}
                      </a>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ink-2 px-5 py-6 text-sm">{t("Invoices appear here after the first payment. Razorpay also emails each one.")}</p>
            )}
          </Panel>
        ) : null}
      </div>

      <div className="space-y-6">
        {paid ? (
          <Panel title={t("Change or cancel")}>
            <div className="space-y-3 text-sm">
              <p className="text-ink-2">{t("Cancelling keeps Growth until the end of the period you paid for. Your data stays either way.")}</p>
              {s.billing?.status === "active" && !s.billing.cancel_at_period_end ? <CancelPlan /> : null}
              <p className="text-ink-3">{t("Questions about billing: {email}", { email: CONTACT.email })}</p>
            </div>
          </Panel>
        ) : (
          <UpgradeCard active={s.active} currency={s.currency} unit={unit} online={online} />
        )}
      </div>
    </div>
  );
}
