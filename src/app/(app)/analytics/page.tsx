import { getFmt, getOrg } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { requireRole, canSeeAnalytics, hasCompAccess, isPeopleTeam } from "@/lib/auth";
import { payAccess } from "@/lib/pay-access";
import { holidayDates } from "@/lib/queries";
import { computePayslip, type PayrollRules } from "@/lib/payroll/engine";
import { presetFor } from "@/lib/payroll/presets";
import { toBase } from "@/lib/format";
import { country as countryInfo } from "@/lib/countries";
import { PageHeader } from "@/components/ui";
import { addDays, daysBetween, isWeekend, safeJson } from "@/lib/utils";
import { Charts } from "./charts";

export const metadata = { title: "Analytics" };

export default async function AnalyticsPage() {
  const user = await requireRole(canSeeAnalytics);
  const t = await getT();
  const fmt = await getFmt();
  const db = await getDb();
  const org = await getOrg();
  const today = fmt.today();
  const company = isPeopleTeam(user);

  const allPeople = await db
    .select({ e: schema.employees, dept: schema.departments.name, country: schema.offices.country })
    .from(schema.employees)
    .leftJoin(schema.departments, eq(schema.employees.departmentId, schema.departments.id))
    .leftJoin(schema.offices, eq(schema.employees.officeId, schema.offices.id));
  // Managers see their own team (direct reports plus themselves).
  const people = company ? allPeople : allPeople.filter((p) => p.e.managerId === user.id || p.e.id === user.id);
  const ids = people.map((p) => p.e.id);
  const current = people.filter((p) => p.e.status !== "exited" && p.e.joinedOn <= today);

  // Headcount at the end of each of the last 12 months.
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - (11 - i) + 1);
    d.setUTCDate(0);
    const end = d.toISOString().slice(0, 10);
    return end > today ? today : end;
  });
  const headcount = months.map((end) => ({
    label: fmt.date(end, { month: "short" }),
    value: people.filter((p) => p.e.joinedOn <= end && (!p.e.exitOn || p.e.exitOn > end || p.e.status !== "exited")).length,
  }));

  const byDept = [...new Set(current.map((p) => p.dept ?? t("Unassigned")))]
    .map((d) => ({ label: d, value: current.filter((p) => (p.dept ?? t("Unassigned")) === d).length }))
    .sort((a, b) => b.value - a.value);
  const byCountry = [...new Set(current.map((p) => p.country ?? org.country))]
    .map((c) => ({ label: `${countryInfo(c).flag} ${t(countryInfo(c).name)}`, value: current.filter((p) => (p.country ?? org.country) === c).length }))
    .sort((a, b) => b.value - a.value);

  // Attendance: share of expected people clocked in, last 20 working days.
  const hol = await holidayDates(user.office);
  const days: string[] = [];
  for (let d = addDays(today, -1); days.length < 20; d = addDays(d, -1)) if (!isWeekend(d, fmt.cfg.weekend) && !hol.includes(d)) days.unshift(d);
  const [att, leave, structures, enps, ruleRows] = await Promise.all([
    ids.length
      ? db
          .select({ date: schema.attendance.date, n: sql<number>`count(*)` })
          .from(schema.attendance)
          .where(and(gte(schema.attendance.date, days[0]!), inArray(schema.attendance.employeeId, ids)))
          .groupBy(schema.attendance.date)
      : [],
    ids.length
      ? db
          .select({
            code: schema.leaveTypes.name,
            start: schema.leaveRequests.startDate,
            end: schema.leaveRequests.endDate,
            days: schema.leaveRequests.days,
            employeeId: schema.leaveRequests.employeeId,
          })
          .from(schema.leaveRequests)
          .innerJoin(schema.leaveTypes, eq(schema.leaveRequests.leaveTypeId, schema.leaveTypes.id))
          .where(and(eq(schema.leaveRequests.status, "approved"), inArray(schema.leaveRequests.employeeId, ids)))
      : [],
    db.select().from(schema.salaryStructures),
    db
      .select({ s: schema.surveyResponses.score })
      .from(schema.surveyResponses)
      .innerJoin(schema.surveys, eq(schema.surveyResponses.surveyId, schema.surveys.id))
      .where(and(eq(schema.surveys.kind, "enps"), eq(schema.surveys.status, "open"))),
    db.select().from(schema.payrollRules),
  ]);
  const rulesByCountry = new Map(ruleRows.map((r) => [r.country, JSON.parse(r.rules) as PayrollRules]));
  const attendance = days.map((d) => {
    const expected = current.filter((p) => p.e.joinedOn <= d).length - leave.filter((l) => l.start <= d && l.end >= d).length;
    const n = att.find((a) => a.date === d)?.n ?? 0;
    return {
      label: fmt.date(d, { day: "numeric", month: "short" }),
      value: expected ? Math.round((Math.min(n, expected) / expected) * 100) : 0,
    };
  });
  const leaveByType = [...new Set(leave.map((l) => l.code))]
    .map((code) => ({ label: t(code), value: leave.filter((l) => l.code === code && l.start.startsWith(today.slice(0, 4))).reduce((a, l) => a + l.days, 0) }))
    .sort((a, b) => b.value - a.value);

  const exitsLastYear = people.filter((p) => p.e.exitOn && p.e.exitOn <= today && p.e.exitOn > addDays(today, -365)).length;
  const avgHeadcount = headcount.reduce((a, h) => a + h.value, 0) / headcount.length;
  const avgTenure = current.length ? current.reduce((a, p) => a + Math.max(0, daysBetween(p.e.joinedOn, today)), 0) / current.length / 365 : 0;
  // Monthly cost to the company (pay plus employer contributions), converted to the reporting currency.
  const monthlyCost = current.reduce((a, p) => {
    const s = structures.find((x) => x.employeeId === p.e.id);
    if (!s) return a;
    const country = p.country ?? org.country;
    const rules = rulesByCountry.get(country) ?? presetFor(country, s.currency);
    const slip = computePayslip(rules, { annualPay: s.annualPay, daysInPeriod: 30, options: safeJson(s.options, {}) });
    return a + toBase(slip.employerCost, s.currency, org.currency, org.fx);
  }, 0);
  // A small team's total can give away one person's pay, so managers only
  // see it for teams of four or more, and HR only with compensation access.
  const access = await payAccess(user);
  const showCost = company ? hasCompAccess(user) : current.length >= 4 && current.every((p) => access.canSee(p.e.id));
  const prom = enps.filter((r) => r.s >= 9).length;
  const det = enps.filter((r) => r.s <= 6).length;

  return (
    <>
      <PageHeader
        title={t("Analytics")}
        description={company ? t("Company-wide people numbers, refreshed every time you open this page.") : t("Numbers for you and your direct reports.")}
      />
      <Charts
        tiles={[
          {
            label: t("Headcount"),
            value: String(current.length),
            sub: t("{a} joining, {b} leaving", {
              a: current.filter((p) => p.e.status === "onboarding").length,
              b: current.filter((p) => p.e.status === "offboarding").length,
            }),
          },
          {
            label: t("Attrition, last 12 months"),
            value: `${avgHeadcount ? Math.round((exitsLastYear / avgHeadcount) * 1000) / 10 : 0}%`,
            sub: t.plural(exitsLastYear, "{n} exit", "{n} exits"),
          },
          { label: t("Average tenure"), value: t("{n} yrs", { n: avgTenure.toFixed(1) }), sub: t("current employees") },
          ...(showCost
            ? [
                {
                  label: t("Monthly payroll cost"),
                  value: fmt.moneyCompact(monthlyCost, org.currency),
                  sub: t("in {currency}, incl. employer contributions", { currency: org.currency }),
                },
              ]
            : []),
          ...(company
            ? [
                {
                  label: "eNPS",
                  value: enps.length ? `${Math.round(((prom - det) / enps.length) * 100)}` : "—",
                  sub: t.plural(enps.length, "{n} response", "{n} responses"),
                },
              ]
            : []),
        ]}
        headcount={headcount}
        byDept={byDept}
        byCountry={byCountry}
        attendance={attendance}
        leaveByType={leaveByType}
        company={company}
      />
    </>
  );
}
