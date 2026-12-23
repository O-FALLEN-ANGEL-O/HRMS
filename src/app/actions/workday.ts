"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, lte, gte, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { assert, isPeopleTeam, requireUser } from "@/lib/auth";
import { approvalRules, approverAt, approverLabel, canDecide, nextStep, type ApproverKind } from "@/lib/approvals";
import { toBase } from "@/lib/format";
import { dateStr, formObject, run, timeStr, UserError } from "@/lib/action";
import { audit, leaveBalances, notify, officeCalendar } from "@/lib/queries";
import { currencyOf, getFmt, getOrg, todayFor, zoneOf } from "@/lib/org";
import { addDays, daysBetween, isWeekend, newId, workingDays, zonedIso } from "@/lib/utils";

const { attendance, leaveRequests, regularizations, expenses, employees, leaveTypes, shiftSwaps, rosterEntries } = schema;

function refresh(...paths: string[]) {
  for (const p of ["/home", "/approvals", ...paths]) revalidatePath(p);
  revalidatePath("/", "layout");
}

const first = (name: string) => name.split(" ")[0]!;

/* ---------------- Attendance ---------------- */

/** Metres between two points (haversine). */
function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

export async function clockIn(input: { mode: "office" | "remote" | "field"; lat?: number; lng?: number; selfie?: string }) {
  return run(async (t) => {
    const user = await requireUser();
    const mode = z.enum(["office", "remote", "field"]).parse(input.mode);
    const db = await getDb();
    const office = user.officeId ? await db.query.offices.findFirst({ where: eq(schema.offices.id, user.officeId) }) : undefined;
    // Geofence: office clock-ins must be within the office's radius (plus 50 m for GPS error).
    if (mode === "office" && office?.lat != null && office.lng != null && office.radiusM) {
      if (typeof input.lat !== "number" || typeof input.lng !== "number")
        throw new UserError(t("Allow location to clock in at the office, or pick Remote or Field."));
      const d = distanceM({ lat: input.lat, lng: input.lng }, { lat: office.lat, lng: office.lng });
      if (d > office.radiusM + 50)
        throw new UserError(
          t("You're about {n} m from {office}. Clock in when you're there, or pick Remote or Field.", { n: Math.round(d), office: office.name }),
        );
    }
    let selfie: string | null = null;
    if (office?.requireSelfie) {
      if (!input.selfie) throw new UserError(t("Your office asks for a photo at clock-in."));
      if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(input.selfie) || input.selfie.length > 80_000)
        throw new UserError(t("That photo didn't work. Try again."));
      selfie = input.selfie;
    }
    const today = await todayFor(user);
    const existing = await db.query.attendance.findFirst({ where: and(eq(attendance.employeeId, user.id), eq(attendance.date, today)) });
    if (existing?.checkIn && !existing.checkOut) throw new UserError(t("You're already clocked in."));
    if (existing?.checkOut) {
      // Resume after clocking out: reopen the day, keeping the first check-in.
      await db.update(attendance).set({ checkOut: null }).where(eq(attendance.id, existing.id));
      refresh("/attendance");
      return { message: t("Welcome back. Your day is open again.") };
    }
    await db.insert(attendance).values({
      id: newId("att"),
      employeeId: user.id,
      date: today,
      checkIn: new Date().toISOString(),
      mode,
      lat: typeof input.lat === "number" ? Math.round(input.lat * 1000) / 1000 : null,
      lng: typeof input.lng === "number" ? Math.round(input.lng * 1000) / 1000 : null,
      selfie,
    });
    refresh("/attendance", "/shifts");
    return {
      message: mode === "office" ? t("Clocked in at the office.") : mode === "remote" ? t("Clocked in, working remotely.") : t("Clocked in from the field."),
    };
  });
}

