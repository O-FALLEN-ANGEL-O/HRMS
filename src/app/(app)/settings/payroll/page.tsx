import { getDb, schema } from "@/db/client";
import { requireUser } from "@/lib/auth";
import { getFmt, getOrg } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { presetFor } from "@/lib/payroll/presets";
import type { PayrollRules } from "@/lib/payroll/engine";
import { country as countryInfo } from "@/lib/countries";
import { RulesEditor } from "./editor";

export const metadata = { title: "Payroll rules" };

export default async function PayrollSettings({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  await requireUser();
  const db = await getDb();
  const [org, t, fmt, rows, sp] = await Promise.all([getOrg(), getT(), getFmt(), db.select().from(schema.payrollRules), searchParams]);
  const countries = [...new Set(org.offices.map((o) => o.country))];
  const country = sp.c && countries.includes(sp.c) ? sp.c : (countries[0] ?? org.country);
  const office = org.offices.find((o) => o.country === country);
  const row = rows.find((r) => r.country === country);
  const rules: PayrollRules = row ? JSON.parse(row.rules) : presetFor(country, office?.currency ?? org.currency);
  const preset = presetFor(country, office?.currency ?? org.currency);
  return (
    <div className="space-y-4">
      <nav className="flex flex-wrap gap-2" aria-label={t("Country")}>
        {countries.map((c) => (
          <a
            key={c}
            href={`?c=${c}`}
            className={`rounded-full border px-3 py-1 text-sm ${c === country ? "border-ink bg-ink text-paper" : "border-line bg-surface text-ink-2"}`}
            aria-current={c === country ? "page" : undefined}
          >
            {countryInfo(c).flag} {t(countryInfo(c).name)}
          </a>
        ))}
      </nav>
      <RulesEditor
        key={country}
        country={country}
        rules={rules}
        isPreset={JSON.stringify(rules) === JSON.stringify(preset)}
        updatedAt={row?.updatedAt ? fmt.dateTime(row.updatedAt) : null}
      />
    </div>
  );
}
