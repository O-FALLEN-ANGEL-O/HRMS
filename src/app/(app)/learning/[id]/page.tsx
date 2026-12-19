import { notFound } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import Link from "@/components/link";
import { getDb, schema } from "@/db/client";
import { isPeopleTeam, requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { getFmt } from "@/lib/org";
import { approvableEmployeeIds } from "@/lib/queries";
import { Avatar, PageHeader, Panel, Pill } from "@/components/ui";
import { CourseAdmin, TakeCourse } from "../client";

export const metadata = { title: "Course" };

export default async function CoursePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const [db, t, fmt] = await Promise.all([getDb(), getT(), getFmt()]);
  const course = await db.query.courses.findFirst({ where: eq(schema.courses.id, id) });
  if (!course) notFound();
  const hr = isPeopleTeam(user);
  const mine = await db.query.courseAssignments.findFirst({
    where: and(eq(schema.courseAssignments.courseId, id), eq(schema.courseAssignments.employeeId, user.id)),
  });
  const team = hr ? null : await approvableEmployeeIds(user);
  if (!mine && !hr && !(team && team.length)) notFound();
  const today = fmt.today();
  const people =
    hr || (team && team.length)
      ? await db
          .select({ a: schema.courseAssignments, name: schema.employees.name, hue: schema.employees.hue, title: schema.employees.title })
          .from(schema.courseAssignments)
          .innerJoin(schema.employees, eq(schema.courseAssignments.employeeId, schema.employees.id))
          .where(and(eq(schema.courseAssignments.courseId, id), team ? inArray(schema.courseAssignments.employeeId, team) : undefined))
          .orderBy(schema.employees.name)
      : [];
  if (!mine && !people.length) notFound();
  const status = (a: typeof schema.courseAssignments.$inferSelect) =>
    a.completedAt ? (
      <Pill t="good">{t("Done")}</Pill>
    ) : a.dueOn < today ? (
      <Pill t="bad">{t("Overdue")}</Pill>
    ) : a.startedAt ? (
      <Pill t="info">{t("Started")}</Pill>
    ) : (
      <Pill>{t("Not started")}</Pill>
    );
  const overdue = people.filter((p) => !p.a.completedAt && p.a.dueOn < today).length;
  return (
    <>
      <Link href="/learning" className="text-ink-3 hover:text-ink text-sm">
        {t("Back to learning")}
      </Link>
      <PageHeader
        title={course.title}
        description={`${t("{n} min", { n: course.minutes })}${course.mandatory ? ` · ${t("required")}` : ""}${course.renewMonths ? ` · ${t("renews every {n} months", { n: course.renewMonths })}` : ""}`}
        actions={hr ? <CourseAdmin courseId={id} overdue={overdue} /> : null}
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Panel title={t("About this course")}>
          {course.description ? <p className="text-ink-2 text-sm whitespace-pre-line">{course.description}</p> : null}
          {mine ? (
            <div className="border-line mt-4 border-t pt-4">
              <p className="text-ink-3 mb-3 text-xs">
                {mine.completedAt ? t("Completed {date}", { date: fmt.date(mine.completedAt.slice(0, 10)) }) : t("Due {date}", { date: fmt.date(mine.dueOn) })}
              </p>
              <TakeCourse courseId={id} url={course.url} done={!!mine.completedAt} />
            </div>
          ) : null}
        </Panel>
        {people.length ? (
          <Panel title={hr ? t("Everyone assigned") : t("Your team")} bodyClassName="p-0">
            <ul className="divide-line divide-y text-sm">
              {people.map((p) => (
                <li key={p.a.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Avatar name={p.name} hue={p.hue} size={26} />
                    <span className="truncate">{p.name}</span>
                  </span>
                  {status(p.a)}
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}
      </div>
    </>
  );
}