export async function clockOut() {
  return run(async (t) => {
    const user = await requireUser();
    const db = await getDb();
    const today = await todayFor(user);
    // A night shift clocks out the day after it started: close yesterday's open day too.
    const rows = await db
      .select()
      .from(attendance)
      .where(and(eq(attendance.employeeId, user.id), inArray(attendance.date, [today, addDays(today, -1)])));
    const open = rows.filter((r) => r.checkIn && !r.checkOut).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (!open) {
      if (rows.some((r) => r.date === today && r.checkOut)) throw new UserError(t("You've already clocked out."));
      throw new UserError(t("You haven't clocked in today."));
    }
    await db.update(attendance).set({ checkOut: new Date().toISOString() }).where(eq(attendance.id, open.id));
    refresh("/attendance", "/shifts");
    return { message: t("Clocked out. See you tomorrow.") };
  });
}

const regSchema = z
  .object({ date: dateStr, checkIn: timeStr, checkOut: timeStr, reason: z.string().min(8, "Add a short reason (at least 8 characters).").max(500) })
  .refine((v) => v.checkOut > v.checkIn, { message: "Clock-out must be after clock-in.", path: ["checkOut"] });

export async function requestRegularization(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireUser();
    const v = regSchema.parse(formObject(fd));
    const [today, zone, fmt] = await Promise.all([todayFor(user), zoneOf(user), getFmt()]);
    if (v.date >= today) throw new UserError(t("Pick a past day. Today you can clock in and out directly."));
    if (daysBetween(v.date, today) > 7) throw new UserError(t("Corrections can be raised for the last 7 days only."));
    const db = await getDb();
    const dup = await db.query.regularizations.findFirst({
      where: and(eq(regularizations.employeeId, user.id), eq(regularizations.date, v.date), eq(regularizations.status, "pending")),
    });
    if (dup) throw new UserError(t("You already have a pending correction for that day."));
    const id = newId("reg");
    await db.insert(regularizations).values({
      id,
      employeeId: user.id,
      date: v.date,
      checkIn: zonedIso(v.date, v.checkIn, zone),
      checkOut: zonedIso(v.date, v.checkOut, zone),
      reason: v.reason,
    });
    if (user.managerId)
      await notify(user.managerId, "{name} asked to correct attendance for {date}", { name: first(user.name), date: fmt.date(v.date) }, "/approvals");
    refresh("/attendance");
    return { message: t("Correction sent to your manager.") };
  });
}

/* ---------------- Time off ---------------- */

const leaveSchema = z
  .object({
    leaveTypeId: z.string().min(1, "Choose a leave type."),
    startDate: dateStr,
    endDate: dateStr,
    halfDay: z.enum(["on", "off"]).optional(),
    reason: z.string().min(3, "Add a reason.").max(400),
  })
  .refine((v) => v.endDate >= v.startDate, { message: "End date can't be before the start date.", path: ["endDate"] });

