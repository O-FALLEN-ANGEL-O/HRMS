import { getFmt } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { and, count, eq, inArray, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { getDb, schema } from "@/db/client";
import { requireUser, isPeopleTeam } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { halfLabel, quarterLabel } from "@/lib/utils";
import { PerformanceView, type CycleStat, type Objective, type Review } from "./client";

export const metadata = { title: "Goals & reviews" };

const reviewer = alias(schema.employees, "reviewer");

export default async function PerformancePage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const t = await getT();
  const fmt = await getFmt();
  const db = await getDb();
  const team = await db.select({ id: schema.employees.id }).from(schema.employees).where(eq(schema.employees.managerId, user.id));
  const teamIds = team.map((t) => t.id);
  const company = await db.select({ id: schema.employees.id }).from(schema.employees).where(eq(schema.employees.role, "admin"));
  const ownerIds = [user.id, ...teamIds, ...company.map((c) => c.id)];

  const hr = isPeopleTeam(user);
  const [objRows, krRows, reviewRows, cycleRows, departments] = await Promise.all([
    db
      .select({ o: schema.objectives, owner: schema.employees.name, hue: schema.employees.hue, managerId: schema.employees.managerId })
      .from(schema.objectives)
      .innerJoin(schema.employees, eq(schema.objectives.ownerId, schema.employees.id))
      .where(isPeopleTeam(user) ? undefined : inArray(schema.objectives.ownerId, ownerIds)),
    db.select().from(schema.keyResults),
    db
      .select({ r: schema.reviews, name: schema.employees.name, hue: schema.employees.hue, title: schema.employees.title, reviewer: reviewer.name })
      .from(schema.reviews)
      .innerJoin(schema.employees, eq(schema.reviews.employeeId, schema.employees.id))
      .innerJoin(reviewer, eq(schema.reviews.reviewerId, reviewer.id))
      .where(or(eq(schema.reviews.reviewerId, user.id), and(eq(schema.reviews.employeeId, user.id), eq(schema.reviews.status, "submitted")))),
    hr
      ? db
          .select({
            cycle: schema.reviews.cycle,
            total: count(),
            submitted: sql<number>`sum(case when ${schema.reviews.status} = 'submitted' then 1 else 0 end)`,
            startedAt: sql<string>`min(${schema.reviews.createdAt})`,
          })
          .from(schema.reviews)
          .groupBy(schema.reviews.cycle)
      : [],
    hr ? db.select({ id: schema.departments.id, name: schema.departments.name }).from(schema.departments).orderBy(schema.departments.name) : [],
  ]);

  const objectives: Objective[] = objRows.map(({ o, owner, hue, managerId }) => ({
    id: o.id,
    title: o.title,
    quarter: o.quarter,
    owner,
    hue,
    ownerId: o.ownerId,
    group: o.ownerId === user.id ? "mine" : company.some((c) => c.id === o.ownerId) ? "company" : "team",
    canEdit: o.ownerId === user.id || managerId === user.id || isPeopleTeam(user),
    krs: krRows
      .filter((k) => k.objectiveId === o.id)
      .map((k) => ({ id: k.id, title: k.title, start: k.start, target: k.target, current: k.current, unit: k.unit })),
  }));

  const reviews: Review[] = reviewRows.map(({ r, name, hue, title, reviewer }) => ({
    id: r.id,
    employee: name,
    hue,
    title,
    reviewer,
    cycle: r.cycle,
    rating: r.rating,
    strengths: r.strengths ?? "",
    growth: r.growth ?? "",
    summary: r.summary ?? "",
    status: r.status,
    aboutMe: r.employeeId === user.id,
  }));

  const cycles: CycleStat[] = cycleRows
    .map((c) => ({ cycle: c.cycle, total: Number(c.total), submitted: Number(c.submitted ?? 0), startedAt: c.startedAt }))
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));

  return (
    <>
      <PageHeader
        title={t("Goals & reviews")}
        description={`${quarterLabel(fmt.today())} goals for you${teamIds.length ? ", your team" : ""} and the company, plus performance reviews.`}
      />
      <PerformanceView
        objectives={objectives}
        reviews={reviews}
        hasTeam={teamIds.length > 0}
        initialTab={sp.tab === "reviews" ? "reviews" : "goals"}
        hr={hr ? { cycles, departments, suggested: halfLabel(fmt.today()) } : null}
      />
    </>
  );
}
