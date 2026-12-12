import { sql } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { Panel } from "@/components/ui";
import { DeleteButton, TeamForm } from "../client";
import { deleteDepartment } from "@/app/actions/settings";

export const metadata = { title: "Teams" };

export default async function TeamsSettings() {
  await requireUser();
  const db = await getDb();
  const [t, teams, counts] = await Promise.all([
    getT(),
    db.select().from(schema.departments).orderBy(schema.departments.name),
    db
      .select({ id: schema.employees.departmentId, n: sql<number>`count(*)` })
      .from(schema.employees)
      .where(sql`${schema.employees.status} != 'exited'`)
      .groupBy(schema.employees.departmentId),
  ]);
  return (
    <Panel title={t("Teams")} bodyClassName="p-0" action={<TeamForm />}>
      <ul className="divide-line divide-y">
        {teams.map((d) => {
          const n = Number(counts.find((c) => c.id === d.id)?.n ?? 0);
          return (
            <li key={d.id} className="flex items-center gap-3 px-5 py-3">
              <span className="size-3 rounded-full" style={{ background: `oklch(0.65 0.12 ${d.hue})` }} aria-hidden />
              <span className="flex-1 font-medium">{d.name}</span>
              <span className="text-ink-3 text-sm">{t.plural(n, "{n} person", "{n} people")}</span>
              <TeamForm team={{ id: d.id, name: d.name }} />
              {n === 0 ? <DeleteButton id={d.id} action={deleteDepartment} confirm={t("Delete this team?")} /> : null}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