export async function applyLeave(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireUser();
    const v = leaveSchema.parse(formObject(fd));
    const db = await getDb();
    const [type, today, cal, fmt] = await Promise.all([
      db.query.leaveTypes.findFirst({ where: eq(leaveTypes.id, v.leaveTypeId) }),
      todayFor(user),
      officeCalendar(user.officeId),
      getFmt(),
    ]);
    if (!type) throw new UserError(t("That leave type doesn't exist."));
    if (type.country && user.office && type.country !== user.office.country) throw new UserError(t("That leave type isn't offered in your country."));
    if (v.startDate < addDays(today, -30)) throw new UserError(t("Leave can be backdated by 30 days at most."));
    const halfDay = v.halfDay === "on";
    if (halfDay && v.startDate !== v.endDate) throw new UserError(t("A half day must start and end on the same date."));
    if (type.noticeDays && v.startDate < addDays(today, type.noticeDays))
      throw new UserError(
        t(type.noticeDays === 1 ? "{type} needs {n} day of notice. Pick a later start date." : "{type} needs {n} days of notice. Pick a later start date.", {
          type: t(type.name),
          n: type.noticeDays,
        }),
      );
    if (!type.duringProbation && user.probationEndsOn && v.startDate <= user.probationEndsOn)
      throw new UserError(t("{type} can be taken after your probation ends on {date}.", { type: t(type.name), date: fmt.date(user.probationEndsOn) }));
    const working = workingDays(v.startDate, v.endDate, cal.holidays, cal.weekend);
    if (working === 0) throw new UserError(t("Those dates are all weekends or holidays, so no leave is needed."));
    // Sandwich rule: weekends and holidays inside the request count too.
    const days = halfDay ? 0.5 : type.countNonWorking ? daysBetween(v.startDate, v.endDate) + 1 : working;

    const overlap = await db.query.leaveRequests.findFirst({
      where: and(
        eq(leaveRequests.employeeId, user.id),
        inArray(leaveRequests.status, ["pending", "approved"]),
        lte(leaveRequests.startDate, v.endDate),
        gte(leaveRequests.endDate, v.startDate),
      ),
    });
    if (overlap) throw new UserError(t("This overlaps your {status} leave from {date}.", { status: t(overlap.status), date: fmt.date(overlap.startDate) }));

    if (type.paid && (type.annualQuota > 0 || type.creditOnly)) {
      const bal = (await leaveBalances(user.id, v.startDate.slice(0, 4), user.office?.country)).find((b) => b.id === type.id);
      if (bal && bal.remaining < days)
        throw new UserError(
          t(
            bal.remaining === 1
              ? "You have {n} day of {type} left. Choose unpaid leave or fewer days."
              : "You have {n} days of {type} left. Choose unpaid leave or fewer days.",
            { n: bal.remaining, type: t(type.name).toLowerCase() },
          ),
        );
    }

    const id = newId("lr");
    await db
      .insert(leaveRequests)
      .values({ id, employeeId: user.id, leaveTypeId: type.id, startDate: v.startDate, endDate: v.endDate, days, halfDay, reason: v.reason });
    await notifyApprovers(user, days === 1 ? "{name} requested {n} day of {type}" : "{name} requested {n} days of {type}", {
      name: first(user.name),
      n: days,
      type: type.name.toLowerCase(),
    });
    await audit(user.id, "leave.apply", "leave_request", id, { days });
    refresh("/time-off");
    return { message: t(days === 1 ? "Requested {n} day of {type}." : "Requested {n} days of {type}.", { n: days, type: t(type.name).toLowerCase() }) };
  });
}

/**
 * Comp-off: someone who worked on a weekend or holiday gets a day (or half a
 * day, under 4 hours) to take later. Checked against their attendance, so it's
 * granted straight away; expires after 90 days.
 */
