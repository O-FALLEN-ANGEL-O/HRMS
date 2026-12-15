import Link from "@/components/link";
import { count, desc, eq, like } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { requireUser } from "@/lib/auth";
import { getFmt, getOrg } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { Panel } from "@/components/ui";
import { ResetDemo } from "../client";

export const metadata = { title: "Activity" };

const PAGE = 50;
const AREAS = ["leave", "expense", "payroll", "salary", "pay", "employee", "attendance", "document", "company", "integration", "export", "auth"] as const;

export default async function ActivitySettings({ searchParams }: { searchParams: Promise<{ page?: string; area?: string }> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const db = await getDb();
  const page = Math.max(1, Math.min(1000, Number(sp.page) || 1));
  const area = (AREAS as readonly string[]).includes(sp.area ?? "") ? sp.area! : null;
  const where = area ? like(schema.auditLog.action, `${area}%`) : undefined;
  const [t, fmt, org, log, [{ n: total } = { n: 0 }]] = await Promise.all([
    getT(),
    getFmt(),
    getOrg(),
    db
      .select({ a: schema.auditLog, name: schema.employees.name })
      .from(schema.auditLog)
      .leftJoin(schema.employees, eq(schema.auditLog.actorId, schema.employees.id))
      .where(where)
      .orderBy(desc(schema.auditLog.createdAt))
      .limit(PAGE)
      .offset((page - 1) * PAGE),
    db.select({ n: count() }).from(schema.auditLog).where(where),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const href = (p: number, a = area) => `?${new URLSearchParams({ ...(a ? { area: a } : {}), ...(p > 1 ? { page: String(p) } : {}) })}`;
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
      <Panel
        title={t("Activity log")}
        bodyClassName="p-0"
        action={
          <nav aria-label={t("Filter activity")} className="flex flex-wrap gap-1 text-xs">
            {[null, ...AREAS].map((a) => (
              <Link
                key={a ?? "all"}
                href={href(1, a)}
                aria-current={a === area ? "page" : undefined}
                className={`rounded px-2 py-1 ${a === area ? "bg-surface-2 font-medium" : "text-ink-3 hover:text-ink"}`}
              >
                {a ? t(a) : t("All")}
              </Link>
            ))}
          </nav>
        }
      >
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
        ) : null}
        {pages > 1 ? (
          <nav aria-label={t("Pages")} className="border-line flex items-center justify-between border-t px-5 py-3 text-sm">
            {page > 1 ? (
              <Link className="link" href={href(page - 1)}>
                {t("Newer")}
              </Link>
            ) : (
              <span />
            )}
            <span className="text-ink-3 tabular">{t("Page {page} of {pages}", { page, pages })}</span>
            {page < pages ? (
              <Link className="link" href={href(page + 1)}>
                {t("Older")}
              </Link>
            ) : (
              <span />
            )}
          </nav>
        ) : null}
        {log.length ? null : <p className="text-ink-2 px-5 py-6 text-sm">{t("Approvals, payroll runs, signatures and profile changes are recorded here.")}</p>}
      </Panel>
    </div>
  );
}
