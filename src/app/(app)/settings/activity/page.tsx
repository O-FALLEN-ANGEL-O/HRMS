import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { requireUser } from "@/lib/auth";
import { getFmt, getOrg } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { Panel } from "@/components/ui";
import { ResetDemo } from "../client";

export const metadata = { title: "Activity" };

export default async function ActivitySettings() {
  const user = await requireUser();
  const db = await getDb();
  const [t, fmt, org, log] = await Promise.all([
    getT(),
    getFmt(),
    getOrg(),
    db
      .select({ a: schema.auditLog, name: schema.employees.name })
      .from(schema.auditLog)
      .leftJoin(schema.employees, eq(schema.auditLog.actorId, schema.employees.id))
      .orderBy(desc(schema.auditLog.createdAt))
      .limit(60),
  ]);
  return (
    <div className="space-y-6">
      {org.isDemo && user.role === "admin" ? (
        <Panel title={t("Demo data")}>
          <p className="text-ink-2 text-sm">
            {t("Everything resets to the starting story every night. Reset now to undo your changes; everyone gets signed out.")}
          </p>
          <ResetDemo />
        </Panel>
      ) : null}
      <Panel title={t("Activity log")} bodyClassName="p-0">
        {log.length ? (
          <ul className="divide-line divide-y text-sm">
            {log.map(({ a, name }) => (
              <li key={a.id} className="flex flex-wrap justify-between gap-2 px-5 py-2.5">
                <span>
                  <span className="font-medium">{name ?? t("System")}</span> <span className="text-ink-2">{a.action.replace(/[._]/g, " ")}</span>{" "}
                  <span className="text-ink-3">{a.entityId}</span>
                </span>
                <span className="text-ink-3">{fmt.timeAgo(a.createdAt)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-ink-2 px-5 py-6 text-sm">{t("Approvals, payroll runs, signatures and profile changes are recorded here.")}</p>
        )}
      </Panel>
    </div>
  );
}