export async function claimCompOff(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireUser();
    const v = z.object({ workedOn: dateStr, reason: z.string().trim().min(3, "Add what you worked on.").max(200) }).parse(formObject(fd));
    const db = await getDb();
    const [today, cal, fmt] = await Promise.all([todayFor(user), officeCalendar(user.officeId), getFmt()]);
    if (v.workedOn > today) throw new UserError(t("Pick a day you've already worked."));
    if (daysBetween(v.workedOn, today) > 30) throw new UserError(t("Claim comp-off within 30 days of working."));
    const dayOff = isWeekend(v.workedOn, cal.weekend) || cal.holidays.includes(v.workedOn);
    if (!dayOff) throw new UserError(t("{date} was a working day at your office.", { date: fmt.date(v.workedOn) }));
    const att = await db.query.attendance.findFirst({ where: and(eq(schema.attendance.employeeId, user.id), eq(schema.attendance.date, v.workedOn)) });
    if (!att?.checkIn)
      throw new UserError(t("There's no clock-in for {date}. Ask your manager to correct your attendance first.", { date: fmt.date(v.workedOn) }));
    const already = await db.query.leaveCredits.findFirst({
      where: and(eq(schema.leaveCredits.employeeId, user.id), eq(schema.leaveCredits.workedOn, v.workedOn)),
    });
    if (already) throw new UserError(t("You've already claimed comp-off for {date}.", { date: fmt.date(v.workedOn) }));
    const hours = att.checkOut ? (Date.parse(att.checkOut) - Date.parse(att.checkIn)) / 3_600_000 : 8;
    const days = hours < 4 ? 0.5 : 1;
    const country = user.office?.country ?? null;
    let type = (await db.query.leaveTypes.findMany()).find((lt) => lt.creditOnly && (lt.country === country || lt.country === null));
    if (!type) {
      const id = newId("lt");
      await db.insert(leaveTypes).values({ id, name: "Comp-off", code: "COMP", annualQuota: 0, paid: true, country, hue: 280, creditOnly: true });
      type = (await db.query.leaveTypes.findFirst({ where: eq(leaveTypes.id, id) }))!;
    }
    await db.insert(schema.leaveCredits).values({
      id: newId("lc"),
      employeeId: user.id,
      leaveTypeId: type.id,
      days,
      reason: v.reason,
      workedOn: v.workedOn,
      expiresOn: addDays(today, 90),
      status: "approved",
    });
    if (user.managerId)
      await notify(
        user.managerId,
        "{name} earned {n} day(s) of comp-off for working on {date}",
        { name: first(user.name), n: days, date: fmt.date(v.workedOn) },
        "/time-off",
      );
    await audit(user.id, "leave.compoff", "leave_credit", v.workedOn, { days });
    refresh("/time-off");
    return {
      message: t(days === 1 ? "{n} day of comp-off added. Use it within 90 days." : "{n} days of comp-off added. Use them within 90 days.", { n: days }),
    };
  });
}

export async function cancelLeave(id: string) {
  return run(async (t) => {
    const user = await requireUser();
    const db = await getDb();
    const r = await db.query.leaveRequests.findFirst({ where: eq(leaveRequests.id, id) });
    assert(r && r.employeeId === user.id, t("You can only cancel your own requests."));
    if (r.status !== "pending" && !(r.status === "approved" && r.startDate > (await todayFor(user))))
      throw new UserError(t("Only pending or upcoming leave can be cancelled."));
    await db.update(leaveRequests).set({ status: "cancelled" }).where(eq(leaveRequests.id, id));
    refresh("/time-off");
    return { message: t("Leave cancelled.") };
  });
}

/* ---------------- Expenses ---------------- */

const expenseSchema = z.object({
  category: z.enum(["travel", "meals", "internet", "equipment", "learning", "other"], { message: "Choose a category." }),
  amount: z.coerce.number({ message: "Enter an amount." }).positive("Enter an amount.").max(10_000_000, "That's too large for a single claim."),
  currency: z.string().regex(/^[A-Z]{3}$/, "Pick a currency."),
  spentOn: dateStr,
  description: z.string().min(4, "Describe what this was for.").max(300),
});

export async function submitExpense(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireUser();
    const v = expenseSchema.parse({ currency: await currencyOf(user), ...formObject(fd) });
    const [today, fmt] = await Promise.all([todayFor(user), getFmt()]);
    if (v.spentOn > today) throw new UserError(t("The date can't be in the future."));
    if (daysBetween(v.spentOn, today) > 30) throw new UserError(t("Claims must be filed within 30 days of spending."));
    const db = await getDb();
    const id = newId("exp");
    const amount = Math.round(v.amount * 100) / 100;
    // Same claim twice (double tap, or a retry after a dropped connection that had actually gone through).
    const twin = await db.query.expenses.findFirst({
      where: and(
        eq(expenses.employeeId, user.id),
        eq(expenses.amount, amount),
        eq(expenses.spentOn, v.spentOn),
        eq(expenses.category, v.category),
        gte(expenses.createdAt, new Date(Date.now() - 10 * 60_000).toISOString()),
      ),
    });
    if (twin) throw new UserError(t("You filed this same claim a moment ago, so it wasn't added twice. Check Expenses."));
    await db.insert(expenses).values({ id, employeeId: user.id, ...v, amount });
    const money = fmt.moneyExact(amount, v.currency);
    await notifyApprovers(user, "{name} filed a {amount} {category} expense", { name: first(user.name), amount: money, category: v.category });
    refresh("/expenses");
    return { message: t("Filed {amount} for approval.", { amount: money }) };
  });
}

