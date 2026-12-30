import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getOrg } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { Panel } from "@/components/ui";
import { COUNTRIES, timezoneOptions } from "@/lib/countries";
import { LANGUAGES } from "@/lib/i18n/core";
import { CompanyData, CompanyForm, FxForm, PayPrivacyForm } from "./client";
import { eq, ne } from "drizzle-orm";
import { getDb, schema } from "@/db/client";

export const metadata = { title: "Settings" };

export default async function CompanySettings() {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/settings/time-off");
  const [org, t, db] = await Promise.all([getOrg(), getT(), getDb()]);
  // Read fresh, not from the settings cache, so the form never opens on an old version.
  const row = await db.query.orgSettings.findFirst({ columns: { version: true }, where: eq(schema.orgSettings.id, "org") });
  const people = await db
    .select({ name: schema.employees.name, role: schema.employees.role, comp: schema.employees.compAccess, conf: schema.employees.payConfidential })
    .from(schema.employees)
    .where(ne(schema.employees.status, "exited"));
  const comp = people.filter((p) => p.role === "hr" && p.comp);
  const confidential = people.filter((p) => p.conf);
  const foreign = org.currencies.filter((c) => c !== org.currency);
  const locales = [...new Set([org.locale, ...COUNTRIES.map((c) => c.locale)])].sort();
  return (
    <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
      <Panel title={t("Company")}>
        <CompanyForm
          org={{
            version: row?.version ?? 1,
            name: org.name,
            currency: org.currency,
            timezone: org.timezone,
            locale: org.locale,
            language: org.language,
            weekStart: org.weekStart,
            shifts: !!org.flags.shifts,
            timesheets: org.flags.timesheets !== false,
            learning: org.flags.learning !== false,
            documents: org.flags.documents !== false,
          }}
          currencies={[...new Set(COUNTRIES.map((c) => c.currency))].sort()}
          timezones={timezoneOptions()}
          locales={locales}
          languages={LANGUAGES.map((l) => ({ code: l.code, name: l.native }))}
        />
      </Panel>
      <Panel title={t("Exchange rates")}>
        {foreign.length ? (
          <FxForm base={org.currency} currencies={foreign} rates={org.fx} />
        ) : (
          <p className="text-ink-2 text-sm">
            {t("All your offices use {currency}. Add an office in another country to set exchange rates.", { currency: org.currency })}
          </p>
        )}
      </Panel>
      <Panel title={t("Pay privacy")}>
        <div className="space-y-4">
          <p className="text-ink-2 text-sm">
            {t("Everyone sees their own pay. Admins see everyone's. HR see pay only with compensation access, which you give on their profile.")}
          </p>
          <PayPrivacyForm view={org.managerPayView} />
          <div className="text-sm">
            <h3 className="text-ink-2 mb-1.5 text-xs font-medium">{t("HR with compensation access")}</h3>
            <p>{comp.length ? comp.map((p) => p.name).join(", ") : t("Nobody yet")}</p>
            <h3 className="text-ink-2 mt-3 mb-1.5 text-xs font-medium">{t("Confidential pay")}</h3>
            <p>{confidential.length ? confidential.map((p) => p.name).join(", ") : t("Nobody yet")}</p>
            <p className="text-ink-3 mt-3 text-xs">{t("Who opened whose pay is in Activity, under Pay.")}</p>
          </div>
        </div>
      </Panel>
      <Panel title={t("Your data")}>
        <CompanyData name={org.name} isDemo={org.isDemo} />
      </Panel>
    </div>
  );
}
