import { and, eq, gte, inArray, or } from "drizzle-orm";
import { orgDbIfExists, schema, validOrgId } from "@/db/client";
import { holidayScope } from "@/lib/queries";
import { addDays, zonedIso } from "@/lib/utils";

/**
 * A person's calendar feed (iCalendar): their approved leave, published
 * shifts and office holidays, plus their team's leave if they manage people.
 * The URL contains a secret token; rotating it on My account stops old links.
 */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const [orgId, token] = (await params).token.replace(/\.ics$/, "").split(".");
  if (!validOrgId(orgId) || !token || token.length < 20) return new Response("Not found", { status: 404 });
  const db = await orgDbIfExists(orgId);
  if (!db) return new Response("Not found", { status: 404 });
  const me = await db.query.employees.findFirst({ where: eq(schema.employees.calendarToken, token) });
  if (!me || me.status === "exited") return new Response("Not found", { status: 404 });
  const office = me.officeId ? await db.query.offices.findFirst({ where: eq(schema.offices.id, me.officeId) }) : undefined;
  const since = addDays(new Date().toISOString().slice(0, 10), -60);
  const reports = await db.select({ id: schema.employees.id }).from(schema.employees).where(eq(schema.employees.managerId, me.id));
  const people = [me.id, ...reports.map((r) => r.id)];

  const [leave, holidays, shifts] = await Promise.all([
    db
      .select({ r: schema.leaveRequests, type: schema.leaveTypes.name, name: schema.employees.name })
      .from(schema.leaveRequests)
      .innerJoin(schema.leaveTypes, eq(schema.leaveRequests.leaveTypeId, schema.leaveTypes.id))
      .innerJoin(schema.employees, eq(schema.leaveRequests.employeeId, schema.employees.id))
      .where(and(inArray(schema.leaveRequests.employeeId, people), eq(schema.leaveRequests.status, "approved"), gte(schema.leaveRequests.endDate, since))),
    db
      .select()
      .from(schema.holidays)
      .where(and(holidayScope(office ?? null), gte(schema.holidays.date, since))),
    db
      .select({ date: schema.rosterEntries.date, name: schema.shifts.name, start: schema.shifts.start, end: schema.shifts.end })
      .from(schema.rosterEntries)
      .innerJoin(schema.shifts, eq(schema.rosterEntries.shiftId, schema.shifts.id))
      .where(and(eq(schema.rosterEntries.employeeId, me.id), eq(schema.rosterEntries.published, true), gte(schema.rosterEntries.date, since))),
  ]);

  const tz = office?.timezone ?? "UTC";
  const esc = (s: string) => s.replace(/[\;,]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
  const d = (s: string) => s.replace(/-/g, "");
  const dt = (iso: string) => iso.replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const stamp = dt(new Date().toISOString());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//HR+//Calendar//EN",
    "CALSCALE:GREGORIAN",
    `X-WR-CALNAME:${esc(`HR+ · ${me.name}`)}`,
    "X-PUBLISHED-TTL:PT1H",
  ];
  const event = (uid: string, props: string[]) => lines.push("BEGIN:VEVENT", `UID:${uid}@hr.praxel.space`, `DTSTAMP:${stamp}`, ...props, "END:VEVENT");
  for (const l of leave)
    event(`leave-${l.r.id}`, [
      `DTSTART;VALUE=DATE:${d(l.r.startDate)}`,
      `DTEND;VALUE=DATE:${d(addDays(l.r.endDate, 1))}`,
      `SUMMARY:${esc(l.r.employeeId === me.id ? l.type : `${l.name}: ${l.type}`)}`,
      "TRANSP:TRANSPARENT",
    ]);
  for (const h of holidays)
    event(`hol-${h.id}`, [
      `DTSTART;VALUE=DATE:${d(h.date)}`,
      `DTEND;VALUE=DATE:${d(addDays(h.date, 1))}`,
      `SUMMARY:${esc(h.optional ? `${h.name} (optional)` : h.name)}`,
      "TRANSP:TRANSPARENT",
    ]);
  for (const s of shifts) {
    const start = zonedIso(s.date, s.start, tz);
    const end = zonedIso(s.end <= s.start ? addDays(s.date, 1) : s.date, s.end, tz);
    event(`shift-${me.id}-${s.date}`, [`DTSTART:${dt(start)}`, `DTEND:${dt(end)}`, `SUMMARY:${esc(`${s.name} shift`)}`]);
  }
  lines.push("END:VCALENDAR");
  return new Response(lines.join("\r\n") + "\r\n", {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "cache-control": "private, max-age=900",
      "content-disposition": 'inline; filename="hrplus.ics"',
    },
  });
}
