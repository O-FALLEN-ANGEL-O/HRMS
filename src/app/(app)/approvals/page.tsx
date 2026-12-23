import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { requireRole, isPeopleTeam } from "@/lib/auth";
import { holidayDates, leaveBalances, pendingApprovals } from "@/lib/queries";
import { approvalRules, approverAt, approverLabel } from "@/lib/approvals";
import { getFmt, getOrg } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { PageHeader, Panel } from "@/components/ui";
import { ProfileChangeButtons } from "./profile-change";
import Link from "@/components/link";
import { payDecisionsFor, KIND_LABEL } from "@/lib/comp";
import { pendingTimesheets, fmtMinutes } from "@/lib/timesheets";
import { pendingLetters } from "@/lib/queries";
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
        headline: t(a.r.days === 1 ? "{n} day of {type}" : "{n} days of {type}", { n: a.r.days, type: t(a.type).toLowerCase() }),
        detail:
          `${day(a.r.startDate)}${a.r.endDate !== a.r.startDate ? ` – ${day(a.r.endDate)}` : ""}` +
          (holidaysInside ? `, ${t(holidaysInside === 1 ? "includes {n} holiday" : "includes {n} holidays", { n: holidaysInside })}` : ""),
        reason: a.r.reason,
        createdAt: a.r.createdAt,
        context: [
          bal && bal.paid && bal.entitled > 0
            ? t("{n} of {total} {code} days available before this", { n: bal.remaining + a.r.days, total: bal.entitled, code: bal.code })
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

  // Second-step items: say who approved first.
  const rules = await approvalRules();
  const later = (kind: "leave" | "expense", step: number) =>
    t("Step {n}: already approved, now needs {who}.", { n: step, who: t(approverLabel(approverAt(kind, rules, step))) });
  pending.leave.forEach((a, i) => a.r.step >= 2 && leaveRows[i] && (leaveRows[i]!.context = [later("leave", a.r.step), ...leaveRows[i]!.context]));
  pending.expenses.forEach((a, i) => a.r.step >= 2 && expRows[i] && (expRows[i]!.context = [later("expense", a.r.step), ...expRows[i]!.context]));

  const detailChanges = isPeopleTeam(user)
    ? await db
        .select({ c: schema.profileChanges, name: schema.employees.name, bankAccount: schema.employees.bankAccount })
        .from(schema.profileChanges)
        .innerJoin(schema.employees, eq(schema.profileChanges.employeeId, schema.employees.id))
        .where(eq(schema.profileChanges.status, "pending"))
    : [];
  const [payDecisions, sheets, letterCount] = await Promise.all([
    payDecisionsFor(user),
    pendingTimesheets(user),
    isPeopleTeam(user) ? pendingLetters(user) : 0,
  ]);
  const mask = (v: unknown) => (typeof v === "string" && v.length > 4 ? `••••${v.slice(-4)}` : String(v ?? "—"));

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
      {sheets.length || letterCount ? (
        <div className="mb-6 grid gap-4 sm:grid-cols-2">
          {sheets.length ? (
            <Link href="/timesheets" className="panel hover:border-ink-3 flex items-center justify-between px-5 py-4">
              <span>
                <span className="font-medium">{t("Timesheets")}</span>
                <span className="text-ink-2 block text-sm">
                  {t(sheets.length === 1 ? "{n} week to approve · {h} h" : "{n} weeks to approve · {h} h", {
                    n: sheets.length,
                    h: fmtMinutes(sheets.reduce((a, s) => a + s.total, 0)),
                  })}
                </span>
              </span>
              <span className="text-sm font-medium underline">{t("Review")}</span>
            </Link>
          ) : null}
          {letterCount ? (
            <Link href="/letters" className="panel hover:border-ink-3 flex items-center justify-between px-5 py-4">
              <span>
                <span className="font-medium">{t("Letters")}</span>
                <span className="text-ink-2 block text-sm">{t("{n} waiting to be issued", { n: letterCount })}</span>
              </span>
              <span className="text-sm font-medium underline">{t("Review")}</span>
            </Link>
          ) : null}
        </div>
      ) : null}
      {payDecisions.length ? (
        <Panel title={t("Pay changes")} className="mb-6" bodyClassName="p-0">
          <ul className="divide-line divide-y">
            {payDecisions.map((r) => (
              <li key={r.c.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <span className="text-sm">
                  <span className="font-medium">{r.name}</span> · {t(KIND_LABEL[r.c.kind])}
                </span>
                <Link href={`/pay?change=${r.c.id}#${r.c.id}`} className="text-sm font-medium underline">
                  {t("Review")}
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
      {detailChanges.length ? (
        <Panel title={t("Bank and tax detail changes")} className="mb-6" bodyClassName="p-0">
          <ul className="divide-line divide-y">
            {detailChanges.map(({ c, name, bankAccount }) => {
              const ch = JSON.parse(c.changes) as Record<string, string | null>;
              return (
                <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                  <span className="min-w-40 font-medium">{name}</span>
                  <span className="text-ink-2 flex-1">
                    {ch.bankAccount !== undefined ? `${t("Account")} ${mask(bankAccount)} → ${mask(ch.bankAccount)}` : null}
                    {ch.bankCode !== undefined ? ` · ${t("Code")} ${ch.bankCode ?? "—"}` : null}
                    {ch.bankName !== undefined ? ` · ${ch.bankName ?? "—"}` : null}
                    {ch.statutoryIds !== undefined ? ` · ${t("Tax IDs updated")}` : null}
                  </span>
                  <ProfileChangeButtons id={c.id} />
                </li>
              );
            })}
          </ul>
        </Panel>
      ) : null}
      <ApprovalsBoard leave={leaveRows} regularizations={regRows} expenses={expRows} swaps={swapRows} peopleTeam={isPeopleTeam(user)} />
    </>
  );
}
