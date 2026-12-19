import { and, desc, eq, inArray } from "drizzle-orm";
import { GraduationCap } from "lucide-react";
import Link from "@/components/link";
import { getDb, schema } from "@/db/client";
import { isPeopleTeam, requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { courseStats, refreshFor } from "@/lib/learning";
import { getFmt, getOrg } from "@/lib/org";
import { approvableEmployeeIds } from "@/lib/queries";
import { EmptyState, PageHeader, Panel, Pill } from "@/components/ui";
import { NewCourse } from "./client";

export const metadata = { title: "Learning" };

export default async function LearningPage() {
  const user = await requireUser();
  const [db, t, fmt, org] = await Promise.all([getDb(), getT(), getFmt(), getOrg()]);
  const today = fmt.today();
  await refreshFor(user, today);
  const hr = isPeopleTeam(user);
  const team = hr ? null : user.reportCount > 0 ? await approvableEmployeeIds(user) : [];
  const [mine, courses, departments, stats, teamRows] = await Promise.all([
    db
      .select({ a: schema.courseAssignments, c: schema.courses })
      .from(schema.courseAssignments)
      .innerJoin(schema.courses, eq(schema.courseAssignments.courseId, schema.courses.id))
      .where(eq(schema.courseAssignments.employeeId, user.id))
      .orderBy(schema.courseAssignments.dueOn),
    hr ? db.select().from(schema.courses).where(eq(schema.courses.archived, false)).orderBy(desc(schema.courses.createdAt)) : [],
    hr ? db.select({ id: schema.departments.id, name: schema.departments.name }).from(schema.departments).orderBy(schema.departments.name) : [],
    hr ? courseStats(null, today) : new Map(),
    team && team.length
      ? db
          .select({
            name: schema.employees.name,
            id: schema.employees.id,
            title: schema.courses.title,
            courseId: schema.courses.id,
            due: schema.courseAssignments.dueOn,
          })
          .from(schema.courseAssignments)
          .innerJoin(schema.courses, eq(schema.courseAssignments.courseId, schema.courses.id))
          .innerJoin(schema.employees, eq(schema.courseAssignments.employeeId, schema.employees.id))
          .where(and(inArray(schema.courseAssignments.employeeId, team), eq(schema.courses.mandatory, true)))
      : [],
  ]);
  const open = mine.filter((m) => !m.a.completedAt && !m.c.archived);
  const done = mine.filter((m) => m.a.completedAt);
  const teamLate = (teamRows as { name: string; id: string; title: string; courseId: string; due: string }[]).filter((r) => r.due < today);

  const row = (m: (typeof mine)[number]) => {
    const late = !m.a.completedAt && m.a.dueOn < today;
    return (
      <li key={m.a.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <div className="min-w-0">
          <Link href={`/learning/${m.c.id}`} className="font-medium hover:underline">
            {m.c.title}
          </Link>
          <p className="text-ink-3 text-xs">
            {t("{n} min", { n: m.c.minutes })}
            {m.c.mandatory ? ` · ${t("required")}` : ""}
            {m.a.completedAt
              ? ` · ${t("completed {date}", { date: fmt.date(m.a.completedAt.slice(0, 10)) })}`
              : ` · ${t("due {date}", { date: fmt.date(m.a.dueOn) })}`}
          </p>
        </div>
        {m.a.completedAt ? (
          <Pill t="good">{t("Done")}</Pill>
        ) : late ? (
          <Pill t="bad">{t("Overdue")}</Pill>
        ) : m.a.startedAt ? (
          <Pill t="info">{t("Started")}</Pill>
        ) : null}
      </li>
    );
  };

  return (
    <>
      <PageHeader
        title={t("Learning")}
        description={t("Courses and required training. Your manager and HR see completion of required courses, not your notes.")}
        actions={hr ? <NewCourse departments={departments} offices={org.offices.map((o) => ({ id: o.id, name: o.city }))} /> : null}
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <Panel
            title={t("To do")}
            action={open.length ? <Pill t={open.some((m) => m.a.dueOn < today) ? "bad" : "info"}>{open.length}</Pill> : null}
            bodyClassName="p-0"
          >
            {open.length ? (
              <ul className="divide-line divide-y">{open.map(row)}</ul>
            ) : (
              <EmptyState icon={<GraduationCap />} title={t("All caught up")}>
                {t("New courses from HR land here, with a due date and a reminder before it.")}
              </EmptyState>
            )}
          </Panel>
          {done.length ? (
            <Panel title={t("Completed")} bodyClassName="p-0">
              <ul className="divide-line divide-y">{done.map(row)}</ul>
            </Panel>
          ) : null}
        </div>
        <div className="min-w-0 space-y-6">
          {hr ? (
            <Panel title={t("Courses")} bodyClassName="p-0">
              {courses.length ? (
                <ul className="divide-line divide-y">
                  {courses.map((c) => {
                    const s = stats.get(c.id) ?? { total: 0, done: 0, overdue: 0 };
                    const pct = s.total ? Math.round((s.done / s.total) * 100) : 0;
                    return (
                      <li key={c.id} className="px-5 py-3">
                        <div className="flex items-center justify-between gap-2">
                          <Link href={`/learning/${c.id}`} className="font-medium hover:underline">
                            {c.title}
                          </Link>
                          <span className="tabular text-sm">{pct}%</span>
                        </div>
                        <div
                          className="bg-surface-2 mt-1.5 h-1.5 overflow-hidden rounded-full"
                          role="meter"
                          aria-valuenow={pct}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={t("Completion")}
                        >
                          <div className="bg-teal h-full rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                        <p className="text-ink-3 mt-1 text-xs">
                          {t("{done} of {total} done", { done: s.done, total: s.total })}
                          {s.overdue ? ` · ${t("{n} overdue", { n: s.overdue })}` : ""}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-ink-2 px-5 py-4 text-sm">{t("No courses yet. Start with your code of conduct or POSH training.")}</p>
              )}
            </Panel>
          ) : null}
          {team && team.length ? (
            <Panel title={t("Your team's required training")} bodyClassName="p-0">
              {teamLate.length ? (
                <ul className="divide-line divide-y text-sm">
                  {teamLate.map((r) => (
                    <li key={`${r.id}${r.courseId}`} className="flex justify-between gap-3 px-5 py-2.5">
                      <span>
                        <span className="font-medium">{r.name}</span> · {r.title}
                      </span>
                      <Pill t="bad">{t("Overdue")}</Pill>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-ink-2 px-5 py-4 text-sm">{t("Everyone in your team is up to date.")}</p>
              )}
            </Panel>
          ) : null}
        </div>
      </div>
    </>
  );
}
