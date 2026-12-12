import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getOrg } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { Panel } from "@/components/ui";
import { COUNTRIES, timezoneOptions } from "@/lib/countries";
import { LANGUAGES } from "@/lib/i18n/core";
import { CompanyData, CompanyForm, FxForm } from "./client";

export const metadata = { title: "Settings" };

export default async function CompanySettings() {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/settings/time-off");
  const [org, t] = await Promise.all([getOrg(), getT()]);
  const foreign = org.currencies.filter((c) => c !== org.currency);
  const locales = [...new Set([org.locale, ...COUNTRIES.map((c) => c.locale)])].sort();
  return (
    <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
      <Panel title={t("Company")}>
        <CompanyForm
          org={{
            name: org.name,
            currency: org.currency,
            timezone: org.timezone,
            locale: org.locale,
            language: org.language,
            weekStart: org.weekStart,
            shifts: !!org.flags.shifts,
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
      <Panel title={t("Your data")}>
        <CompanyData name={org.name} isDemo={org.isDemo} />
      </Panel>
    </div>
  );
}
