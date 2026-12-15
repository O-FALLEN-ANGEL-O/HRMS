import "server-only";
import { and, eq, gte, inArray, lte, ne } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { getOrg } from "./org";
import { holidaysFor } from "./queries";
import { addDays, isWeekend, minutesIn } from "./utils";

/** How a day looks on the attendance calendar. */
export type DayState = "office" | "remote" | "field" | "half" | "leave" | "holiday" | "missing" | "partial" | "weekend" | "future" | "none";

export type CalDay = {
  date: string;
  state: DayState;
  hours: number | null;
  checkIn: string | null;
  checkOut: string | null;
  late: boolean;
  dayOff: boolean;
  shift: { name: string; start: string; end: string; hue: number } | null;
  leave: { type: string; half: boolean; status: "approved" | "pending" } | null;
  holiday: string | null;
  correction: "pending" | "approved" | "rejected" | null;
};

type Person = { id: string; officeId: string | null; joinedOn?: string | null };

const CORE_START = "11:00";
const HALF_DAY_HOURS = 4.5;

/** Pure day classification, shared by one person's calendar and the team grid. */
export function classify(input: {
  date: string;
  today: string;
  tz: string;
  weekend: number[];
  rostered: boolean;
  att?: { checkIn: string | null; checkOut: string | null; mode: "office" | "remote" | "field" };
  shift?: { shiftId: string | null; name: string | null; start: string | null; end: string | null; hue: number | null };
  leave?: { type: string; half: boolean; status: "approved" | "pending" };
  holiday?: string;
  correction?: CalDay["correction"];
  /** Before this date the person hadn't joined yet. */
  joinedOn?: string | null;
}): CalDay {
  const { date: d, today, att, shift, leave, holiday } = input;
  const hours = att?.checkIn && att.checkOut ? (Date.parse(att.checkOut) - Date.parse(att.checkIn)) / 3_600_000 : null;
  const dayOff = input.rostered ? !shift?.shiftId : isWeekend(d, input.weekend);
  const approvedLeave = leave?.status === "approved";
  let late = false;
  if (att?.checkIn) {
    const [h, m] = (shift?.start ?? CORE_START).split(":").map(Number) as [number, number];
    late = minutesIn(input.tz, new Date(att.checkIn)) > h * 60 + m + 5;
  }
  const state: DayState =
    input.joinedOn && d < input.joinedOn && !att?.checkIn
      ? "none"
      : att?.checkIn
        ? !att.checkOut && d !== today
          ? "partial"
          : (approvedLeave && leave!.half) || (hours !== null && hours < HALF_DAY_HOURS)
            ? "half"
            : att.mode
        : d > today
          ? approvedLeave
            ? "leave"
            : holiday && !input.rostered
              ? "holiday"
              : dayOff
                ? "weekend"
                : "future"
          : dayOff
            ? "weekend"
            : holiday && !input.rostered
              ? "holiday"
              : approvedLeave
                ? leave!.half
                  ? "half"
                  : "leave"
                : d === today
                  ? "future"
                  : "missing";
  return {
    date: d,
    state,
    hours,
    checkIn: att?.checkIn ?? null,
    checkOut: att?.checkOut ?? null,
    late,
    dayOff,
    shift: shift?.shiftId && shift.name ? { name: shift.name, start: shift.start!, end: shift.end!, hue: shift.hue ?? 210 } : null,
    leave: leave ?? null,
    holiday: holiday ?? null,
    correction: input.correction ?? null,
  };
}

