import type { Metadata } from "next";
import { Check } from "lucide-react";
import Link from "@/components/link";
import { Button } from "@/components/ui-base";
import { PublicShell } from "@/components/public-shell";
import { getT } from "@/lib/i18n/server";
import { FREE_LIMIT, GST_PCT, PRICE, TRIAL_DAYS } from "@/lib/plans";
import { PRICING_FAQ } from "@/lib/site-facts";
import { Calculator } from "./calculator";

export const metadata: Metadata = {
  title: "Pricing",
  description: `HR+ is free for up to ${FREE_LIMIT} people. Growth is ₹${PRICE.INR} per person a month in India ($${PRICE.USD} elsewhere), with every feature and a ${TRIAL_DAYS}-day free trial.`,
  alternates: { canonical: "/pricing" },
};

export default async function PricingPage() {
  const t = await getT();
  const plans = [
    {
      name: t("Free"),
      price: "₹0",
      per: t("for up to {n} people", { n: FREE_LIMIT }),
      lead: t("For a small team getting organised."),
      points: [
        t("Every HR+ feature"),
        t("Up to {n} active people", { n: FREE_LIMIT }),
        t("Payroll for India, UK, US, UAE and Singapore"),
        t("Help centre and email support"),
      ],
      cta: { href: "/signup", label: t("Start free") },
    },
    {
      name: t("Growth"),
      price: `₹${PRICE.INR}`,
      per: t("per person a month, + {gst}% GST · ${usd} outside India", { gst: GST_PCT, usd: PRICE.USD }),
      lead: t("For growing companies. {n}-day free trial, no card needed.", { n: TRIAL_DAYS }),
      points: [
        t("Everything in Free"),
        t("Unlimited people, priced by who's active"),
        t("Yearly billing: 2 months free"),
        t("GST invoices, UPI, cards and net banking via Razorpay"),
        t("Priority email support, reply within one working day"),
      ],
      cta: { href: "/signup", label: t("Start the free trial") },
      featured: true,
    },
    {
      name: t("Enterprise"),
      price: t("Let's talk"),
      per: t("from 200 people"),
      lead: t("For larger companies with procurement needs."),
      points: [
        t("Everything in Growth"),
        t("Data processing agreement"),
        t("Invoice and bank transfer billing"),
        t("Help moving your data in"),
        t("Payroll rules reviewed with you"),
      ],
      cta: { href: "/support?topic=enterprise", label: t("Contact us") },
    },
  ];
  return (
    <PublicShell current="/pricing">
      <section className="mx-auto max-w-3xl pt-8 pb-12 text-center">
        <h1 className="text-4xl sm:text-5xl">{t("Free for small teams. Fair when you grow.")}</h1>
        <p className="text-ink-2 mx-auto mt-4 max-w-xl text-lg">
          {t("Pay for the people who actually work with you. Former employees, candidates and the demo don't count.")}
        </p>
      </section>
      <section className="grid gap-5 lg:grid-cols-3" aria-label={t("Plans")}>
        {plans.map((p) => (
          <article
            key={p.name}
            className={`border-line bg-surface flex flex-col rounded-[16px] border p-6 ${p.featured ? "ring-ink shadow-[var(--shadow)] ring-2" : ""}`}
          >
            <h2 className="text-xl">{p.name}</h2>
            <p className="text-ink-2 mt-1 text-sm">{p.lead}</p>
            <p className="mt-5">
              <span className="font-display text-4xl font-semibold">{p.price}</span>
            </p>
            <p className="text-ink-3 mt-1 text-sm">{p.per}</p>
            <ul className="mt-5 flex-1 space-y-2 text-sm">
              {p.points.map((x) => (
                <li key={x} className="flex gap-2">
                  <Check className="text-teal mt-0.5 size-4 shrink-0" aria-hidden />
                  {x}
                </li>
              ))}
            </ul>
            <Button asChild variant={p.featured ? "accent" : "outline"} className="mt-6 w-full">
              <Link href={p.cta.href}>{p.cta.label}</Link>
            </Button>
          </article>
        ))}
      </section>

      <section className="mx-auto mt-16 max-w-3xl">
        <h2 className="text-2xl">{t("What would we pay?")}</h2>
        <p className="text-ink-2 mt-2">{t("Move the slider to your headcount.")}</p>
        <Calculator />
      </section>

      <section className="mx-auto mt-16 max-w-3xl" aria-labelledby="pricing-faq">
        <h2 id="pricing-faq" className="text-2xl">
          {t("Pricing questions")}
        </h2>
        <div className="divide-line border-line mt-4 divide-y border-y">
          {PRICING_FAQ.map((f) => (
            <details key={f.q} className="group py-4">
              <summary className="cursor-pointer list-none font-medium">
                <h3 className="inline text-base">{t(f.q)}</h3>
              </summary>
              <p className="text-ink-2 mt-2">{t(f.a)}</p>
            </details>
          ))}
        </div>
        <p className="text-ink-3 mt-4 text-sm">
          {t("Prices exclude GST, which is added at checkout for Indian companies.")}{" "}
          <Link className="link" href="/refunds">
            {t("Refund policy")}
          </Link>{" "}
          ·{" "}
          <Link className="link" href="/terms">
            {t("Terms")}
          </Link>
        </p>
      </section>
    </PublicShell>
  );
}
