import "server-only";
import { appUrl, sendEmail } from "./email";
import { emitEvent, EVENTS } from "./webhooks";
import { isLang, loadDict, makeT } from "./i18n/core";
import { and, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { getDb, schema } from "@/db/client";
import { isPeopleTeam, type CurrentUser } from "./auth";
import { parseWeekend } from "./countries";

const { employees, leaveRequests, regularizations, expenses, leaveTypes, departments, shiftSwaps, offices } = schema;

/** IDs of employees whose requests this user can approve. null = everyone (People team). */
export async function approvableEmployeeIds(user: CurrentUser): Promise<string[] | null> {
  if (isPeopleTeam(user)) return null;
  const db = await getDb();
  // Their own reports, plus the reports of managers who made them a stand-in.
  const today = new Date().toISOString().slice(0, 10);
  const away = await db
    .select({ id: employees.id })
    .from(employees)
    .where(and(eq(employees.delegateId, user.id), sql`${employees.delegateUntil} >= ${today}`));
  const managers = [user.id, ...away.map((a) => a.id)];
  const rows = await db.select({ id: employees.id }).from(employees).where(inArray(employees.managerId, managers));
  return rows.map((r) => r.id).filter((id) => id !== user.id);
}

export async function pendingApprovals(user: CurrentUser) {
  const db = await getDb();
  const ids = await approvableEmployeeIds(user);
  if (ids && ids.length === 0) return { leave: [], regularizations: [], expenses: [], swaps: [] };
  // People team sees everyone's requests except their own; managers see their direct reports'.
  const scope = (col: typeof leaveRequests.employeeId | typeof regularizations.employeeId | typeof expenses.employeeId | typeof shiftSwaps.requesterId) =>
    ids ? inArray(col, ids) : ne(col, user.id);

  const emp = alias(employees, "emp");
  const other = alias(employees, "other");
  const [leave, regs, exps, swaps] = await Promise.all([
    db
      .select({
        r: leaveRequests,
        type: leaveTypes.name,
        typeHue: leaveTypes.hue,
        name: emp.name,
        hue: emp.hue,
        title: emp.title,
        managerId: emp.managerId,
        officeId: emp.officeId,
      })
      .from(leaveRequests)
      .innerJoin(emp, eq(leaveRequests.employeeId, emp.id))
      .innerJoin(leaveTypes, eq(leaveRequests.leaveTypeId, leaveTypes.id))
      .where(and(eq(leaveRequests.status, "pending"), scope(leaveRequests.employeeId), ids ? eq(leaveRequests.step, 1) : undefined))
      .orderBy(leaveRequests.startDate),
    db
      .select({ r: regularizations, name: emp.name, hue: emp.hue, title: emp.title, managerId: emp.managerId, officeId: emp.officeId })
      .from(regularizations)
      .innerJoin(emp, eq(regularizations.employeeId, emp.id))
      .where(and(eq(regularizations.status, "pending"), scope(regularizations.employeeId)))
      .orderBy(regularizations.date),
    db
      .select({ r: expenses, name: emp.name, hue: emp.hue, title: emp.title, managerId: emp.managerId, officeId: emp.officeId })
      .from(expenses)
      .innerJoin(emp, eq(expenses.employeeId, emp.id))
      .where(and(eq(expenses.status, "pending"), scope(expenses.employeeId), ids ? eq(expenses.step, 1) : undefined))
      .orderBy(desc(expenses.createdAt)),
    db
      .select({ r: shiftSwaps, name: emp.name, hue: emp.hue, title: emp.title, managerId: emp.managerId, officeId: emp.officeId, withName: other.name })
      .from(shiftSwaps)
      .innerJoin(emp, eq(shiftSwaps.requesterId, emp.id))
      .innerJoin(other, eq(shiftSwaps.withId, other.id))
      .where(and(eq(shiftSwaps.status, "pending"), eq(shiftSwaps.colleagueAccepted, true), scope(shiftSwaps.requesterId)))
      .orderBy(shiftSwaps.date),
  ]);
  return { leave, regularizations: regs, expenses: exps, swaps };
}

export async function approvalsCount(user: CurrentUser) {
  const p = await pendingApprovals(user);
  return p.leave.length + p.regularizations.length + p.expenses.length + p.swaps.length;
}

export async function unreadNotifications(userId: string) {
  const db = await getDb();
  return db.select().from(schema.notifications).where(eq(schema.notifications.employeeId, userId)).orderBy(desc(schema.notifications.createdAt)).limit(12);
}

export async function directory() {
  const db = await getDb();
  return db
    .select({
      id: employees.id,
      code: employees.code,
      name: employees.name,
      title: employees.title,
      role: employees.role,
      email: employees.email,
      location: employees.location,
      officeId: employees.officeId,
      office: offices.name,
      country: offices.country,
      timezone: offices.timezone,
      status: employees.status,
      hue: employees.hue,
      managerId: employees.managerId,
      departmentId: employees.departmentId,
      department: departments.name,
      departmentHue: departments.hue,
      joinedOn: employees.joinedOn,
      birthday: employees.birthday,
      employmentType: employees.employmentType,
    })
    .from(employees)
    .leftJoin(departments, eq(employees.departmentId, departments.id))
    .leftJoin(offices, eq(employees.officeId, offices.id))
    .where(ne(employees.status, "exited"))
    .orderBy(employees.name);
}

export type DirectoryRow = Awaited<ReturnType<typeof directory>>[number];

/** Leave types offered in a country (types without a country apply everywhere). */
export async function leaveTypesFor(country: string | null | undefined) {
  const db = await getDb();
  return db
    .select()
    .from(leaveTypes)
    .where(country ? or(isNull(leaveTypes.country), eq(leaveTypes.country, country)) : undefined)
    .orderBy(leaveTypes.name);
}

/**
 * Leave balance per type for the calendar year of `year`:
 * earned so far (whole quota, or 1/12 a month for monthly accrual) + days carried
 * over from last year (up to the type's limit) + comp-off and other credits,
 * minus approved and pending days.
 */
export async function leaveBalances(employeeId: string, year: string, country?: string | null, asOf?: string) {
  const db = await getDb();
  const types = await leaveTypesFor(country);
  const prevYear = String(Number(year) - 1);
  const today = asOf ?? new Date().toISOString().slice(0, 10);
  const [used, prevUsed, credits, emp] = await Promise.all([
    db
      .select({ typeId: leaveRequests.leaveTypeId, status: leaveRequests.status, days: sql<number>`sum(${leaveRequests.days})` })
      .from(leaveRequests)
      .where(
        and(
          eq(leaveRequests.employeeId, employeeId),
          inArray(leaveRequests.status, ["approved", "pending"]),
          sql`substr(${leaveRequests.startDate},1,4) = ${year}`,
        ),
      )
      .groupBy(leaveRequests.leaveTypeId, leaveRequests.status),
    db
      .select({ typeId: leaveRequests.leaveTypeId, days: sql<number>`sum(${leaveRequests.days})` })
      .from(leaveRequests)
      .where(and(eq(leaveRequests.employeeId, employeeId), eq(leaveRequests.status, "approved"), sql`substr(${leaveRequests.startDate},1,4) = ${prevYear}`))
      .groupBy(leaveRequests.leaveTypeId),
    db
      .select({ typeId: schema.leaveCredits.leaveTypeId, days: sql<number>`sum(${schema.leaveCredits.days})` })
      .from(schema.leaveCredits)
      .where(
        and(
          eq(schema.leaveCredits.employeeId, employeeId),
          eq(schema.leaveCredits.status, "approved"),
          or(isNull(schema.leaveCredits.expiresOn), sql`${schema.leaveCredits.expiresOn} >= ${today}`),
        ),
      )
      .groupBy(schema.leaveCredits.leaveTypeId),
    db.query.employees.findFirst({ where: eq(employees.id, employeeId), columns: { joinedOn: true } }),
  ]);
  const month = year < today.slice(0, 4) ? 12 : year > today.slice(0, 4) ? 0 : Number(today.slice(5, 7));
  return types.map((t) => {
    const approved = used.find((u) => u.typeId === t.id && u.status === "approved")?.days ?? 0;
    const pending = used.find((u) => u.typeId === t.id && u.status === "pending")?.days ?? 0;
    const earned = t.creditOnly ? 0 : t.accrual === "monthly" ? Math.floor(((t.annualQuota * month) / 12) * 2) / 2 : t.annualQuota;
    const joinedBefore = (emp?.joinedOn ?? "") < `${year}-01-01`;
    const carried =
      t.carryForwardMax > 0 && joinedBefore
        ? Math.min(t.carryForwardMax, Math.max(0, t.annualQuota - (prevUsed.find((u) => u.typeId === t.id)?.days ?? 0)))
        : 0;
    const credited = credits.find((c) => c.typeId === t.id)?.days ?? 0;
    const entitled = earned + carried + credited;
    return { ...t, earned, carried, credited, entitled, used: approved, pending, remaining: entitled - approved - pending };
  });
}

/** Notifies someone. `title` is English with {placeholders}; it's translated into the reader's language when shown. */
export async function notify(employeeId: string, title: string, vars: Record<string, string | number> | null, href?: string) {
  const db = await getDb();
  await db.insert(schema.notifications).values({
    id: `nt_${crypto.randomUUID().slice(0, 12)}`,
    employeeId,
    title,
    vars: vars ? JSON.stringify(vars) : null,
    href: href ?? null,
  });
  // Also email it, in the person's own language, unless they've turned email alerts off.
  const person = await db.query.employees.findFirst({ where: eq(schema.employees.id, employeeId) });
  if (!person || !person.emailAlerts || person.status === "exited" || !person.passwordHash) return;
  const settings = await db.query.orgSettings.findFirst();
  if (settings?.isDemo) return;
  const lang = isLang(person.language) ? person.language : isLang(settings?.language) ? settings.language : "en";
  const t = makeT(await loadDict(lang));
  const line = t(title, vars ?? undefined);
  await sendEmail(db, {
    to: person.email,
    subject: line,
    kind: "alert",
    text: `${t("Hi {name},", { name: person.name.split(" ")[0]! })}\n\n${line}`,
    action: href ? { label: t("Open in HR+"), url: appUrl(href) } : undefined,
  });
}

export async function audit(actorId: string, action: string, entity: string, entityId: string, detail?: unknown) {
  const db = await getDb();
  await db.insert(schema.auditLog).values({
    id: `au_${crypto.randomUUID().slice(0, 12)}`,
    actorId,
    action,
    entity,
    entityId,
    detail: detail === undefined ? null : JSON.stringify(detail),
  });
  // Announce notable events to Slack, Teams and webhook subscribers.
  if (EVENTS[action]) {
    const actor = await db.query.employees.findFirst({ where: eq(employees.id, actorId), columns: { name: true } });
    await emitEvent(db, action, `${EVENTS[action]} by ${actor?.name ?? "someone"}`, { entity, id: entityId, actorId, detail: detail ?? null });
  }
}

/** Holidays observed at an office: country-wide ones plus that office's regional ones. */
export function holidayScope(office: { id: string; country: string } | null | undefined) {
  const h = schema.holidays;
  if (!office) return isNull(h.country);
  return and(or(isNull(h.country), eq(h.country, office.country)), or(isNull(h.officeId), eq(h.officeId, office.id)));
}

export async function holidaysFor(office: { id: string; country: string } | null | undefined) {
  const db = await getDb();
  return db.select().from(schema.holidays).where(holidayScope(office)).orderBy(schema.holidays.date);
}

/** Non-optional holiday dates for an office. */
export async function holidayDates(office: { id: string; country: string } | null | undefined) {
  const rows = await holidaysFor(office);
  return rows.filter((r) => !r.optional).map((r) => r.date);
}

/** An employee's office as a calendar: country, zone, weekend, holidays. */
export async function officeCalendar(officeId: string | null) {
  const db = await getDb();
  const office = officeId ? (await db.select().from(offices).where(eq(offices.id, officeId)).limit(1))[0] : undefined;
  const holidays = await holidayDates(office ?? null);
  return { office: office ?? null, weekend: office ? parseWeekend(office.weekend) : [0, 6], holidays };
}