/* ---------------- Approvals ---------------- */

/** Tells the manager (and their stand-in, if they're away) that a request is waiting. */
async function notifyApprovers(user: { managerId: string | null }, title: string, vars: Record<string, string | number>) {
  if (!user.managerId) return peopleTeamNotify(title, vars);
  await notify(user.managerId, title, vars, "/approvals");
  const db = await getDb();
  const mgr = await db.query.employees.findFirst({ where: eq(employees.id, user.managerId), columns: { delegateId: true, delegateUntil: true } });
  if (mgr?.delegateId && (mgr.delegateUntil ?? "") >= new Date().toISOString().slice(0, 10)) await notify(mgr.delegateId, title, vars, "/approvals");
}

async function peopleTeamNotify(title: string, vars: Record<string, string | number>, except?: string) {
  const db = await getDb();
  const team = await db
    .select({ id: employees.id })
    .from(employees)
    .where(and(inArray(employees.role, ["hr", "admin"]), ne(employees.status, "exited")));
  for (const p of team) if (p.id !== except) await notify(p.id, title, vars, "/approvals");
}

/** Tells whoever decides the next step that a request is waiting for them. */
async function notifyStep(
  emp: { id: string; managerId: string | null },
  who: ApproverKind,
  title: string,
  vars: Record<string, string | number>,
  link: string,
) {
  const db = await getDb();
  if (who === "skip" && emp.managerId) {
    const m = await db.query.employees.findFirst({ where: eq(employees.id, emp.managerId), columns: { managerId: true } });
    if (m?.managerId) {
      await notify(m.managerId, title, vars, link);
      return;
    }
  }
  const team = await db
    .select({ id: employees.id })
    .from(employees)
    .where(and(inArray(employees.role, who === "admin" ? ["admin"] : ["hr", "admin"]), ne(employees.status, "exited")));
  for (const p of team) if (p.id !== emp.id) await notify(p.id, title, vars, link);
}

function stepError(t: (s: string, v?: Record<string, string>) => string, who: "manager" | ApproverKind, fallback: string) {
  return who === "manager" ? fallback : t("This step needs approval from {who}.", { who: t(approverLabel(who)) });
}

const decisionSchema = z.object({ id: z.string(), decision: z.enum(["approved", "rejected"]), note: z.string().max(300).optional() });

async function loadSubject(employeeId: string) {
  const db = await getDb();
  const emp = await db.query.employees.findFirst({ where: eq(employees.id, employeeId) });
  if (!emp) throw new UserError("That employee no longer exists.");
  return emp;
}

export type ApprovalKind = "leave" | "regularization" | "expense" | "swap";

