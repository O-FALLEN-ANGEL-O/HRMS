import { and, desc, eq, gte, inArray, lt, lte, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { getDb, schema } from "@/db/client";
import { requireUser, canManageRoster, isPeopleTeam } from "@/lib/auth";
import { getFmt, getOrg } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui";
import { addDays, startOfWeek } from "@/lib/utils";
import { shiftHours } from "@/lib/shifts";
import { MyShifts, RosterPlanner, ShiftTemplates } from "./client";

export const metadata = { title: "Shifts" };

const other = alias(schema.employees, "other");

export default async function ShiftsPage({ searchParams }: { searchParams: Promise<{ week?: string; team?: string; view?: string }> }) {
  const user = await requireUser();
  const db = await getDb();
  const [fmt, t, org, sp] = await Promise.all([getFmt(), getT(), getOrg(), searchParams]);
  const today = fmt.today();
  const planner = canManageRoster(user);
  const view = planner && sp.view !== "me" ? "roster" : "me";

  const shifts = await db.select().from(schema.shifts).orderBy(schema.shifts.start);
  const activeShifts = shifts.filter((s) => !s.archived);

  /* ---------- My shifts ---------- */
  const [mine, swapsIn, swapsOut] = await Promise.all([
    db
      .select()
      .from(schema.rosterEntries)
      .where(
        and(
          eq(schema.rosterEntries.employeeId, user.id),
          eq(schema.rosterEntries.published, true),
          gte(schema.rosterEntries.date, today),
          lte(schema.rosterEntries.date, addDays(today, 20)),
        ),
      )
      .orderBy(schema.rosterEntries.date),
    db
      .select({ s: schema.shiftSwaps, name: other.name, hue: other.hue })
      .from(schema.shiftSwaps)
      .innerJoin(other, eq(schema.shiftSwaps.requesterId, other.id))
      .where(and(eq(schema.shiftSwaps.withId, user.id), eq(schema.shiftSwaps.status, "pending"))),
    db
      .select({ s: schema.shiftSwaps, name: other.name })
      .from(schema.shiftSwaps)
      .innerJoin(other, eq(schema.shiftSwaps.withId, other.id))
      .where(eq(schema.shiftSwaps.requesterId, user.id))
      .orderBy(desc(schema.shiftSwaps.createdAt))
      .limit(6),
  ]);

  // Colleagues on a published roster the same days, for swap requests (same manager or same department).
  const peerIds = mine.length
    ? (
        await db
          .select({ id: schema.employees.id })
          .from(schema.employees)
          .where(
            and(
              ne(schema.employees.id, user.id),
              ne(schema.employees.status, "exited"),
              or(
                user.managerId ? eq(schema.employees.managerId, user.managerId) : sql`0`,
                user.departmentId ? eq(schema.employees.departmentId, user.departmentId) : sql`0`,
              ),
            ),
          )
      ).map((r) => r.id)
    : [];
  const peerRoster = peerIds.length
    ? await db
        .select({
          employeeId: schema.rosterEntries.employeeId,
          date: schema.rosterEntries.date,
          shiftId: schema.rosterEntries.shiftId,
          name: schema.employees.name,
        })
        .from(schema.rosterEntries)
        .innerJoin(schema.employees, eq(schema.rosterEntries.employeeId, schema.employees.id))
        .where(
          and(
            inArray(schema.rosterEntries.employeeId, peerIds),
            eq(schema.rosterEntries.published, true),
            gte(schema.rosterEntries.date, today),
            lte(schema.rosterEntries.date, addDays(today, 20)),
          ),
        )
    : [];

  /* ---------- Roster planner ---------- */
  let roster: Parameters<typeof RosterPlanner>[0] | null = null;
  if (view === "roster") {
    const weekStart = sp.week && /^\d{4}-\d{2}-\d{2}$/.test(sp.week) ? startOfWeek(sp.week, org.weekStart) : startOfWeek(today, org.weekStart);
    const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
    const departments = await db.select().from(schema.departments).orderBy(schema.departments.name);
    // Default team: the one with the most rostered people recently, or the planner's own reports.
    let team = sp.team ?? "";
    if (!team) {
      if (!isPeopleTeam(user)) team = "reports";
      else {
        const busiest = await db
          .select({ dept: schema.employees.departmentId, n: sql<number>`count(*)` })
          .from(schema.rosterEntries)
          .innerJoin(schema.employees, eq(schema.rosterEntries.employeeId, schema.employees.id))
          .where(gte(schema.rosterEntries.date, addDays(today, -28)))
          .groupBy(schema.employees.departmentId)
          .orderBy(desc(sql`count(*)`))
          .limit(1);
        team = busiest[0]?.dept ?? departments[0]?.id ?? "";
      }
    }
    const people = await db
      .select({
        id: schema.employees.id,
        name: schema.employees.name,
        hue: schema.employees.hue,
        title: schema.employees.title,
        officeId: schema.employees.officeId,
      })
      .from(schema.employees)
      .where(
        and(
          ne(schema.employees.status, "exited"),
          !isPeopleTeam(user) || team === "reports" ? eq(schema.employees.managerId, user.id) : eq(schema.employees.departmentId, team),
        ),
      )
      .orderBy(schema.employees.name);
    const ids = people.map((p) => p.id);
    const [entries, leave] = await Promise.all([
      ids.length
        ? db
            .select()
            .from(schema.rosterEntries)
            .where(
              and(
                inArray(schema.rosterEntries.employeeId, ids),
                gte(schema.rosterEntries.date, weekStart),
                lt(schema.rosterEntries.date, addDays(weekStart, 7)),
              ),
            )
        : [],
      ids.length
        ? db
            .select({ employeeId: schema.leaveRequests.employeeId, start: schema.leaveRequests.startDate, end: schema.leaveRequests.endDate })
            .from(schema.leaveRequests)
            .where(
              and(
                inArray(schema.leaveRequests.employeeId, ids),
                eq(schema.leaveRequests.status, "approved"),
                lte(schema.leaveRequests.startDate, days[6]!),
                gte(schema.leaveRequests.endDate, weekStart),
              ),
            )
        : [],
    ]);
    roster = {
      weekStart,
      days,
      today,
      team,
      teams: isPeopleTeam(user) ? departments.map((d) => ({ id: d.id, name: d.name })) : [],
      people: people.map((p) => ({ ...p, city: p.officeId ? (org.officeById.get(p.officeId)?.city ?? "") : "" })),
      entries: entries.map((e) => ({ employeeId: e.employeeId, date: e.date, shiftId: e.shiftId, published: e.published })),
      leave: leave.map((l) => ({ employeeId: l.employeeId, start: l.start, end: l.end })),
      shifts: activeShifts.map((s) => ({ id: s.id, name: s.name, code: s.code, start: s.start, end: s.end, hue: s.hue, hours: shiftHours(s) })),
    };
  }

  const shiftById = new Map(shifts.map((s) => [s.id, s]));
  return (
    <>
      <PageHeader
        title={t("Shifts")}
        description={
          view === "roster"
            ? t("Plan the week, publish it, and approve swaps. Times are local to each person's office.")
            : t("Your published shifts for the next three weeks. Swap with a colleague; your manager approves.")
        }
        actions={
          planner ? (
            <nav className="border-line bg-surface inline-flex rounded-[10px] border p-1 text-sm" aria-label={t("View")}>
              <a
                href="?view=roster"
                className={`rounded-md px-3 py-1.5 ${view === "roster" ? "bg-ink text-paper" : "text-ink-2"}`}
                aria-current={view === "roster" ? "page" : undefined}
              >
                {t("Roster")}
              </a>
              <a
                href="?view=me"
                className={`rounded-md px-3 py-1.5 ${view === "me" ? "bg-ink text-paper" : "text-ink-2"}`}
                aria-current={view === "me" ? "page" : undefined}
              >
                {t("My shifts")}
              </a>
            </nav>
          ) : null
        }
      />
      {view === "roster" && roster ? (
        <div className="space-y-6">
          <RosterPlanner {...roster} />
          <ShiftTemplates
            shifts={shifts
              .filter((s) => !s.archived)
              .map((s) => ({
                id: s.id,
                name: s.name,
                code: s.code,
                start: s.start,
                end: s.end,
                breakMinutes: s.breakMinutes,
                hue: s.hue,
                officeId: s.officeId,
              }))}
            offices={org.offices.map((o) => ({ id: o.id, name: o.name }))}
          />
        </div>
      ) : (
        <MyShifts
          today={today}
          days={mine.map((m) => {
            const s = m.shiftId ? shiftById.get(m.shiftId) : null;
            return {
              date: m.date,
              shift: s ? { id: s.id, name: s.name, start: s.start, end: s.end, hue: s.hue, code: s.code } : null,
              note: m.note,
              peers: peerRoster
                .filter((p) => p.date === m.date && p.shiftId && p.shiftId !== m.shiftId)
                .map((p) => ({ id: p.employeeId, name: p.name, shift: shiftById.get(p.shiftId!)?.name ?? "" })),
            };
          })}
          incoming={swapsIn.map((x) => ({ id: x.s.id, date: x.s.date, name: x.name, hue: x.hue, reason: x.s.reason, accepted: x.s.colleagueAccepted }))}
          outgoing={swapsOut.map((x) => ({ id: x.s.id, date: x.s.date, name: x.name, status: x.s.status, accepted: x.s.colleagueAccepted }))}
        />
      )}
    </>
  );
}
