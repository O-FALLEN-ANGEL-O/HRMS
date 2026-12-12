import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { requireRole, isPeopleTeam } from "@/lib/auth";
import { holidayDates, leaveBalances, pendingApprovals } from "@/lib/queries";
import { getFmt, getOrg } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui";
import { ApprovalsBoard, type ApprovalRow } from "./board";

export const metadata = { title: "Approvals" };

export default async function ApprovalsPage() {
  const user = await requireRole((u) => isPeopleTeam(u) || u.reportCount > 0);
  const db = await getDb();
  const [pending, fmt, t, org] = await Promise.all([pendingApprovals(user), getFmt(), getT(), getOrg()]);
  const officeOf = (id: string | null) => (id ? org.officeById.get(id) : undefined);
  const holidayCache = new Map<string, Promise<string[]>>();
  const holidaysAt = (officeId: string | null) => {
    const key = officeId ?? "-";
    if (!holidayCache.has(key)) holidayCache.set(key, holidayDates(officeOf(officeId) ?? null));
    return holidayCache.get(key)!;
  };
  const day = (d: string) => fmt.date(d, { weekday: "short", day: "numeric", month: "short" });

  // For each leave request, who on the same team (same manager) is already off then.
  const leaveRows: ApprovalRow[] = await Promise.all(
    pending.leave.map(async (a) => {
      const office = officeOf(a.officeId);
      const [teammates, balances, hol] = await Promise.all([
        a.managerId
          ? db
              .select({ name: schema.employees.name })
              .from(schema.leaveRequests)
              .innerJoin(schema.employees, eq(schema.leaveRequests.employeeId, schema.employees.id))
              .where(
                and(
                  eq(schema.employees.managerId, a.managerId),
                  inArray(schema.leaveRequests.status, ["approved", "pending"]),
                  lte(schema.leaveRequests.startDate, a.r.endDate),
                  gte(schema.leaveRequests.endDate, a.r.startDate),
                ),
              )
          : [],
        leaveBalances(a.r.employeeId, a.r.startDate.slice(0, 4), office?.country),
        holidaysAt(a.officeId),
      ]);
      const others = teammates.map((x) => x.name).filter((n) => n !== a.name);
      const bal = balances.find((b) => b.id === a.r.leaveTypeId);
      const holidaysInside = hol.filter((h) => h >= a.r.startDate && h <= a.r.endDate).length;
      return {
        id: a.r.id,
        kind: "leave" as const,
        name: a.name,
        hue: a.hue,
        title: a.title,
        place: office?.city ?? null,
        mine: a.managerId === user.id,
        headline: t("{n} day(s) of {type}", { n: a.r.days, type: t(a.type).toLowerCase() }),
        detail:
          `${day(a.r.startDate)}${a.r.endDate !== a.r.startDate ? ` – ${day(a.r.endDate)}` : ""}` +
          (holidaysInside ? `, ${t("includes {n} holiday(s)", { n: holidaysInside })}` : ""),
        reason: a.r.reason,
        createdAt: a.r.createdAt,
        context: [
          bal && bal.paid && bal.annualQuota > 0
            ? t("{n} of {total} {code} days available before this", { n: bal.remaining + a.r.days, total: bal.annualQuota, code: bal.code })
            : null,
          others.length ? `${t("Also off then:")} ${others.join(", ")}` : t("Nobody else on the team is off then"),
        ].filter(Boolean) as string[],
        warn: others.length >= 2,
      };
    }),
  );

  const regRows: ApprovalRow[] = pending.regularizations.map((a) => {
    const tz = officeOf(a.officeId)?.timezone ?? fmt.cfg.timeZone;
    return {
      id: a.r.id,
      kind: "regularization",
      name: a.name,
      hue: a.hue,
      title: a.title,
      place: officeOf(a.officeId)?.city ?? null,
      mine: a.managerId === user.id,
      headline: t("Attendance for {date}", { date: day(a.r.date) }),
      detail: `${fmt.time(a.r.checkIn, tz)} – ${fmt.time(a.r.checkOut, tz)} (${fmt.zoneName(tz)})`,
      reason: a.r.reason,
      createdAt: a.r.createdAt,
      context: [],
      warn: false,
    };
  });

  const expRows: ApprovalRow[] = pending.expenses.map((a) => ({
    id: a.r.id,
    kind: "expense",
    name: a.name,
    hue: a.hue,
    title: a.title,
    place: officeOf(a.officeId)?.city ?? null,
    mine: a.managerId === user.id,
    headline: t("{amount} for {category}", { amount: fmt.moneyExact(a.r.amount, a.r.currency), category: t(a.r.category) }),
    detail: t("Spent {date}", { date: fmt.date(a.r.spentOn) }),
    reason: a.r.description,
    createdAt: a.r.createdAt,
    context: [],
    warn: false,
  }));

  // Swaps: show both people's shifts that day.
  const swapRows: ApprovalRow[] = await Promise.all(
    pending.swaps.map(async (a) => {
      const shifts = await db
        .select({ employeeId: schema.rosterEntries.employeeId, name: schema.shifts.name, start: schema.shifts.start, end: schema.shifts.end })
        .from(schema.rosterEntries)
        .leftJoin(schema.shifts, eq(schema.rosterEntries.shiftId, schema.shifts.id))
        .where(and(eq(schema.rosterEntries.date, a.r.date), inArray(schema.rosterEntries.employeeId, [a.r.requesterId, a.r.withId])));
      const label = (id: string) => {
        const s = shifts.find((x) => x.employeeId === id);
        return s?.name ? `${t(s.name)} ${s.start}–${s.end}` : t("Day off");
      };
      return {
        id: a.r.id,
        kind: "swap" as const,
        name: a.name,
        hue: a.hue,
        title: a.title,
        place: officeOf(a.officeId)?.city ?? null,
        mine: a.managerId === user.id,
        headline: t("Swap shifts with {name} on {date}", { name: a.withName, date: day(a.r.date) }),
        detail: `${a.name.split(" ")[0]}: ${label(a.r.requesterId)} ⇄ ${a.withName.split(" ")[0]}: ${label(a.r.withId)}`,
        reason: a.r.reason,
        createdAt: a.r.createdAt,
        context: [t("{name} has agreed to the swap", { name: a.withName.split(" ")[0]! })],
        warn: false,
      };
    }),
  );

  return (
    <>
      <PageHeader
        title={t("Approvals")}
        description={
          isPeopleTeam(user)
            ? t("Requests from your direct reports come first. As People team, you can also decide for anyone whose manager is away.")
            : t("Leave, attendance corrections, shift swaps and expense claims from your team.")
        }
      />
      <ApprovalsBoard leave={leaveRows} regularizations={regRows} expenses={expRows} swaps={swapRows} peopleTeam={isPeopleTeam(user)} />
    </>
  );
}