export async function decide(kind: ApprovalKind, input: { id: string; decision: "approved" | "rejected"; note?: string }) {
  return run(async (t) => {
    const user = await requireUser();
    const v = decisionSchema.parse(input);
    const db = await getDb();
    const fmt = await getFmt();
    const decidedAt = new Date().toISOString();
    const verb = v.decision === "approved" ? "approved" : "declined";
    const notAllowed = t("Only their manager or the People team can decide this.");

    if (kind === "leave") {
      const r = await db.query.leaveRequests.findFirst({ where: eq(leaveRequests.id, v.id) });
      if (!r || r.status !== "pending") throw new UserError(t("This request was already handled."));
      const emp = await loadSubject(r.employeeId);
      const rules = await approvalRules();
      assert(await canDecide(user, emp, r.step, r.firstApproverId, "leave", rules), stepError(t, approverAt("leave", rules, r.step), notAllowed));
      const next = v.decision === "approved" ? await nextStep(user, emp, "leave", r.step, r.days, rules) : null;
      if (next) {
        const who = approverAt("leave", rules, next);
        await db.update(leaveRequests).set({ step: next, firstApproverId: user.id }).where(eq(leaveRequests.id, v.id));
        await notifyStep(
          emp,
          who as ApproverKind,
          r.days === 1 ? "{name}'s {n} day of leave needs your approval" : "{name}'s {n} days of leave need your approval",
          { name: first(emp.name), n: r.days },
          "/approvals",
        );
        await notify(
          emp.id,
          "{name} approved your leave from {date}; it now goes to {who}",
          { name: first(user.name), date: fmt.date(r.startDate), who: t(approverLabel(who)) },
          "/time-off",
        );
        await audit(user.id, `leave.approved_step${r.step}`, "leave_request", v.id);
        refresh("/time-off");
        return { message: t("Approved. It now goes to {who}.", { who: t(approverLabel(who)) }) };
      }
      await db
        .update(leaveRequests)
        .set({ status: v.decision, approverId: user.id, decidedAt, decisionNote: v.note || null })
        .where(eq(leaveRequests.id, v.id));
      await notify(emp.id, `{name} ${verb} your leave from {date}`, { name: first(user.name), date: fmt.date(r.startDate) }, "/time-off");
      await audit(user.id, `leave.${v.decision}`, "leave_request", v.id);
      refresh("/time-off", "/shifts");
      return { message: t(`Leave ${verb} for {name}.`, { name: first(emp.name) }) };
    }

    if (kind === "regularization") {
      const r = await db.query.regularizations.findFirst({ where: eq(regularizations.id, v.id) });
      if (!r || r.status !== "pending") throw new UserError(t("This request was already handled."));
      const emp = await loadSubject(r.employeeId);
      assert(await canDecide(user, emp, 1), notAllowed);
      await db.update(regularizations).set({ status: v.decision, approverId: user.id, decidedAt }).where(eq(regularizations.id, v.id));
      if (v.decision === "approved") {
        const existing = await db.query.attendance.findFirst({ where: and(eq(attendance.employeeId, emp.id), eq(attendance.date, r.date)) });
        if (existing) await db.update(attendance).set({ checkIn: r.checkIn, checkOut: r.checkOut, note: "Corrected" }).where(eq(attendance.id, existing.id));
        else
          await db
            .insert(attendance)
            .values({ id: newId("att"), employeeId: emp.id, date: r.date, checkIn: r.checkIn, checkOut: r.checkOut, mode: "office", note: "Corrected" });
      }
      await notify(emp.id, `{name} ${verb} your attendance correction for {date}`, { name: first(user.name), date: fmt.date(r.date) }, "/attendance");
      await audit(user.id, `regularization.${v.decision}`, "regularization", v.id);
      refresh("/attendance");
      return { message: t(`Attendance correction ${verb}.`) };
    }

    if (kind === "swap") {
      const r = await db.query.shiftSwaps.findFirst({ where: eq(shiftSwaps.id, v.id) });
      if (!r || r.status !== "pending") throw new UserError(t("This request was already handled."));
      const emp = await loadSubject(r.requesterId);
      assert(await canDecide(user, emp, 1), notAllowed);
      if (v.decision === "approved") {
        // Swap the two people's roster entries for that day.
        const [mine, theirs] = await Promise.all([
          db.query.rosterEntries.findFirst({ where: and(eq(rosterEntries.employeeId, r.requesterId), eq(rosterEntries.date, r.date)) }),
          db.query.rosterEntries.findFirst({ where: and(eq(rosterEntries.employeeId, r.withId), eq(rosterEntries.date, r.date)) }),
        ]);
        const now = new Date().toISOString();
        await db.batch([
          db
            .insert(rosterEntries)
            .values({
              id: newId("ro"),
              employeeId: r.requesterId,
              date: r.date,
              shiftId: theirs?.shiftId ?? null,
              published: true,
              note: "Swapped",
              updatedBy: user.id,
            })
            .onConflictDoUpdate({
              target: [rosterEntries.employeeId, rosterEntries.date],
              set: { shiftId: theirs?.shiftId ?? null, note: "Swapped", updatedBy: user.id, updatedAt: now, published: true },
            }),
          db
            .insert(rosterEntries)
            .values({
              id: newId("ro"),
              employeeId: r.withId,
              date: r.date,
              shiftId: mine?.shiftId ?? null,
              published: true,
              note: "Swapped",
              updatedBy: user.id,
            })
            .onConflictDoUpdate({
              target: [rosterEntries.employeeId, rosterEntries.date],
              set: { shiftId: mine?.shiftId ?? null, note: "Swapped", updatedBy: user.id, updatedAt: now, published: true },
            }),
          db.update(shiftSwaps).set({ status: "approved", approverId: user.id, decidedAt }).where(eq(shiftSwaps.id, v.id)),
        ]);
        await notify(r.withId, "{name} approved your shift swap on {date}", { name: first(user.name), date: fmt.date(r.date) }, "/shifts");
      } else {
        await db.update(shiftSwaps).set({ status: "rejected", approverId: user.id, decidedAt }).where(eq(shiftSwaps.id, v.id));
      }
      await notify(emp.id, `{name} ${verb} your shift swap on {date}`, { name: first(user.name), date: fmt.date(r.date) }, "/shifts");
      await audit(user.id, `swap.${v.decision}`, "shift_swap", v.id);
      refresh("/shifts");
      return { message: t(`Shift swap ${verb}.`) };
    }

    const r = await db.query.expenses.findFirst({ where: eq(expenses.id, v.id) });
    if (!r || r.status !== "pending") throw new UserError(t("This claim was already handled."));
    const emp = await loadSubject(r.employeeId);
    const rules = await approvalRules();
    assert(await canDecide(user, emp, r.step, r.firstApproverId, "expense", rules), stepError(t, approverAt("expense", rules, r.step), notAllowed));
    const money = fmt.moneyExact(r.amount, r.currency);
    if (v.decision === "approved") {
      const org = await getOrg();
      const inBase = toBase(r.amount, r.currency, org.currency, org.fx);
      const next = await nextStep(user, emp, "expense", r.step, Number.isFinite(inBase) ? inBase : Infinity, rules);
      if (next) {
        const who = approverAt("expense", rules, next);
        await db.update(expenses).set({ step: next, firstApproverId: user.id }).where(eq(expenses.id, v.id));
        await notifyStep(emp, who as ApproverKind, "{name}'s {amount} expense needs your approval", { name: first(emp.name), amount: money }, "/approvals");
        await notify(
          emp.id,
          "{name} approved your {amount} expense; it now goes to {who}",
          { name: first(user.name), amount: money, who: t(approverLabel(who)) },
          "/expenses",
        );
        await audit(user.id, `expense.approved_step${r.step}`, "expense", v.id);
        refresh("/expenses");
        return { message: t("Approved. It now goes to {who}.", { who: t(approverLabel(who)) }) };
      }
    }
    await db.update(expenses).set({ status: v.decision, approverId: user.id, decidedAt }).where(eq(expenses.id, v.id));
    await notify(emp.id, `{name} ${verb} your {amount} expense`, { name: first(user.name), amount: money }, "/expenses");
    await audit(user.id, `expense.${v.decision}`, "expense", v.id);
    refresh("/expenses");
    return { message: t(`{amount} claim ${verb}.`, { amount: money }) };
  });
}

