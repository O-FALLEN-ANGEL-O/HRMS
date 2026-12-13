import Link from "@/components/link";
import { redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { Check } from "lucide-react";
import { getDb, schema } from "@/db/client";
import { requireUser } from "@/lib/auth";
import { getOrg } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { COMPANY_SIZES, INDUSTRIES } from "@/lib/company-presets";
import { COUNTRIES, country as countryInfo, timezoneOptions, weekendLabel } from "@/lib/countries";
import { LANGUAGES } from "@/lib/i18n/core";
import { Button, Panel } from "@/components/ui";
import { cn } from "@/lib/utils";
import { OfficeForm } from "../settings/client";
import { BasicsForm, FinishButton, ImportPeople, NextButton, TeamsForm } from "./client";

export const metadata = { title: "Set up your company" };

export default async function SetupPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/home");
  const db = await getDb();
  const [org, t, sp, teams, headcount] = await Promise.all([
    getOrg(),
    getT(),
    searchParams,
    db.select().from(schema.departments).orderBy(schema.departments.name),
    db.$count(schema.employees, sql`${schema.employees.status} != 'exited'`),
  ]);
  const step = Math.min(5, Math.max(1, Number(sp.step ?? org.setupStep ?? 1) || 1));
  const steps = [t("Company"), t("Offices"), t("Teams"), t("People"), t("Done")];
  const countries = COUNTRIES.map((c) => ({ code: c.code, name: c.name, flag: c.flag, currency: c.currency, timezone: c.timezone, weekend: c.weekend }));

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-3xl">{t("Set up {company}", { company: org.name })}</h1>
      <p className="text-ink-2 mt-1">{t("Five short steps. You can change everything later in Settings.")}</p>
      <ol className="mt-6 mb-6 flex flex-wrap gap-2" aria-label={t("Steps")}>
        {steps.map((s, i) => (
          <li key={s}>
            <Link
              href={`?step=${i + 1}`}
              aria-current={step === i + 1 ? "step" : undefined}
              className={cn(
                "flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm",
                step === i + 1 ? "border-ink bg-ink text-paper" : i + 1 < step ? "border-line bg-surface" : "border-line text-ink-3",
              )}
            >
              <span className="tabular grid size-5 place-items-center rounded-full text-xs">
                {i + 1 < step ? <Check className="size-3.5" aria-hidden /> : i + 1}
              </span>
              {s}
            </Link>
          </li>
        ))}
      </ol>

      {step === 1 ? (
        <Panel title={t("About your company")}>
          <BasicsForm
            org={{
              name: org.name,
              industry: org.industry,
              size: org.size,
              language: org.language,
              shifts: !!org.flags.shifts,
              documents: org.flags.documents !== false,
            }}
            industries={Object.entries(INDUSTRIES).map(([k, v]) => ({ key: k, label: v.label }))}
            sizes={[...COMPANY_SIZES]}
            languages={LANGUAGES.map((l) => ({ code: l.code, name: l.native }))}
          />
        </Panel>
      ) : null}

      {step === 2 ? (
        <Panel
          title={t("Where do people work?")}
          action={<OfficeForm countries={countries} timezones={timezoneOptions()} currencies={[...new Set(COUNTRIES.map((c) => c.currency))].sort()} />}
          bodyClassName="p-0"
        >
          <p className="text-ink-2 border-line border-b px-5 py-3 text-sm">
            {t(
              "Each office sets its people's currency, time zone, weekend, public holidays, leave types and payroll rules. Add one for every country you hire in.",
            )}
          </p>
          <ul className="divide-line divide-y">
            {org.offices.map((o) => {
              const c = countryInfo(o.country);
              return (
                <li key={o.id} className="flex items-center gap-3 px-5 py-3">
                  <span className="text-2xl" aria-hidden>
                    {c.flag}
                  </span>
                  <span className="flex-1">
                    <span className="block font-medium">{o.name}</span>
                    <span className="text-ink-3 text-xs">
                      {o.currency} · {o.timezone} · {t("Weekend")}: {weekendLabel(o.weekendDays)}
                    </span>
                  </span>
                  <OfficeForm
                    countries={countries}
                    timezones={timezoneOptions()}
                    currencies={[...new Set(COUNTRIES.map((c) => c.currency))].sort()}
                    office={{
                      id: o.id,
                      name: o.name,
                      city: o.city,
                      country: o.country,
                      timezone: o.timezone,
                      currency: o.currency,
                      weekend: o.weekendDays,
                      isHq: o.isHq,
                    }}
                  />
                </li>
              );
            })}
          </ul>
          <div className="border-line flex justify-end border-t px-5 py-3">
            <NextButton step={3} />
          </div>
        </Panel>
      ) : null}

      {step === 3 ? (
        <Panel title={t("Teams")}>
          <div className="mb-4 flex flex-wrap gap-2">
            {teams.map((d) => (
              <span key={d.id} className="border-line bg-surface rounded-full border px-3 py-1 text-sm">
                {d.name}
              </span>
            ))}
          </div>
          <TeamsForm />
          <div className="mt-4 flex justify-end">
            <NextButton step={4} />
          </div>
        </Panel>
      ) : null}

      {step === 4 ? (
        <Panel title={t("Bring in your people")}>
          <ImportPeople offices={org.offices.map((o) => o.city)} />
          <div className="border-line mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <p className="text-ink-3 text-sm">
              {t("Or add people one at a time from")}{" "}
              <Link className="link" href="/people?add=1">
                {t("People")}
              </Link>
              .
            </p>
            <NextButton step={5} />
          </div>
        </Panel>
      ) : null}

      {step === 5 ? (
        <Panel title={t("You're ready")}>
          <ul className="space-y-2 text-sm">
            <li>
              ✓ {t.plural(org.offices.length, "{n} office", "{n} offices")} · {org.countries.map((c) => countryInfo(c).flag).join(" ")}
            </li>
            <li>✓ {t.plural(teams.length, "{n} team", "{n} teams")}</li>
            <li>✓ {t.plural(headcount, "{n} person", "{n} people")}</li>
          </ul>
          <p className="text-ink-2 mt-4 text-sm">
            {t("Next: check your leave types and holidays, review payroll rules for each country, and send everyone their invite links.")}
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href="/settings/time-off">{t("Leave & holidays")}</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/settings/payroll">{t("Payroll rules")}</Link>
            </Button>
            <FinishButton />
          </div>
        </Panel>
      ) : null}
    </div>
  );
}
