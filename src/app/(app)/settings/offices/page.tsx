import { redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { getDb, schema } from "@/db/client";
import { getOrg } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { Panel, Pill } from "@/components/ui";
import { COUNTRIES, country as countryInfo, timezoneOptions, weekendLabel } from "@/lib/countries";
import { DeleteOffice, OfficeForm } from "../client";

export const metadata = { title: "Offices" };

export default async function OfficesSettings() {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/settings/time-off");
  const db = await getDb();
  const [org, t, counts] = await Promise.all([
    getOrg(),
    getT(),
    db
      .select({ officeId: schema.employees.officeId, n: sql<number>`count(*)` })
      .from(schema.employees)
      .where(sql`${schema.employees.status} != 'exited'`)
      .groupBy(schema.employees.officeId),
  ]);
  const countries = COUNTRIES.map((c) => ({ code: c.code, name: c.name, flag: c.flag, currency: c.currency, timezone: c.timezone, weekend: c.weekend }));
  const props = { countries, timezones: timezoneOptions(), currencies: [...new Set(COUNTRIES.map((c) => c.currency))].sort() };
  return (
    <Panel title={t("Offices")} bodyClassName="p-0" action={<OfficeForm {...props} />}>
      <ul className="divide-line divide-y">
        {org.offices.map((o) => {
          const c = countryInfo(o.country);
          const n = counts.find((x) => x.officeId === o.id)?.n ?? 0;
          return (
            <li key={o.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
              <span className="text-2xl" aria-hidden>
                {c.flag}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {o.name} {o.isHq ? <Pill t="info">{t("Headquarters")}</Pill> : null}
                </p>
                <p className="text-ink-2 text-sm">
                  {o.city}, {t(c.name)} · {o.currency} · {o.timezone} · {t("Weekend")}: {weekendLabel(o.weekendDays)}
                </p>
              </div>
              <span className="text-ink-3 text-sm">{t.plural(Number(n), "{n} person", "{n} people")}</span>
              <OfficeForm
                {...props}
                office={{
                  id: o.id,
                  name: o.name,
                  city: o.city,
                  country: o.country,
                  timezone: o.timezone,
                  currency: o.currency,
                  weekend: o.weekendDays,
                  isHq: o.isHq,
                  lat: o.lat,
                  lng: o.lng,
                  radiusM: o.radiusM,
                  requireSelfie: o.requireSelfie,
                }}
              />
              {!o.isHq && Number(n) === 0 ? <DeleteOffice id={o.id} /> : null}
            </li>
          );
        })}
      </ul>
      <p className="text-ink-3 border-line border-t px-5 py-3 text-xs">
        {t("Adding an office in a new country also adds that country's leave types, public holidays and payroll rules. You can change all of them.")}
      </p>
    </Panel>
  );
}
