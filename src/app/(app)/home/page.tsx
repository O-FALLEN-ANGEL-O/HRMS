import { clockPolicy } from "@/lib/attendance";
import Link from "@/components/link";
import { and, desc, eq, gte, inArray, isNull, lte, ne, sql } from "drizzle-orm";
import {
  BriefcaseBusiness,
  CalendarClock,
  CalendarDays,
  FileSignature,
  Rocket,
  CalendarPlus,
  Cake,
  Heart,
  Inbox,
  LifeBuoy,
  PartyPopper,
  Plane,
  Receipt,
  Smile,
  Ticket,
  UserPlus,
  Users,
  Wallet,
  Bot,
  GraduationCap,
} from "lucide-react";
import { alias } from "drizzle-orm/sqlite-core";
import { getDb, schema } from "@/db/client";
import { latestPosts } from "@/lib/feed";
import { requireUser, isPeopleTeam, type CurrentUser } from "@/lib/auth";
import { holidayScope, leaveBalances, pendingApprovals } from "@/lib/queries";
import { getFmt, getOrg } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import type { T } from "@/lib/i18n/core";
import type { Fmt } from "@/lib/format";
import { ClockCard } from "@/components/clock-card";
import { Avatar, StatusPill } from "@/components/ui";
import { Bento, DayBars, HeroChip, KpiTile, LiveClock, QuickAction, Ring, Tile, type DayBar, type Tone } from "@/components/dashboard";
import { addDays, cn, isWeekend, minutesIn } from "@/lib/utils";

export const metadata = { title: "Home" };

const fromEmp = alias(schema.employees, "from_emp");
const toEmp = alias(schema.employees, "to_emp");

const {
  attendance,
  leaveRequests,
  employees,
  holidays,
  kudos,
  payslips,
  payrollRuns,
  objectives,
  keyResults,
  tickets,
  candidates,
  jobs,
  lifecycleTasks,
  surveyResponses,
  leaveTypes,
} = schema;

