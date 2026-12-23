import { ExportButton } from "@/components/export-button";
import { and, desc, eq, gte, inArray, lte, ne } from "drizzle-orm";
import { Suspense } from "react";
import { getDb, schema } from "@/db/client";
import { requireUser, isPeopleTeam } from "@/lib/auth";
import { holidayScope, leaveBalances, leaveTypesFor } from "@/lib/queries";
import { getFmt } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { PageHeader, Panel } from "@/components/ui";
import { addDays, startOfWeek } from "@/lib/utils";
import { ApplyLeave, Balances, MyRequests, TeamCalendar, ClaimCompOff } from "./client";

export const metadata = { title: "Time off" };

/** Shifts a YYYY-MM month by n months. */
function shiftMonth(month: string, n: number) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

export default async function TimeOffPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const user = await requireUser();
  const db = await getDb();
  const [fmt, t, sp] = await Promise.all([getFmt(), getT(), searchParams]);
  const today = fmt.today();
  const year = today.slice(0, 4);
  const thisMonth = today.slice(0, 7);
  // Any month from 5 years back to 2 years ahead; anything else shows this month.
  const asked = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month ?? "") ? sp.month! : thisMonth;
  const month = asked >= shiftMonth(thisMonth, -60) && asked <= shiftMonth(thisMonth, 24) ? asked : thisMonth;
  const monthStart = `${month}-01`;
  const monthEnd = addDays(`${shiftMonth(month, 1)}-01`, -1);
  const calStart = startOfWeek(monthStart, fmt.cfg.weekStart);
  // Whole weeks until the month's last day is shown: 5 or 6 rows.
  const weeks = Math.ceil((Math.round((Date.parse(monthEnd) - Date.parse(calStart)) / 86_400_000) + 1) / 7);
  const calEnd = addDays(calStart, weeks * 7 - 1);

  // Calendar scope: People team sees everyone, managers their reports, others their department.
  const scope = isPeopleTeam(user)
    ? ne(schema.employees.status, "exited")
    : user.reportCount > 0
      ? eq(schema.employees.managerId, user.id)
      : eq(schema.employees.departmentId, user.departmentId ?? "");

  const [balances, types, mine, teamLeave, holidays] = await Promise.all([
    leaveBalances(user.id, year, user.office?.country),
    leaveTypesFor(user.office?.country),
    db
      .select({ r: schema.leaveRequests, type: schema.leaveTypes.name, hue: schema.leaveTypes.hue, approver: schema.employees.name })
      .from(schema.leaveRequests)
      .innerJoin(schema.leaveTypes, eq(schema.leaveRequests.leaveTypeId, schema.leaveTypes.id))
      .leftJoin(schema.employees, eq(schema.leaveRequests.approverId, schema.employees.id))
      .where(eq(schema.leaveRequests.employeeId, user.id))
      .orderBy(desc(schema.leaveRequests.startDate)),
    db
      .select({
        id: schema.leaveRequests.id,
        employeeId: schema.leaveRequests.employeeId,
        name: schema.employees.name,
        hue: schema.employees.hue,
        start: schema.leaveRequests.startDate,
        end: schema.leaveRequests.endDate,
        status: schema.leaveRequests.status,
        type: schema.leaveTypes.code,
      })
      .from(schema.leaveRequests)
      .innerJoin(schema.employees, eq(schema.leaveRequests.employeeId, schema.employees.id))
      .innerJoin(schema.leaveTypes, eq(schema.leaveRequests.leaveTypeId, schema.leaveTypes.id))
      .where(
        and(
          scope,
          inArray(schema.leaveRequests.status, ["approved", "pending"]),
          lte(schema.leaveRequests.startDate, calEnd),
          gte(schema.leaveRequests.endDate, calStart),
        ),
      ),
    db
      .select()
      .from(schema.holidays)
      .where(
        and(
          holidayScope(user.office),
          gte(schema.holidays.date, calStart < today ? calStart : today),
          lte(schema.holidays.date, calEnd > addDays(today, 365) ? calEnd : addDays(today, 365)),
        ),
      )
      .orderBy(schema.holidays.date),
  ]);

  return (
    <>
      <PageHeader
        title={t("Time off")}
        description={t("Your balances for this year, your requests, and who's away.")}
        actions={
          <Suspense>
            {isPeopleTeam(user) || user.reportCount > 0 ? <ExportButton href={`/api/csv/leave?month=${month}`} label={t("Export CSV")} /> : null}
            <ClaimCompOff today={today} />
            <ApplyLeave
              types={types.map((x) => ({
                id: x.id,
                name: x.name,
                code: x.code,
                paid: x.paid,
                quota: balances.find((b) => b.id === x.id)?.entitled ?? x.annualQuota,
                creditOnly: x.creditOnly,
              }))}
              balances={balances.map((b) => ({ id: b.id, remaining: b.remaining }))}
              today={today}
              holidays={holidays.filter((h) => !h.optional).map((h) => h.date)}
            />
          </Suspense>
        }
      />
      <div className="space-y-6">
        <Balances
          balances={balances.map((b) => ({
            id: b.id,
            name: b.name,
            code: b.code,
            paid: b.paid,
            quota: b.entitled,
            used: b.used,
            pending: b.pending,
            remaining: b.remaining,
            hue: b.hue,
          }))}
        />
        <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
          <Panel
            title={
              isPeopleTeam(user)
                ? t("Who's away")
                : user.reportCount > 0
                  ? t("Your team's calendar")
                  : t("{team} calendar", { team: user.departmentName ?? t("Team") })
            }
            bodyClassName="p-3 sm:p-5"
          >
            <TeamCalendar
              key={month}
              start={calStart}
              weeks={weeks}
              month={month}
              prevHref={`/time-off?month=${shiftMonth(month, -1)}`}
              nextHref={`/time-off?month=${shiftMonth(month, 1)}`}
              canPrev={shiftMonth(month, -1) >= shiftMonth(thisMonth, -60)}
              canNext={shiftMonth(month, 1) <= shiftMonth(thisMonth, 24)}
              isThisMonth={month === thisMonth}
              today={today}
              leave={teamLeave}
              holidays={holidays.filter((h) => !h.optional).map((h) => ({ date: h.date, name: h.name }))}
              meId={user.id}
            />
          </Panel>
          <div className="space-y-6">
            <Panel title={t("Your requests")} bodyClassName="p-0">
              <MyRequests
                rows={mine.map((m) => ({
                  id: m.r.id,
                  type: m.type,
                  hue: m.hue,
                  start: m.r.startDate,
                  end: m.r.endDate,
                  days: m.r.days,
                  status: m.r.status,
                  reason: m.r.reason,
                  approver: m.approver,
                  note: m.r.decisionNote,
                }))}
                today={today}
              />
            </Panel>
            <Panel title={t("Holidays ahead")} bodyClassName="p-0">
              <ul className="divide-line divide-y text-sm">
                {holidays
                  .filter((h) => h.date >= today)
                  .slice(0, 6)
                  .map((h) => (
                    <li key={h.id} className="flex justify-between gap-3 px-5 py-2.5">
                      <span>
                        {t(h.name)}
                        {h.optional ? <span className="text-ink-3 ms-2 text-xs">{t("optional")}</span> : null}
                      </span>
                      <span className="text-ink-2 tabular">{fmt.date(h.date, { weekday: "short", day: "numeric", month: "short" })}</span>
                    </li>
                  ))}
              </ul>
            </Panel>
          </div>
        </div>
      </div>
    </>
  );
}
