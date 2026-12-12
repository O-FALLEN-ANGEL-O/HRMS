import { asc } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { requireUser } from "@/lib/auth";
import { getFmt, getOrg } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { Panel } from "@/components/ui";
import { country as countryInfo } from "@/lib/countries";
import { DeleteButton, HolidayForm, LeaveTypeForm } from "../client";
import { deleteHoliday, deleteLeaveType } from "@/app/actions/settings";

export const metadata = { title: "Leave & holidays" };

export default async function TimeOffSettings({ searchParams }: { searchParams: Promise<{ scope?: string }> }) {
  await requireUser();
  const db = await getDb();
  const [org, t, fmt, types, holidays, sp] = await Promise.all([
    getOrg(),
    getT(),
    getFmt(),
    db.select().from(schema.leaveTypes).orderBy(asc(schema.leaveTypes.country), asc(schema.leaveTypes.name)),
    db.select().from(schema.holidays).orderBy(schema.holidays.date),
    searchParams,
  ]);
  const year = fmt.today().slice(0, 4);
  const scopes = [
    ...org.countries
      .filter((c) => org.offices.some((o) => o.country === c))
      .map((c) => ({ value: `country:${c}`, label: `${countryInfo(c).flag} ${t(countryInfo(c).name)}` })),
    ...org.offices.map((o) => ({ value: `office:${o.id}`, label: `${t("Only")} ${o.name}` })),
  ];
  const filter = sp.scope && org.countries.includes(sp.scope) ? sp.scope : null;
  const shown = holidays.filter((h) => h.date >= `${year}-01-01` && (!filter || h.country === filter));
  const countryList = org.countries.filter((c) => org.offices.some((o) => o.country === c));
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_1.1fr]">
      <Panel title={t("Leave types")} bodyClassName="p-0" action={<LeaveTypeForm countries={countryList} />}>
        <table className="w-full text-sm">
          <tbody className="divide-line divide-y">
            {types.map((lt) => (
              <tr key={lt.id}>
                <td className="px-5 py-2.5">
                  <span className="me-2 inline-block size-2 rounded-full" style={{ background: `oklch(0.62 0.12 ${lt.hue})` }} aria-hidden />
                  {t(lt.name)} <span className="text-ink-3 text-xs">{lt.code}</span>
                </td>
                <td className="text-ink-2 px-3 py-2.5">{lt.country ? `${countryInfo(lt.country).flag} ${lt.country}` : t("All countries")}</td>
                <td className="text-ink-2 tabular px-3 py-2.5 text-end">
                  {lt.creditOnly
                    ? t("Comp-off")
                    : lt.annualQuota
                      ? `${t("{n} days a year", { n: lt.annualQuota })}${lt.accrual === "monthly" ? ` · ${t("monthly")}` : ""}${lt.carryForwardMax ? ` · ${t("carry {n}", { n: lt.carryForwardMax })}` : ""}`
                      : lt.paid
                        ? t("Unlimited")
                        : t("Unpaid")}
                </td>
                <td className="px-3 py-2.5 text-end whitespace-nowrap">
                  <LeaveTypeForm countries={countryList} type={lt} />
                  <DeleteButton id={lt.id} action={deleteLeaveType} confirm={t("Delete this leave type?")} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <Panel title={t("Public holidays from {year}", { year })} bodyClassName="p-0" action={<HolidayForm scopes={scopes} today={fmt.today()} />}>
        {countryList.length > 1 ? (
          <div className="border-line flex flex-wrap gap-1.5 border-b px-5 py-2.5 text-sm">
            <a href="?" className={!filter ? "font-medium" : "text-ink-2"}>
              {t("All")}
            </a>
            {countryList.map((c) => (
              <a key={c} href={`?scope=${c}`} className={filter === c ? "font-medium" : "text-ink-2"}>
                · {countryInfo(c).flag} {c}
              </a>
            ))}
          </div>
        ) : null}
        <ul className="divide-line max-h-[520px] divide-y overflow-y-auto text-sm">
          {shown.map((h) => (
            <li key={h.id} className="flex items-center justify-between gap-3 px-5 py-2">
              <span className="min-w-0">
                {t(h.name)}
                {h.optional ? <span className="text-ink-3 ms-2 text-xs">{t("optional")}</span> : null}
                <span className="text-ink-3 block text-xs">
                  {h.country ? `${countryInfo(h.country).flag} ${h.country}` : t("Everywhere")}
                  {h.officeId ? ` · ${org.officeById.get(h.officeId)?.name ?? ""}` : ""}
                </span>
              </span>
              <span className="flex items-center gap-2">
                <span className="text-ink-2 tabular">{fmt.date(h.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</span>
                <DeleteButton id={h.id} action={deleteHoliday} confirm={t("Remove this holiday?")} />
              </span>
            </li>
          ))}
        </ul>
        <p className="text-ink-3 border-line border-t px-5 py-3 text-xs">
          {t("Holidays on lunar calendars move each year. Check the dates against your country's official list.")}
        </p>
      </Panel>
    </div>
  );
}