function greeting(timeZone: string) {
  const h = minutesIn(timeZone) / 60;
  return h < 5 ? "Working late" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/** The last `n` working days up to and including today (weekend skipped). */
function lastWorkdays(today: string, n: number, weekend: number[]) {
  const out: string[] = [];
  for (let d = today; out.length < n; d = addDays(d, -1)) if (!isWeekend(d, weekend)) out.unshift(d);
  return out;
}

type Kpi = { label: string; value: string | number; sub?: string; href: string; series?: number[]; ring?: number; tone?: Tone; icon?: React.ReactNode };

/**
 * Attendance over the last two working weeks for whoever this person looks after:
 * everyone (People team), their reports (managers) or just themselves.
 */
async function fortnight(user: CurrentUser, today: string, holidayDates: string[], fmt: Fmt, t: T) {
  const db = await getDb();
  const days = lastWorkdays(today, 10, fmt.cfg.weekend);
  const from = days[0]!;
  const scope = isPeopleTeam(user) ? "company" : user.reportCount > 0 ? "team" : "me";

  let ids: string[] | null = null;
  if (scope === "team") ids = (await db.select({ id: employees.id }).from(employees).where(eq(employees.managerId, user.id))).map((r) => r.id);
  if (scope === "me") ids = [user.id];

  const [att, lv, head] = await Promise.all([
    db
      .select({ employeeId: attendance.employeeId, date: attendance.date, checkIn: attendance.checkIn, checkOut: attendance.checkOut })
      .from(attendance)
      .where(and(gte(attendance.date, from), lte(attendance.date, today), ids ? inArray(attendance.employeeId, ids.length ? ids : ["-"]) : undefined)),
    db
      .select({ employeeId: leaveRequests.employeeId, startDate: leaveRequests.startDate, endDate: leaveRequests.endDate })
      .from(leaveRequests)
      .where(
        and(
          eq(leaveRequests.status, "approved"),
          lte(leaveRequests.startDate, today),
          gte(leaveRequests.endDate, from),
          ids ? inArray(leaveRequests.employeeId, ids.length ? ids : ["-"]) : undefined,
        ),
      ),
    ids ? Promise.resolve(ids.length) : db.$count(employees, ne(employees.status, "exited")),
  ]);

  const bars: DayBar[] = days.map((d) => {
    const rows = att.filter((a) => a.date === d && a.checkIn);
    const out = lv.filter((l) => l.startDate <= d && l.endDate >= d).length;
    const holiday = holidayDates.includes(d);
    const base = { date: d, label: fmt.date(d, { weekday: "narrow" }), today: d === today, muted: holiday };
    const when = d === today ? t("Today") : fmt.date(d, { weekday: "short", day: "numeric", month: "short" });
    if (scope === "me") {
      const r = rows[0];
      const end = r?.checkOut ?? (d === today && r?.checkIn ? new Date().toISOString() : null);
      const hours = r?.checkIn && end ? Math.max(0, Date.parse(end) - Date.parse(r.checkIn)) / 3_600_000 : 0;
      return { ...base, value: Math.round(hours * 10) / 10, note: holiday ? `${when}, ${t("holiday")}` : out ? `${when}, ${t("on leave")}` : when };
    }
    return { ...base, value: rows.length, secondary: out, note: holiday ? `${when}, ${t("holiday")}` : when };
  });

  const worked = bars.filter((b) => b.value > 0 && !b.today);
  const avg = worked.length ? worked.reduce((s, b) => s + b.value, 0) / worked.length : 0;
  return { scope, bars, head, avg, max: scope === "me" ? Math.max(10, ...bars.map((b) => b.value)) : Math.max(head, 1) };
}

async function roleKpis(
  user: CurrentUser,
  today: string,
  trendP: Promise<Awaited<ReturnType<typeof fortnight>>>,
  fmt: Fmt,
  t: T,
  countries: string[],
): Promise<Kpi[]> {
  // The trend comes in as a promise so its queries run alongside these instead of before them.
  const db = await getDb();
  const month = today.slice(0, 7);

  if (isPeopleTeam(user)) {
    const [headcount, present, onLeave, openTickets, joining, runs, enps, trend] = await Promise.all([
      db.$count(employees, ne(employees.status, "exited")),
      db.$count(attendance, eq(attendance.date, today)),
      db.$count(leaveRequests, and(eq(leaveRequests.status, "approved"), lte(leaveRequests.startDate, today), gte(leaveRequests.endDate, today))),
      db.$count(tickets, ne(tickets.status, "resolved")),
      db.$count(employees, inArray(employees.status, ["onboarding", "offboarding"])),
      db.select({ status: payrollRuns.status }).from(payrollRuns).where(eq(payrollRuns.month, month)),
      db
        .select({ s: surveyResponses.score })
        .from(surveyResponses)
        .innerJoin(schema.surveys, eq(surveyResponses.surveyId, schema.surveys.id))
        .where(and(eq(schema.surveys.kind, "enps"), eq(schema.surveys.status, "open"))),
      trendP,
    ]);
    const paid = runs.filter((r) => r.status === "finalized").length;
    const drafts = runs.length - paid;
    const presentSeries = trend.bars.filter((b) => !b.muted).map((b) => b.value);
    const prom = enps.filter((r) => r.s >= 9).length;
    const det = enps.filter((r) => r.s <= 6).length;
    const enpsScore = enps.length ? Math.round(((prom - det) / enps.length) * 100) : null;
    return [
      {
        label: t("In today"),
        value: `${present}/${headcount}`,
        sub: t("{n} on leave", { n: onLeave }),
        href: "/attendance",
        series: presentSeries,
        tone: "teal",
        icon: <Users />,
      },
      {
        label: t("Payroll, {month}", { month: fmt.date(`${month}-01`, { month: "long" }) }),
        value: `${paid}/${countries.length}`,
        sub: drafts ? t("{n} draft(s) to review", { n: drafts }) : paid === countries.length ? t("all countries paid") : t("countries paid"),
        href: "/payroll",
        tone: paid === countries.length ? "teal" : "marigold",
        ring: countries.length ? Math.max(0.05, (paid + drafts * 0.5) / countries.length) : 0,
        icon: <Wallet />,
      },
      {
        label: t("Open tickets"),
        value: openTickets,
        sub: t("across all desks"),
        href: "/helpdesk",
        tone: openTickets > 6 ? "rose" : "sky",
        icon: <LifeBuoy />,
      },
      { label: t("Joiners & leavers"), value: joining, sub: t("checklists in progress"), href: "/lifecycle", tone: "sky", icon: <UserPlus /> },
      {
        label: "eNPS",
        value: enpsScore === null ? "—" : enpsScore > 0 ? `+${enpsScore}` : enpsScore,
        sub: t.plural(enps.length, "{n} response", "{n} responses"),
        href: "/surveys",
        tone: (enpsScore ?? 0) >= 30 ? "teal" : (enpsScore ?? 0) >= 0 ? "marigold" : "rose",
        ring: enpsScore === null ? 0 : (enpsScore + 100) / 200,
        icon: <Smile />,
      },
    ];
  }

  if (user.role === "recruiter") {
    const [open, active, fresh, offers, recent, trend] = await Promise.all([
      db.$count(jobs, eq(jobs.status, "open")),
      db.$count(candidates, inArray(candidates.stage, ["screening", "interview", "offer"])),
      db.$count(candidates, eq(candidates.stage, "applied")),
      db.$count(candidates, eq(candidates.stage, "offer")),
      db
        .select({ at: candidates.createdAt })
        .from(candidates)
        .where(gte(candidates.createdAt, addDays(today, -14))),
      trendP,
    ]);
    const presentSeries = trend.bars.filter((b) => !b.muted).map((b) => b.value);
    const perDay = lastWorkdays(today, 10, fmt.cfg.weekend).map((d) => recent.filter((r) => r.at.slice(0, 10) === d).length);
    return [
      { label: t("New applicants"), value: fresh, sub: t("waiting to be screened"), href: "/recruitment", series: perDay, tone: "marigold", icon: <Inbox /> },
      { label: t("In process"), value: active, sub: t("screening to offer"), href: "/recruitment", tone: "sky", icon: <Users /> },
      { label: t("Open roles"), value: open, sub: t("hiring now"), href: "/recruitment", tone: "teal", icon: <BriefcaseBusiness /> },
      {
        label: t("Offers out"),
        value: offers,
        sub: t("awaiting answers"),
        href: "/recruitment",
        tone: "teal",
        ring: active ? offers / active : 0,
        icon: <PartyPopper />,
      },
    ];
  }

  const [balances, lastSlip, trend] = await Promise.all([
    leaveBalances(user.id, today.slice(0, 4), user.office?.country),
    db
      .select({ net: payslips.net, currency: payslips.currency, month: payrollRuns.month })
      .from(payslips)
      .innerJoin(payrollRuns, eq(payslips.runId, payrollRuns.id))
      .where(and(eq(payslips.employeeId, user.id), eq(payrollRuns.status, "finalized")))
      .orderBy(desc(payrollRuns.month))
      .limit(1),
    trendP,
  ]);
  const presentSeries = trend.bars.filter((b) => !b.muted).map((b) => b.value);
  const kpis: Kpi[] = [];
  if (user.reportCount > 0) {
    const todayBar = trend.bars.find((b) => b.today);
    kpis.push({
      label: t("Your team today"),
      value: `${todayBar?.value ?? 0}/${trend.head}`,
      sub: t("{n} on leave", { n: todayBar?.secondary ?? 0 }),
      href: "/attendance",
      series: presentSeries,
      tone: "teal",
      icon: <Users />,
    });
  } else {
    const hrs = trend.bars.filter((b) => !b.muted && !b.today && b.value > 0).map((b) => b.value);
    kpis.push({
      label: t("Average day"),
      value: trend.avg ? `${Math.floor(trend.avg)}h ${String(Math.round((trend.avg % 1) * 60)).padStart(2, "0")}m` : "—",
      sub: t("last two weeks"),
      href: "/attendance",
      series: hrs,
      tone: "sky",
      icon: <CalendarDays />,
    });
  }
  const tones: Tone[] = ["teal", "sky", "marigold"];
  balances
    .filter((b) => b.paid && b.entitled > 0)
    .slice(0, 3)
    .forEach((b, i) =>
      kpis.push({
        label: t(b.name),
        value: b.remaining,
        sub: t("of {n} days left", { n: b.entitled }) + (b.pending ? `, ${t("{n} pending", { n: b.pending })}` : ""),
        href: "/time-off",
        ring: b.remaining / b.entitled,
        tone: tones[i % tones.length],
        icon: <Plane />,
      }),
    );
  if (lastSlip[0])
    kpis.push({
      label: t("Last payslip"),
      value: fmt.money(lastSlip[0].net, lastSlip[0].currency),
      sub: fmt.month(lastSlip[0].month),
      href: "/payroll",
      tone: "teal",
      icon: <Wallet />,
    });
  return kpis;
}

function quickActions(user: CurrentUser, t: T, onShifts: boolean) {
  const all = {
    leave: { href: "/time-off?new=1", icon: <CalendarPlus />, label: t("Apply for time off"), hint: t("Half days and holidays counted for you") },
    expense: { href: "/expenses?new=1", icon: <Receipt />, label: t("File an expense"), hint: t("Paid with the next payroll") },
    ticket: { href: "/helpdesk?new=1", icon: <Ticket />, label: t("Raise a ticket"), hint: t("Sorted to the right team") },
    assistant: { href: "/assistant", icon: <Bot />, label: t("Ask HR assistant"), hint: t("Answers from company policy") },
    payroll: { href: "/payroll", icon: <Wallet />, label: t("Run payroll"), hint: t("Every country, local rules") },
    person: { href: "/people?add=1", icon: <UserPlus />, label: t("Add a person"), hint: t("Onboarding checklist included") },
    kudos: { href: "/feed?kudos=1", icon: <Heart />, label: t("Give kudos"), hint: t("Thank someone in public") },
    pipeline: { href: "/recruitment", icon: <BriefcaseBusiness />, label: t("Open the pipeline"), hint: t("Score and move candidates") },
    roster: { href: "/shifts", icon: <CalendarClock />, label: t("Plan shifts"), hint: t("Build and publish the roster") },
    myShifts: { href: "/shifts", icon: <CalendarClock />, label: t("My shifts"), hint: t("See your week, swap a shift") },
    docs: { href: "/documents", icon: <FileSignature />, label: t("Send for signature"), hint: t("Offer letters and contracts") },
  };
  if (isPeopleTeam(user)) return [all.payroll, all.person, all.docs, all.assistant];
  if (user.role === "recruiter") return [all.pipeline, all.leave, all.kudos, all.assistant];
  if (user.reportCount > 0) return [onShifts ? all.roster : all.leave, all.kudos, all.expense, all.assistant];
  return [onShifts ? all.myShifts : all.leave, all.expense, all.ticket, all.assistant];
}

export default async function HomePage() {
  const user = await requireUser();
  const db = await getDb();
  const [fmt, t, org] = await Promise.all([getFmt(), getT(), getOrg()]);
  const today = fmt.today();
  const weekAhead = addDays(today, 14);
  const office = user.office;

  // Everything below runs concurrently: one database round trip's worth of waiting, not three.
  const trendP = db
    .select({ date: holidays.date })
    .from(holidays)
    .where(and(eq(holidays.optional, false), holidayScope(office), gte(holidays.date, addDays(today, -21)), lte(holidays.date, today)))
    .then((rows) =>
      fortnight(
        user,
        today,
        rows.map((h) => h.date),
        fmt,
        t,
      ),
    );
  const kpisP = roleKpis(
    user,
    today,
    trendP,
    fmt,
    t,
    org.countries.filter((c) => org.offices.some((o) => o.country === c)),
  );

  const [todayRow, approvals, myPending, hol, upcomingLeave, people, pinned, recentKudos, goals, myTasks, trend, kpis, todayShift, toSign, toAck] =
    await Promise.all([
      db.query.attendance.findFirst({ where: and(eq(attendance.employeeId, user.id), eq(attendance.date, today)) }),
      pendingApprovals(user),
      db
        .select({ r: leaveRequests, type: leaveTypes.name })
        .from(leaveRequests)
        .innerJoin(leaveTypes, eq(leaveRequests.leaveTypeId, leaveTypes.id))
        .where(and(eq(leaveRequests.employeeId, user.id), eq(leaveRequests.status, "pending"))),
      db
        .select()
        .from(holidays)
        .where(and(holidayScope(office), gte(holidays.date, today), lte(holidays.date, addDays(today, 45))))
        .orderBy(holidays.date),
      db
        .select({ r: leaveRequests, name: employees.name, hue: employees.hue })
        .from(leaveRequests)
        .innerJoin(employees, eq(leaveRequests.employeeId, employees.id))
        .where(
          and(
            eq(leaveRequests.status, "approved"),
            lte(leaveRequests.startDate, weekAhead),
            gte(leaveRequests.endDate, today),
            user.reportCount > 0 || isPeopleTeam(user) ? sql`1=1` : eq(employees.departmentId, user.departmentId ?? ""),
          ),
        )
        .orderBy(leaveRequests.startDate)
        .limit(6),
      db
        .select({ id: employees.id, name: employees.name, hue: employees.hue, birthday: employees.birthday, joinedOn: employees.joinedOn })
        .from(employees)
        .where(ne(employees.status, "exited")),
      // Only what this person is allowed to see: targeted posts stay targeted.
      latestPosts(user, 1),
      db
        .select({ k: kudos, fromName: fromEmp.name, toName: toEmp.name, toHue: toEmp.hue })
        .from(kudos)
        .innerJoin(fromEmp, eq(fromEmp.id, kudos.fromId))
        .innerJoin(toEmp, eq(toEmp.id, kudos.toId))
        .orderBy(desc(kudos.createdAt))
        .limit(3),
      db
        .select({ id: objectives.id, title: objectives.title, start: keyResults.start, target: keyResults.target, current: keyResults.current })
        .from(objectives)
        .innerJoin(keyResults, eq(keyResults.objectiveId, objectives.id))
        .where(eq(objectives.ownerId, user.id)),
      db
        .select({ t: lifecycleTasks, name: employees.name })
        .from(lifecycleTasks)
        .innerJoin(employees, eq(lifecycleTasks.employeeId, employees.id))
        .where(
          and(
            eq(lifecycleTasks.ownerRole, user.role),
            user.role === "manager" ? eq(employees.managerId, user.id) : user.role === "employee" ? eq(lifecycleTasks.employeeId, user.id) : sql`1=1`,
            sql`${lifecycleTasks.doneAt} is null`,
            lte(lifecycleTasks.dueOn, addDays(today, 7)),
          ),
        )
        .orderBy(lifecycleTasks.dueOn)
        .limit(5),
      trendP,
      kpisP,
      db
        .select({ name: schema.shifts.name, start: schema.shifts.start, end: schema.shifts.end, shiftId: schema.rosterEntries.shiftId })
        .from(schema.rosterEntries)
        .leftJoin(schema.shifts, eq(schema.rosterEntries.shiftId, schema.shifts.id))
        .where(and(eq(schema.rosterEntries.employeeId, user.id), eq(schema.rosterEntries.date, today), eq(schema.rosterEntries.published, true)))
        .limit(1),
      db
        .select({ id: schema.signatureRequests.id, documentId: schema.signatureRequests.documentId, title: schema.documents.title })
        .from(schema.signatureRequests)
        .innerJoin(schema.documents, eq(schema.signatureRequests.documentId, schema.documents.id))
        .where(and(eq(schema.signatureRequests.signerId, user.id), eq(schema.signatureRequests.status, "pending"))),
      db
        .select({ id: schema.documents.id, title: schema.documents.title })
        .from(schema.documents)
        .leftJoin(schema.acknowledgements, and(eq(schema.acknowledgements.documentId, schema.documents.id), eq(schema.acknowledgements.employeeId, user.id)))
        .where(and(eq(schema.documents.requiresAck, true), sql`${schema.acknowledgements.employeeId} is null`)),
    ]);
  const shiftToday = todayShift[0];
  const rostered = todayShift.length > 0;

  const onLeaveToday = upcomingLeave.find((l) => l.r.employeeId === user.id && l.r.startDate <= today && l.r.endDate >= today);
  const holidayToday = hol.find((h) => h.date === today && !h.optional);
  const nextHoliday = hol.find((h) => h.date > today && !h.optional);
  const outToday = upcomingLeave.filter((l) => l.r.startDate <= today && l.r.endDate >= today && l.r.employeeId !== user.id).length;

  // Birthdays and work anniversaries in the next 14 days.
  const md = (d: string) => d.slice(5);
  const upcomingDays = Array.from({ length: 15 }, (_, i) => md(addDays(today, i)));
  const celebrations = people
    .flatMap((p) => {
      const out: { id: string; name: string; hue: number; kind: "birthday" | "anniversary"; date: string; years?: number }[] = [];
      if (p.birthday && upcomingDays.includes(md(p.birthday))) out.push({ ...p, kind: "birthday", date: `${today.slice(0, 4)}-${md(p.birthday)}` });
      const years = Number(today.slice(0, 4)) - Number(p.joinedOn.slice(0, 4));
      if (years > 0 && upcomingDays.includes(md(p.joinedOn))) out.push({ ...p, kind: "anniversary", date: `${today.slice(0, 4)}-${md(p.joinedOn)}`, years });
      return out;
    })
    .map((c) => ({ ...c, date: c.date < today ? addDays(c.date, 365) : c.date }))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 5);

  const goalsByObj = new Map<string, { title: string; progress: number[] }>();
  for (const g of goals) {
    const p = g.target === g.start ? 1 : Math.max(0, Math.min(1, (g.current - g.start) / (g.target - g.start)));
    const e = goalsByObj.get(g.id) ?? { title: g.title, progress: [] };
    e.progress.push(p);
    goalsByObj.set(g.id, e);
  }

  const waiting = approvals.leave.length + approvals.regularizations.length + approvals.expenses.length + approvals.swaps.length;
  const first = user.name.split(" ")[0];

  const waitingItems = [
    ...approvals.leave.map((a) => ({
      id: a.r.id,
      name: a.name,
      hue: a.hue,
      kind: t("Leave"),
      what: t(a.r.days === 1 ? "{n} day {type}, from {date}" : "{n} days {type}, from {date}", {
        n: a.r.days,
        type: t(a.type).toLowerCase(),
        date: fmt.date(a.r.startDate),
      }),
      when: a.r.createdAt,
    })),
    ...approvals.regularizations.map((a) => ({
      id: a.r.id,
      name: a.name,
      hue: a.hue,
      kind: t("Attendance"),
      what: t("Correction for {date}", { date: fmt.date(a.r.date) }),
      when: a.r.createdAt,
    })),
    ...approvals.expenses.map((a) => ({
      id: a.r.id,
      name: a.name,
      hue: a.hue,
      kind: t("Expense"),
      what: `${fmt.moneyExact(a.r.amount, a.r.currency)} ${t(a.r.category)}`,
      when: a.r.createdAt,
    })),
    ...approvals.swaps.map((a) => ({
      id: a.r.id,
      name: a.name,
      hue: a.hue,
      kind: t("Shift swap"),
      what: t("With {name} on {date}", { name: a.withName, date: fmt.date(a.r.date) }),
      when: a.r.createdAt,
    })),
  ]
    .sort((a, b) => b.when.localeCompare(a.when))
    .slice(0, 5);

  const comingUp = [
    ...hol.slice(0, 2).map((h) => ({
      key: h.id,
      icon: <CalendarDays aria-hidden />,
      tone: "sky" as const,
      title: t(h.name),
      sub: h.optional ? t("Optional holiday") : t("Public holiday"),
      date: h.date,
    })),
    ...upcomingLeave.slice(0, 4).map((l) => ({
      key: l.r.id,
      icon: <Plane aria-hidden />,
      tone: "teal" as const,
      title: l.r.employeeId === user.id ? t("You're off") : t("{name} is off", { name: l.name }),
      sub: l.r.startDate < today ? t("Back after {date}", { date: fmt.date(l.r.endDate) }) : t.plural(l.r.days, "{n} day", "{n} days"),
      date: l.r.startDate < today ? today : l.r.startDate,
    })),
    ...celebrations.map((c) => ({
      key: c.id + c.kind,
      icon: c.kind === "birthday" ? <Cake aria-hidden /> : <PartyPopper aria-hidden />,
      tone: "marigold" as const,
      title:
        c.id === user.id
          ? c.kind === "birthday"
            ? t("Your birthday")
            : t("Your {n} year(s) at {company}", { n: c.years!, company: org.name })
          : c.kind === "birthday"
            ? t("{name}'s birthday", { name: c.name })
            : t("{name}, {n} year(s) at {company}", { name: c.name, n: c.years!, company: org.name }),
      sub: c.kind === "birthday" ? t("Birthday") : t("Work anniversary"),
      date: c.date,
    })),
  ]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 6);

  const toneBg = { sky: "bg-sky-soft text-sky", teal: "bg-teal-soft text-teal", marigold: "bg-marigold-soft text-marigold-ink" };
  const odd = kpis.length % 2 === 1;
  const trendTitle =
    trend.scope === "company" ? t("Attendance, last two weeks") : trend.scope === "team" ? t("Your team, last two weeks") : t("Your hours, last two weeks");
  const docsWaiting = toSign.length + toAck.length;
  const trainingDue = await db
    .select({ id: schema.courseAssignments.id, due: schema.courseAssignments.dueOn })
    .from(schema.courseAssignments)
    .innerJoin(schema.courses, eq(schema.courseAssignments.courseId, schema.courses.id))
    .where(
      and(
        eq(schema.courseAssignments.employeeId, user.id),
        isNull(schema.courseAssignments.completedAt),
        eq(schema.courses.archived, false),
        lte(schema.courseAssignments.dueOn, addDays(today, 7)),
      ),
    );
  const trainingLate = trainingDue.filter((d) => d.due < today).length;

  return (
    <Bento>
      {/* ---------- Hero ---------- */}
      <Tile className="col-span-12" bodyClassName="p-5 sm:p-7" glow="var(--sky)">
        <div className="hero-aurora" aria-hidden>
          <span />
          <span />
          <span />
        </div>
        <div className="hero-grid" aria-hidden />
        <div className="relative grid gap-6 lg:grid-cols-[1.1fr_1fr] lg:items-end">
          <div>
            <p className="text-ink-2 flex items-center gap-2 text-sm">
              <span className="bg-teal live-dot inline-block size-2 rounded-full" aria-hidden />
              {fmt.date(today, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
              {office ? <span className="text-ink-3">· {office.city}</span> : null}
            </p>
            <h1 className="mt-2 text-4xl sm:text-5xl">
              {t(greeting(fmt.cfg.timeZone))}, <span className="text-marigold-ink">{first}</span>
            </h1>
            <div className="mt-3">
              <LiveClock />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {user.role === "admin" && !org.setupDone ? (
                <HeroChip href="/setup" tone="marigold">
                  <Rocket aria-hidden /> {t("Finish setting up {company}", { company: org.name })}
                </HeroChip>
              ) : null}
              {waiting ? (
                <HeroChip href="/approvals" tone="marigold">
                  <Inbox aria-hidden /> {t.plural(waiting, "{n} request waiting on you", "{n} requests waiting on you")}
                </HeroChip>
              ) : null}
              {docsWaiting ? (
                <HeroChip href={toSign[0] ? `/documents/${toSign[0].documentId}` : `/documents/${toAck[0]!.id}`} tone="marigold">
                  <FileSignature aria-hidden />{" "}
                  {toSign.length
                    ? t.plural(toSign.length, "{n} document to sign", "{n} documents to sign")
                    : t("Please read: {title}", { title: toAck[0]!.title })}
                </HeroChip>
              ) : null}
              {trainingDue.length ? (
                <HeroChip href="/learning" tone={trainingLate ? "marigold" : undefined}>
                  <GraduationCap aria-hidden />{" "}
                  {trainingLate
                    ? t.plural(trainingLate, "{n} training overdue", "{n} trainings overdue")
                    : t.plural(trainingDue.length, "{n} training due this week", "{n} trainings due this week")}
                </HeroChip>
              ) : null}
              {shiftToday?.name ? (
                <HeroChip href="/shifts">
                  <CalendarClock aria-hidden /> {t("{name} shift {start}–{end}", { name: t(shiftToday.name), start: shiftToday.start!, end: shiftToday.end! })}
                </HeroChip>
              ) : null}
              {myPending.length ? (
                <HeroChip href="/time-off">
                  <Plane aria-hidden /> {t.plural(myPending.length, "{n} request of yours pending", "{n} requests of yours pending")}
                </HeroChip>
              ) : null}
              {holidayToday ? (
                <HeroChip href="/time-off">
                  <PartyPopper aria-hidden /> {t("{name} today", { name: t(holidayToday.name) })}
                </HeroChip>
              ) : nextHoliday ? (
                <HeroChip href="/time-off">
                  <CalendarDays aria-hidden /> {t(nextHoliday.name)}, {fmt.date(nextHoliday.date, { weekday: "short", day: "numeric", month: "short" })}
                </HeroChip>
              ) : null}
              {outToday ? (
                <HeroChip href="/time-off">
                  <Users aria-hidden /> {t("{n} out today", { n: outToday })}
                </HeroChip>
              ) : null}
            </div>
          </div>
          <nav aria-label={t("Quick actions")} className="grid gap-2.5 sm:grid-cols-2">
            {quickActions(user, t, org.flags.shifts === true && rostered).map((a) => (
              <QuickAction key={a.label} {...a} />
            ))}
          </nav>
        </div>
      </Tile>

      {/* ---------- Clock + KPIs ---------- */}
      <Tile className="col-span-12 lg:col-span-5" bodyClassName="flex items-center p-6">
        <ClockCard
          today={todayRow ? { checkIn: todayRow.checkIn, checkOut: todayRow.checkOut, mode: todayRow.mode } : null}
          isWorkday={rostered ? !!shiftToday?.shiftId : !isWeekend(today, fmt.cfg.weekend) && !holidayToday}
          holiday={holidayToday && !shiftToday?.shiftId ? t("Holiday: {name}", { name: t(holidayToday.name) }) : null}
          onLeave={onLeaveToday ? "You're on leave today" : null}
          shift={shiftToday?.name ? { name: shiftToday.name, start: shiftToday.start!, end: shiftToday.end! } : null}
          policy={clockPolicy(user.officeId ? (await getOrg()).officeById.get(user.officeId) : undefined)}
        />
      </Tile>

      <div className="col-span-12 grid grid-cols-2 gap-4 lg:col-span-7 lg:gap-5" role="group" aria-label={t("At a glance")}>
        {kpis.map((k, i) => (
          <KpiTile key={k.label} {...k} className={cn(odd && i === 0 && "col-span-2")} />
        ))}
      </div>

      {/* ---------- Trend + inbox ---------- */}
      <Tile
        className="col-span-12 lg:col-span-7"
        title={trendTitle}
        action={{ label: t("Attendance"), href: "/attendance" }}
        glow="var(--teal)"
        bodyClassName="flex flex-col"
      >
        <DayBars
          data={trend.bars}
          max={trend.max}
          unit={trend.scope === "me" ? t("hours") : t("of {n} in", { n: trend.head })}
          primaryLabel={trend.scope === "me" ? t("Hours worked") : t("Clocked in")}
          secondaryLabel={trend.scope === "me" ? undefined : t("on leave")}
          tone="teal"
        />
      </Tile>

      <Tile
        className="col-span-12 lg:col-span-5"
        bodyClassName="p-0"
        title={waiting ? t("Waiting on you") : t("Your requests")}
        action={waiting ? { label: t("Review all"), href: "/approvals" } : { label: t("Time off"), href: "/time-off" }}
      >
        {waiting ? (
          <ul className="divide-line divide-y">
            {waitingItems.map((i) => (
              <li key={i.id}>
                <Link href="/approvals" className="hover:bg-surface-2/60 flex items-center gap-3 px-5 py-3 transition-colors">
                  <Avatar name={i.name} hue={i.hue} size={32} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{i.name}</p>
                    <p className="text-ink-2 truncate text-sm">{i.what}</p>
                  </div>
                  <div className="shrink-0 text-end">
                    <span className="bg-surface-2 text-ink-2 inline-block rounded-full px-2 py-0.5 text-[0.7rem] font-medium">{i.kind}</span>
                    <span className="text-ink-3 mt-0.5 block text-xs">{fmt.timeAgo(i.when)}</span>
                  </div>
                </Link>
              </li>
            ))}
            {waiting > 5 ? (
              <li>
                <Link href="/approvals" className="text-ink-2 hover:text-ink block px-5 py-3 text-sm">
                  {t.plural(waiting - 5, "and {n} more request", "and {n} more requests")}
                </Link>
              </li>
            ) : null}
          </ul>
        ) : myPending.length ? (
          <ul className="divide-line divide-y">
            {myPending.map((p) => (
              <li key={p.r.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <div>
                  <p className="text-sm font-medium">{t(p.type)}</p>
                  <p className="text-ink-2 text-sm">
                    {fmt.date(p.r.startDate)}
                    {p.r.endDate !== p.r.startDate ? ` – ${fmt.date(p.r.endDate)}` : ""}, {t.plural(p.r.days, "{n} day", "{n} days")}
                  </p>
                </div>
                <StatusPill status="pending" />
              </li>
            ))}
          </ul>
        ) : (
          <div className="text-ink-2 px-5 py-8 text-sm">
            {t("Nothing pending.")}{" "}
            <Link className="link" href="/time-off?new=1">
              {t("Apply for time off")}
            </Link>{" "}
            ·{" "}
            <Link className="link" href="/expenses?new=1">
              {t("File an expense")}
            </Link>
          </div>
        )}
      </Tile>

      {/* ---------- Coming up / goals / company ---------- */}
      <Tile className="col-span-12 md:col-span-6 xl:col-span-4" bodyClassName="p-0" title={t("Coming up")} glow="var(--sky)">
        {comingUp.length ? (
          <ol className="relative px-5 pb-3">
            <span className="bg-line absolute start-[2.55rem] top-3 bottom-6 w-px" aria-hidden />
            {comingUp.map((i) => (
              <li key={i.key} className="relative flex items-center gap-3 py-2.5">
                <span className="tabular border-line bg-surface w-10 shrink-0 rounded-lg border py-1 text-center leading-none">
                  <span className="text-ink-3 block text-[0.62rem] uppercase">{fmt.date(i.date, { month: "short" })}</span>
                  <span className="font-display block text-base font-semibold">{Number(i.date.slice(8))}</span>
                </span>
                <span className={cn("relative grid size-7 shrink-0 place-items-center rounded-full [&_svg]:size-3.5", toneBg[i.tone])}>{i.icon}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{i.title}</p>
                  <p className="text-ink-3 text-xs">
                    {i.date === today ? `${t("Today")} · ` : ""}
                    {i.sub}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-ink-2 px-5 pb-5 text-sm">{t("A quiet fortnight: no holidays, leave or birthdays coming up.")}</p>
        )}
      </Tile>

      <Tile
        className="col-span-12 md:col-span-6 xl:col-span-4"
        title={myTasks.length ? t("Your lifecycle tasks") : t("Your goals")}
        action={{ label: t("Open"), href: myTasks.length ? "/lifecycle" : "/performance" }}
        glow="var(--teal)"
      >
        {myTasks.length ? (
          <ul className="space-y-2">
            {myTasks.map((task) => (
              <li key={task.t.id} className="border-line flex items-start gap-3 rounded-lg border px-3 py-2.5 text-sm">
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", task.t.dueOn < today ? "bg-rose" : "bg-marigold")} aria-hidden />
                <div className="min-w-0">
                  <p className="font-medium">{t(task.t.title)}</p>
                  <p className="text-ink-2">
                    {t("{name}, due {date}", { name: task.name, date: fmt.date(task.t.dueOn) })}
                    {task.t.dueOn < today ? <span className="text-rose ms-1">{t("overdue")}</span> : null}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        ) : goalsByObj.size ? (
          <ul className="space-y-3">
            {[...goalsByObj.entries()].map(([id, g]) => {
              const p = g.progress.reduce((a, b) => a + b, 0) / g.progress.length;
              const tone: Tone = p >= 0.7 ? "teal" : p >= 0.4 ? "marigold" : "rose";
              return (
                <li key={id} className="flex items-center gap-3">
                  <Ring value={p} size={48} stroke={5} tone={tone} label={g.title}>
                    <span className="tabular text-xs font-semibold">{Math.round(p * 100)}%</span>
                  </Ring>
                  <div className="min-w-0">
                    <p className="line-clamp-2 text-sm font-medium">{g.title}</p>
                    <p className="text-ink-3 text-xs">{t.plural(g.progress.length, "{n} key result", "{n} key results")}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-ink-2 text-sm">
            {t("No goals yet this quarter.")}{" "}
            <Link className="link" href="/performance">
              {t("Set your first goal")}
            </Link>
          </p>
        )}
      </Tile>

      <Tile className="col-span-12 xl:col-span-4" title={t("Around the company")} action={{ label: t("Feed"), href: "/feed" }}>
        {pinned[0] ? (
          <article className="bg-surface-2/60 rounded-xl p-4">
            <p className="text-marigold-ink text-xs font-semibold tracking-wide uppercase">{pinned[0].a.pinned ? t("Pinned") : t("Latest")}</p>
            <p className="mt-1 font-medium">{pinned[0].a.title}</p>
            <p className="text-ink-2 mt-1 line-clamp-3 text-sm">{pinned[0].a.body}</p>
            <p className="text-ink-3 mt-1.5 text-xs">
              {pinned[0].name}, {fmt.timeAgo(pinned[0].a.createdAt)}
            </p>
          </article>
        ) : null}
        <ul className="mt-4 space-y-3">
          {recentKudos.map((k) => (
            <li key={k.k.id} className="flex gap-3 text-sm">
              <Avatar name={k.toName} hue={k.toHue} size={28} />
              <p className="text-ink-2">
                <span className="text-ink font-medium">{k.fromName.split(" ")[0]}</span> →{" "}
                <span className="text-ink font-medium">{k.toName.split(" ")[0]}</span>: {k.k.message}
              </p>
            </li>
          ))}
        </ul>
      </Tile>
    </Bento>
  );
}