/** Every day of `month` (YYYY-MM) for each person, in four queries whatever the team size. */
export async function monthFor(people: Person[], month: string, today: string): Promise<Map<string, CalDay[]>> {
  const out = new Map<string, CalDay[]>();
  if (!people.length) return out;
  const db = await getDb();
  const org = await getOrg();
  const first = `${month}-01`;
  const last = addDays(addDays(first, 31).slice(0, 7) + "-01", -1);
  const ids = people.map((p) => p.id);
  const [att, leave, roster, regs] = await Promise.all([
    db
      .select({
        employeeId: schema.attendance.employeeId,
        date: schema.attendance.date,
        checkIn: schema.attendance.checkIn,
        checkOut: schema.attendance.checkOut,
        mode: schema.attendance.mode,
      })
      .from(schema.attendance)
      .where(and(inArray(schema.attendance.employeeId, ids), gte(schema.attendance.date, first), lte(schema.attendance.date, last))),
    db
      .select({
        employeeId: schema.leaveRequests.employeeId,
        start: schema.leaveRequests.startDate,
        end: schema.leaveRequests.endDate,
        half: schema.leaveRequests.halfDay,
        status: schema.leaveRequests.status,
        type: schema.leaveTypes.name,
      })
      .from(schema.leaveRequests)
      .innerJoin(schema.leaveTypes, eq(schema.leaveRequests.leaveTypeId, schema.leaveTypes.id))
      .where(
        and(
          inArray(schema.leaveRequests.employeeId, ids),
          inArray(schema.leaveRequests.status, ["approved", "pending"]),
          lte(schema.leaveRequests.startDate, last),
          gte(schema.leaveRequests.endDate, first),
        ),
      ),
    db
      .select({
        employeeId: schema.rosterEntries.employeeId,
        date: schema.rosterEntries.date,
        shiftId: schema.rosterEntries.shiftId,
        name: schema.shifts.name,
        start: schema.shifts.start,
        end: schema.shifts.end,
        hue: schema.shifts.hue,
      })
      .from(schema.rosterEntries)
      .leftJoin(schema.shifts, eq(schema.rosterEntries.shiftId, schema.shifts.id))
      .where(
        and(
          inArray(schema.rosterEntries.employeeId, ids),
          eq(schema.rosterEntries.published, true),
          gte(schema.rosterEntries.date, first),
          lte(schema.rosterEntries.date, last),
        ),
      ),
    db
      .select({ employeeId: schema.regularizations.employeeId, date: schema.regularizations.date, status: schema.regularizations.status })
      .from(schema.regularizations)
      .where(
        and(
          inArray(schema.regularizations.employeeId, ids),
          gte(schema.regularizations.date, first),
          lte(schema.regularizations.date, last),
          ne(schema.regularizations.status, "rejected"),
        ),
      ),
  ]);

  // Holidays once per office.
  const holByOffice = new Map<string, Map<string, string>>();
  for (const officeId of new Set(people.map((p) => p.officeId ?? ""))) {
    const office = officeId ? org.officeById.get(officeId) : undefined;
    const rows = await holidaysFor(office ?? null);
    holByOffice.set(officeId, new Map(rows.filter((r) => !r.optional && r.date >= first && r.date <= last).map((r) => [r.date, r.name])));
  }

  for (const p of people) {
    const office = p.officeId ? org.officeById.get(p.officeId) : undefined;
    const tz = office?.timezone ?? org.timezone;
    const weekend = office?.weekendDays ?? [0, 6];
    const myRoster = new Map(roster.filter((r) => r.employeeId === p.id).map((r) => [r.date, r]));
    const rostered = myRoster.size > 0;
    const myAtt = new Map(att.filter((a) => a.employeeId === p.id).map((a) => [a.date, a]));
    const myLeave = leave.filter((l) => l.employeeId === p.id);
    const myRegs = new Map(regs.filter((r) => r.employeeId === p.id).map((r) => [r.date, r.status]));
    const hol = holByOffice.get(p.officeId ?? "")!;
    const days: CalDay[] = [];
    for (let d = first; d <= last; d = addDays(d, 1)) {
      const l = myLeave.find((x) => x.start <= d && x.end >= d && x.status === "approved") ?? myLeave.find((x) => x.start <= d && x.end >= d);
      days.push(
        classify({
          date: d,
          today,
          tz,
          weekend,
          rostered,
          att: myAtt.get(d),
          shift: myRoster.get(d),
          leave: l ? { type: l.type, half: l.half, status: l.status as "approved" | "pending" } : undefined,
          holiday: hol.get(d),
          correction: myRegs.get(d) ?? null,
          joinedOn: p.joinedOn,
        }),
      );
    }
    out.set(p.id, days);
  }
  return out;
}

/** A YYYY-MM from the URL, kept within a year back and two months ahead. */
export function clampMonth(raw: string | undefined | null, today: string) {
  const cur = today.slice(0, 7);
  if (!raw || !/^\d{4}-(0[1-9]|1[0-2])$/.test(raw)) return cur;
  const shift = (m: string, n: number) => {
    const [y, mo] = m.split("-").map(Number) as [number, number];
    const d = new Date(Date.UTC(y, mo - 1 + n, 1));
    return d.toISOString().slice(0, 7);
  };
  if (raw < shift(cur, -12)) return shift(cur, -12);
  if (raw > shift(cur, 2)) return shift(cur, 2);
  return raw;
}

export function monthShift(m: string, n: number) {
  const [y, mo] = m.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7);
}
