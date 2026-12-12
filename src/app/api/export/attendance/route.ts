import { and, eq, like } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { getCurrentUser, isPeopleTeam } from "@/lib/auth";
import { getOrg } from "@/lib/org";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first.", { status: 401 });
  if (!isPeopleTeam(user)) return new Response("Only the People team can export attendance.", { status: 403 });
  const month = new URL(req.url).searchParams.get("month") ?? "";
  if (!/^\d{4}-\d{2}$/.test(month)) return new Response("Use ?month=YYYY-MM", { status: 400 });

  const db = await getDb();
  const rows = await db
    .select({
      code: schema.employees.code,
      name: schema.employees.name,
      date: schema.attendance.date,
      checkIn: schema.attendance.checkIn,
      checkOut: schema.attendance.checkOut,
      mode: schema.attendance.mode,
      note: schema.attendance.note,
      office: schema.offices.name,
      tz: schema.offices.timezone,
    })
    .from(schema.attendance)
    .innerJoin(schema.employees, eq(schema.attendance.employeeId, schema.employees.id))
    .leftJoin(schema.offices, eq(schema.employees.officeId, schema.offices.id))
    .where(and(like(schema.attendance.date, `${month}-%`)))
    .orderBy(schema.attendance.date, schema.employees.name);

  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const hours = (a: string | null, b: string | null) => (a && b ? ((Date.parse(b) - Date.parse(a)) / 3_600_000).toFixed(2) : "");
  const org = await getOrg();
  // Times are local to each person's office, 24-hour.
  const local = (iso: string | null, tz: string | null) =>
    iso ? new Intl.DateTimeFormat("en-GB", { timeZone: tz ?? org.timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso)) : "";
  const csv = [
    ["Employee ID", "Name", "Office", "Time zone", "Date", "In (local)", "Out (local)", "Hours", "Mode", "Note"].join(","),
    ...rows.map((r) =>
      [r.code, r.name, r.office, r.tz ?? org.timezone, r.date, local(r.checkIn, r.tz), local(r.checkOut, r.tz), hours(r.checkIn, r.checkOut), r.mode, r.note]
        .map(esc)
        .join(","),
    ),
  ].join("\n");

  return new Response(csv, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="attendance-${month}.csv"` },
  });
}
