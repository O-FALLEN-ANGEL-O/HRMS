import { getOrg } from "@/lib/org";
import { clockPolicy } from "@/lib/attendance";
import Link from "@/components/link";
import { Suspense } from "react";
import { and, desc, eq, gte, lte, inArray, ne, sql } from "drizzle-orm";
import { Download } from "lucide-react";
import { getDb, schema } from "@/db/client";
import { requireUser, isPeopleTeam } from "@/lib/auth";
import { holidayDates } from "@/lib/queries";
import { getFmt } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { ClockCard } from "@/components/clock-card";
import { Avatar, Button, PageHeader, Panel, Pill, StatusPill } from "@/components/ui";
import { addDays, isWeekend, minutesIn, todayIn } from "@/lib/utils";
import { shiftMinutes } from "@/lib/shifts";
import { CorrectionDialog, ImportPunches } from "./client";
import { AttendanceCalendar } from "./calendar";
import { TeamCalendar } from "./team-calendar";
import { clampMonth, monthFor, monthShift } from "@/lib/calendar";

export const metadata = { title: "Attendance" };

export default async function AttendancePage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const user = await requireUser();
  const db = await getDb();
  const [fmt, t, sp] = await Promise.all([getFmt(), getT(), searchParams]);
  const tz = fmt.cfg.timeZone;
  const today = fmt.today();
  const month = clampMonth(sp.month, today);
  const monthStart = `${month}-01`;
  const prev = monthShift(month, -1) === clampMonth(monthShift(month, -1), today) ? monthShift(month, -1) : null;
  const next = monthShift(month, 1) === clampMonth(monthShift(month, 1), today) ? monthShift(month, 1) : null;

  const [cal, todayRow, hol, corrections, shiftToday] = await Promise.all([
    monthFor([{ id: user.id, officeId: user.officeId, joinedOn: user.joinedOn }], month, today),
    db.query.attendance.findFirst({ where: and(eq(schema.attendance.employeeId, user.id), eq(schema.attendance.date, today)) }),
    holidayDates(user.office),
    db.select().from(schema.regularizations).where(eq(schema.regularizations.employeeId, user.id)).orderBy(desc(schema.regularizations.createdAt)).limit(6),
    db
      .select({ shiftId: schema.rosterEntries.shiftId, start: schema.shifts.start, end: schema.shifts.end, name: schema.shifts.name })
      .from(schema.rosterEntries)
      .leftJoin(schema.shifts, eq(schema.rosterEntries.shiftId, schema.shifts.id))
      .where(and(eq(schema.rosterEntries.employeeId, user.id), eq(schema.rosterEntries.published, true), eq(schema.rosterEntries.date, today)))
      .then((r) => r[0]),
  ]);
  const days = cal.get(user.id) ?? [];
  const rostered = days.some((d) => d.shift) || !!shiftToday;
  let overtime = 0;
  for (const d of days) if (d.hours !== null && d.shift) overtime += Math.max(0, d.hours * 60 - shiftMinutes(d.shift.start, d.shift.end)) / 60;
  const worked = days.filter((d) => d.hours !== null);
  const avg = worked.length ? worked.reduce((s, d) => s + d.hours!, 0) / worked.length : 0;
  const missing = days.filter((d) => (d.state === "missing" || d.state === "partial") && d.correction !== "pending");

  // Team today (managers see reports, People team sees everyone), in each person's own time zone.
  const showTeam = isPeopleTeam(user) || user.reportCount > 0;
  let team: {
    id: string;
    name: string;
    hue: number;
    title: string;
    tz: string;
    city: string | null;
    checkIn: string | null;
    checkOut: string | null;
    mode: string | null;
    selfieId: string | null;
    officeId: string | null;
    joinedOn: string;
    device: boolean;
    leave: boolean;
  }[] = [];
  if (showTeam) {
    const people = await db
      .select({
        id: schema.employees.id,
        name: schema.employees.name,
        hue: schema.employees.hue,
        title: schema.employees.title,
        tz: schema.offices.timezone,
        city: schema.offices.city,
        officeId: schema.employees.officeId,
        joinedOn: schema.employees.joinedOn,
      })
      .from(schema.employees)
      .leftJoin(schema.offices, eq(schema.employees.officeId, schema.offices.id))
      .where(isPeopleTeam(user) ? ne(schema.employees.status, "exited") : eq(schema.employees.managerId, user.id))
      .orderBy(schema.employees.name);
    const ids = people.map((p) => p.id);
    // "Today" differs by office; look at the last two days and pick each person's local today.
    const [att, lv] = await Promise.all([
      ids.length
        ? db
            .select({
              id: schema.attendance.id,
              employeeId: schema.attendance.employeeId,
              date: schema.attendance.date,
              checkIn: schema.attendance.checkIn,
              checkOut: schema.attendance.checkOut,
              mode: schema.attendance.mode,
              source: schema.attendance.source,
              hasSelfie: sql<number>`${schema.attendance.selfie} IS NOT NULL`,
            })
            .from(schema.attendance)
            .where(and(inArray(schema.attendance.date, [addDays(today, -1), today, addDays(today, 1)]), inArray(schema.attendance.employeeId, ids)))
        : [],
      ids.length
        ? db
            .select({ employeeId: schema.leaveRequests.employeeId })
            .from(schema.leaveRequests)
            .where(
              and(
                inArray(schema.leaveRequests.employeeId, ids),
                eq(schema.leaveRequests.status, "approved"),
                lte(schema.leaveRequests.startDate, today),
                gte(schema.leaveRequests.endDate, today),
              ),
            )
        : [],
    ]);
    team = people
      .filter((p) => p.id !== user.id)
      .map((p) => {
        const ptz = p.tz ?? tz;
        const local = todayIn(ptz);
        const a = att.find((x) => x.employeeId === p.id && x.date === local);
        return {
          ...p,
          tz: ptz,
          checkIn: a?.checkIn ?? null,
          checkOut: a?.checkOut ?? null,
          mode: a?.mode ?? null,
          selfieId: a?.hasSelfie ? a.id : null,
          device: a?.source === "device",
          leave: lv.some((l) => l.employeeId === p.id),
        };
      });
  }
  const inCount = team.filter((x) => x.checkIn).length;
  const roster = team.slice(0, 60);
  const teamCal = showTeam ? await monthFor(roster, month, today) : new Map();

  return (
    <>
      <PageHeader
        title={t("Attendance")}
        description={
          rostered
            ? t("Clock in when your shift starts and out when it ends. Times are in {zone}.", { zone: fmt.zoneName() })
            : t("Clock in when you start, out when you finish. Core hours are 11:00 to 16:00 {zone}.", { zone: fmt.zoneName() })
        }
        actions={
          <>
            {isPeopleTeam(user) ? <ImportPunches /> : null}
            {isPeopleTeam(user) ? (
              <Button asChild variant="outline">
                <a href={`/api/export/attendance?month=${month}`} download>
                  <Download aria-hidden /> {t("Export {month}", { month: fmt.date(monthStart, { month: "long" }) })}
                </a>
              </Button>
            ) : null}
            <Suspense>
              <CorrectionDialog today={today} suggest={missing.at(-1)?.date ?? addDays(today, -1)} />
            </Suspense>
          </>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
        <Panel className="flex flex-col" bodyClassName="flex flex-1 items-center p-6">
          <ClockCard
            today={todayRow ? { checkIn: todayRow.checkIn, checkOut: todayRow.checkOut, mode: todayRow.mode } : null}
            isWorkday={rostered ? !!shiftToday?.shiftId : !isWeekend(today, fmt.cfg.weekend) && !hol.includes(today)}
            holiday={!rostered && hol.includes(today) ? "Public holiday" : null}
            shift={shiftToday?.name ? { name: shiftToday.name, start: shiftToday.start!, end: shiftToday.end! } : null}
            policy={clockPolicy(user.officeId ? (await getOrg()).officeById.get(user.officeId) : undefined)}
          />
        </Panel>
        <Panel>
          <AttendanceCalendar days={days} month={month} today={today} prev={prev} next={next} self basePath="/attendance" />
          <dl className="border-line mt-4 grid grid-cols-3 gap-4 border-t pt-4 text-sm">
            <div>
              <dt className="text-ink-2">{t("Average day")}</dt>
              <dd className="font-display tabular text-xl font-semibold">
                {avg ? `${Math.floor(avg)}h ${String(Math.round((avg % 1) * 60)).padStart(2, "0")}m` : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-ink-2">{t("Overtime")}</dt>
              <dd className="font-display tabular text-xl font-semibold">
                {rostered ? `${Math.floor(overtime)}h ${String(Math.round((overtime % 1) * 60)).padStart(2, "0")}m` : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-ink-2">{t("To correct")}</dt>
              <dd className={`font-display tabular text-xl font-semibold ${missing.length ? "text-rose" : ""}`}>{missing.length}</dd>
            </div>
          </dl>
        </Panel>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        {showTeam ? (
          <Panel
            title={isPeopleTeam(user) ? t("Everyone today") : t("Your team today")}
            action={<span className="text-ink-2 tabular text-sm">{t("{n} of {total} in", { n: inCount, total: team.length })}</span>}
            bodyClassName="p-0"
          >
            <ul className="divide-line max-h-[420px] divide-y overflow-y-auto">
              {team.map((p) => (
                <li key={p.id} className="flex items-center gap-3 px-5 py-2.5">
                  <Avatar name={p.name} hue={p.hue} size={30} />
                  <Link href={`/people/${p.id}`} className="min-w-0 flex-1 text-sm hover:underline">
                    <span className="block truncate font-medium">{p.name}</span>
                    <span className="text-ink-3 block truncate text-xs">
                      {p.title}
                      {p.city ? ` · ${p.city}` : ""}
                    </span>
                  </Link>
                  {p.leave ? (
                    <Pill t="good">{t("On leave")}</Pill>
                  ) : p.checkIn ? (
                    <>
                      {p.selfieId ? (
                        <a href={`/api/selfie/${p.selfieId}`} target="_blank" rel="noopener" title={t("Clock-in selfie")}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={`/api/selfie/${p.selfieId}`}
                            alt={t("Clock-in selfie of {name}", { name: p.name })}
                            width={30}
                            height={30}
                            loading="lazy"
                            className="size-[30px] rounded-md object-cover"
                          />
                        </a>
                      ) : null}
                      <span className="tabular text-end text-sm">
                        {fmt.time(p.checkIn, p.tz)}
                        {p.checkOut ? ` – ${fmt.time(p.checkOut, p.tz)}` : ""}
                        <span className="text-ink-3 block text-xs">
                          {t(p.mode === "office" ? "Office" : p.mode === "remote" ? "Remote" : "Field")}
                          {p.device ? ` · ${t("Device")}` : ""}
                          {p.tz !== tz ? ` · ${fmt.zoneName(p.tz)}` : ""}
                        </span>
                      </span>
                    </>
                  ) : (
                    <Pill>{t("Not in yet")}</Pill>
                  )}
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}
        <Panel title={t("Your corrections")} bodyClassName="p-0" className={showTeam ? "" : "xl:col-span-2"}>
          {corrections.length ? (
            <ul className="divide-line divide-y">
              {corrections.map((c) => (
                <li key={c.id} className="flex items-start justify-between gap-3 px-5 py-3 text-sm">
                  <div>
                    <p className="font-medium">
                      {fmt.date(c.date, { weekday: "short", day: "numeric", month: "short" })}, {fmt.time(c.checkIn)} – {fmt.time(c.checkOut)}
                    </p>
                    <p className="text-ink-2">{c.reason}</p>
                  </div>
                  <StatusPill status={c.status} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-ink-2 px-5 py-6 text-sm">
              {t("Forgot to clock in or out? Raise a correction for any of the last 7 days and your manager will review it.")}
            </p>
          )}
        </Panel>
      </div>
      {showTeam && roster.length ? (
        <div className="mt-6">
          <TeamCalendar
            people={roster}
            cal={teamCal}
            month={month}
            today={today}
            prev={prev}
            next={next}
            title={isPeopleTeam(user) ? t("Company calendar") : t("Team calendar")}
          />
        </div>
      ) : null}
    </>
  );
}