/** Approve every pending item of one kind that this user can decide. */
export async function approveAll(kind: ApprovalKind, ids: string[]) {
  const results = [];
  for (const id of ids.slice(0, 50)) results.push(await decide(kind, { id, decision: "approved" }));
  const ok = results.filter((r) => r.ok).length;
  return ok === ids.length
    ? { ok: true as const, message: `Approved ${ok}.` }
    : { ok: false as const, error: `Approved ${ok} of ${ids.length}; the rest were already handled.` };
}

/* ---------------- Biometric / device punches ---------------- */

/**
 * Imports punches exported from a biometric or door device: one line per punch,
 * `employee_code,timestamp` (ISO, or "YYYY-MM-DD HH:MM" in the person's office
 * time). The first punch of a day is the clock-in and the last the clock-out.
 */
export async function importPunches(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireUser();
    assert(isPeopleTeam(user), t("Only the People team can import attendance."));
    const file = fd.get("file");
    const text = file instanceof File && file.size ? await file.text() : String(fd.get("text") ?? "");
    if (!text.trim()) throw new UserError(t("Choose a file or paste the punches."));
    if (text.length > 2_000_000) throw new UserError(t("That file is too large. Split it by month."));
    const db = await getDb();
    const people = await db.select({ id: employees.id, code: employees.code, officeId: employees.officeId }).from(employees);
    const byCode = new Map(people.map((p) => [p.code.toUpperCase(), p]));
    const org = await getOrg();
    const tzOf = (officeId: string | null) => (officeId ? org.officeById.get(officeId)?.timezone : undefined) ?? org.timezone;

    const days = new Map<string, { employeeId: string; date: string; punches: string[] }>();
    let skipped = 0;
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || /^(employee|code|emp)/i.test(line)) continue;
      const [codeRaw, ts] = line.split(/[,;\t]/).map((x) => x?.trim().replace(/^"|"$/g, ""));
      const p = byCode.get((codeRaw ?? "").toUpperCase());
      if (!p || !ts) {
        skipped++;
        continue;
      }
      const tz = tzOf(p.officeId);
      let iso: string;
      const local = ts.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::\d{2})?$/);
      if (local) iso = zonedIso(local[1]!, local[2]!, tz);
      else if (!Number.isNaN(Date.parse(ts))) iso = new Date(ts).toISOString();
      else {
        skipped++;
        continue;
      }
      const date = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
      const key = `${p.id}|${date}`;
      const d = days.get(key) ?? { employeeId: p.id, date, punches: [] };
      d.punches.push(iso);
      days.set(key, d);
    }
    if (!days.size) throw new UserError(t("No punches matched an employee code. Use employee_code,timestamp per line."));

    let written = 0;
    for (const d of days.values()) {
      d.punches.sort();
      const first = d.punches[0]!;
      const last = d.punches.length > 1 ? d.punches.at(-1)! : null;
      const existing = await db.query.attendance.findFirst({ where: and(eq(attendance.employeeId, d.employeeId), eq(attendance.date, d.date)) });
      if (existing) {
        const checkIn = existing.checkIn && existing.checkIn < first ? existing.checkIn : first;
        const checkOut = [existing.checkOut, last].filter(Boolean).sort().at(-1) ?? null;
        await db.update(attendance).set({ checkIn, checkOut, source: "device" }).where(eq(attendance.id, existing.id));
      } else {
        await db.insert(attendance).values({
          id: newId("att"),
          employeeId: d.employeeId,
          date: d.date,
          checkIn: first,
          checkOut: last,
          mode: "office",
          source: "device",
          note: "Device",
        });
      }
      written++;
    }
    await audit(user.id, "attendance.import", "attendance", String(written), { skipped });
    refresh("/attendance");
    return {
      message: skipped
        ? t("Imported {n} day(s) of attendance. {skipped} line(s) were skipped (unknown code or time).", { n: written, skipped })
        : t("Imported {n} day(s) of attendance.", { n: written }),
    };
  });
}
