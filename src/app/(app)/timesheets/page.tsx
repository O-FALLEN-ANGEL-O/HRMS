import { and, desc, eq, gte, lte } from "drizzle-orm";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "@/components/link";
import { getDb, schema } from "@/db/client";
import { isPeopleTeam, requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { getFmt } from "@/lib/org";
import { fmtMinutes, pendingTimesheets, projectHours, week, weekDays, weekOf } from "@/lib/timesheets";
import { addDays } from "@/lib/utils";
import { Avatar, PageHeader, Panel, Pill, StatusPill } from "@/components/ui";
import { ApproveAll, ProjectDialog, ProjectToggle, ReviewRow, WeekGrid } from "./client";

export const metadata = { title: "Timesheets" };

export default async function TimesheetsPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const user = await requireUser();
  const [db, t, fmt, sp] = await Promise.all([getDb(), getT(), getFmt(), searchParams]);
  const today = fmt.today();
  const thisWeek = weekOf(today, fmt.cfg.weekStart);
  const raw = sp.week && /^\d{4}-\d{2}-\d{2}$/.test(sp.week) ? weekOf(sp.week, fmt.cfg.weekStart) : thisWeek;
  const start = raw > addDays(thisWeek, 7) ? thisWeek : raw < addDays(thisWeek, -7 * 52) ? addDays(thisWeek, -7 * 52) : raw;
  const days = weekDays(start);
  const canManage = isPeopleTeam(user) || user.role === "manager";
  const monthStart = `${today.slice(0, 7)}-01`;

  const [{ sheet, entries }, projects, att, review, history, hours] = await Promise.all([
    week(user.id, start),
    db.select().from(schema.projects).orderBy(schema.projects.code),
    db
      .select({ date: schema.attendance.date, checkIn: schema.attendance.checkIn, checkOut: schema.attendance.checkOut })
      .from(schema.attendance)
      .where(and(eq(schema.attendance.employeeId, user.id), gte(schema.attendance.date, days[0]!), lte(schema.attendance.date, days[6]!))),
    pendingTimesheets(user),
    db.select().from(schema.timesheets).where(eq(schema.timesheets.employeeId, user.id)).orderBy(desc(schema.timesheets.weekStart)).limit(8),
    canManage ? projectHours(monthStart, today) : new Map<string, { approved: number; submitted: number }>(),
  ]);
  const initial: Record<string, Record<string, number>> = {};
  for (const e of entries) (initial[e.projectId] ??= {})[e.date] = e.minutes;
  const clocked: Record<string, number> = {};
  for (const a of att) if (a.checkIn && a.checkOut) clocked[a.date] = Math.round((Date.parse(a.checkOut) - Date.parse(a.checkIn)) / 60000);
  const active = projects.filter((p) => p.active);
  const visibleProjects = isPeopleTeam(user) ? projects : projects.filter((p) => p.ownerId === user.id);
  const range = `${fmt.date(days[0]!, { day: "numeric", month: "short" })} – ${fmt.date(days[6]!, { day: "numeric", month: "short", year: "numeric" })}`;

  return (
    <>
      <PageHeader
        title={t("Timesheets")}
        description={t("Log time against projects each week. Your manager approves it; clocked hours show underneath for reference.")}
      />
      <div className="grid gap-6 2xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <Panel
            title={range}
            action={
              <span className="flex items-center gap-2">
                {sheet ? <StatusPill status={sheet.status === "draft" ? "draft" : sheet.status} /> : null}
                <Link href={`/timesheets?week=${addDays(start, -7)}`} scroll={false} aria-label={t("Previous week")} className="text-ink-2 hover:text-ink p-1">
                  <ChevronLeft className="size-4 rtl:rotate-180" aria-hidden />
                </Link>
                {start !== thisWeek ? (
                  <Link href="/timesheets" scroll={false} className="text-ink-2 text-xs underline">
                    {t("This week")}
                  </Link>
                ) : null}
                <Link href={`/timesheets?week=${addDays(start, 7)}`} scroll={false} aria-label={t("Next week")} className="text-ink-2 hover:text-ink p-1">
                  <ChevronRight className="size-4 rtl:rotate-180" aria-hidden />
                </Link>
              </span>
            }
          >
            {sheet?.status === "rejected" && sheet.note ? (
              <p className="bg-rose-soft text-rose mb-4 rounded-lg px-3 py-2 text-sm">{t("Sent back: {note}", { note: sheet.note })}</p>
            ) : null}
            {active.length ? (
              <WeekGrid
                key={start}
                weekStart={start}
                days={days}
                today={today}
                projects={projects.map((p) => ({ id: p.id, name: p.name, code: p.code, hue: p.hue }))}
                initial={initial}
                status={sheet?.status ?? null}
                clocked={clocked}
              />
            ) : (
              <p className="text-ink-2 text-sm">{t("No projects are open for time yet. A manager or HR can add one.")}</p>
            )}
          </Panel>

          {review.length ? (
            <Panel title={t("Waiting for your approval")} action={<ApproveAll ids={review.map((r) => r.s.id)} />} bodyClassName="p-0">
              <ul className="divide-line divide-y">
                {review.map((r) => (
                  <li key={r.s.id} className="space-y-2 px-5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-3">
                        <Avatar name={r.name} hue={r.hue} size={32} />
                        <span>
                          <span className="font-medium">{r.name}</span>
                          <span className="text-ink-3 block text-xs">
                            {t("Week of {date}", { date: fmt.date(r.s.weekStart, { day: "numeric", month: "short" }) })}
                          </span>
                        </span>
                      </span>
                      <Pill t={r.total > 50 * 60 ? "warn" : "info"}>{fmtMinutes(r.total)} h</Pill>
                    </div>
                    <p className="text-ink-2 text-sm">{r.byProject.map(([p, m]) => `${p} ${fmtMinutes(m)}`).join(" · ")}</p>
                    <ReviewRow id={r.s.id} />
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>

        <div className="min-w-0 space-y-6">
          <Panel title={t("Your recent weeks")} bodyClassName="p-0">
            {history.length ? (
              <ul className="divide-line divide-y text-sm">
                {history.map((h) => (
                  <li key={h.id} className="flex items-center justify-between px-5 py-2.5">
                    <Link href={`/timesheets?week=${h.weekStart}`} className="hover:underline">
                      {t("Week of {date}", { date: fmt.date(h.weekStart, { day: "numeric", month: "short" }) })}
                    </Link>
                    <StatusPill status={h.status} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ink-2 px-5 py-4 text-sm">{t("Nothing logged yet.")}</p>
            )}
          </Panel>
          {canManage ? (
            <Panel title={t("Projects")} action={<ProjectDialog />} bodyClassName="p-0">
              {visibleProjects.length ? (
                <ul className="divide-line divide-y text-sm">
                  {visibleProjects.map((p) => {
                    const h = hours.get(p.id);
                    return (
                      <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                        <span className={p.active ? "" : "opacity-50"}>
                          <span className="font-medium">{p.code}</span> {p.name}
                          <span className="text-ink-3 block text-xs">
                            {p.client ? `${p.client} · ` : ""}
                            {p.billable ? t("billable") : t("internal")} ·{" "}
                            {t("{h} h this month", { h: fmtMinutes((h?.approved ?? 0) + (h?.submitted ?? 0)) || "0" })}
                          </span>
                        </span>
                        <span className="flex gap-3">
                          <ProjectDialog project={{ id: p.id, name: p.name, code: p.code, client: p.client, billable: p.billable }} />
                          <ProjectToggle id={p.id} active={p.active} />
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-ink-2 px-5 py-4 text-sm">{t("No projects you own yet.")}</p>
              )}
            </Panel>
          ) : null}
        </div>
      </div>
    </>
  );
}
