import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import Link from "@/components/link";
import { getDb, schema } from "@/db/client";
import { hasCompAccess, requireUser } from "@/lib/auth";
import { cycleRows, parseMatrix } from "@/lib/comp";
import { getT } from "@/lib/i18n/server";
import { getFmt } from "@/lib/org";
import { audit } from "@/lib/queries";
import { PageHeader, Pill } from "@/components/ui";
import { Planner } from "./planner";

export const metadata = { title: "Merit review" };

export default async function CyclePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const [db, t, fmt] = await Promise.all([getDb(), getT(), getFmt()]);
  const cycle = await db.query.compCycles.findFirst({ where: eq(schema.compCycles.id, id) });
  if (!cycle) notFound();
  const comp = hasCompAccess(user);
  if (cycle.status === "draft" && !comp) notFound();
  const rows = await cycleRows(user, cycle);
  if (!rows.length && !comp) notFound();
  await audit(user.id, "pay.view", "cycle", cycle.id, { what: "merit review", people: rows.length });
  const matrix = parseMatrix(cycle.matrix);
  return (
    <>
      <Link href="/pay" className="text-ink-3 hover:text-ink text-sm">
        {t("Back to compensation")}
      </Link>
      <PageHeader
        title={cycle.name}
        description={t("{country} · budget {n}% of pay · effective {date}{ratings}", {
          country: cycle.country,
          n: cycle.budgetPct,
          date: fmt.date(cycle.effectiveFrom, { day: "numeric", month: "long", year: "numeric" }),
          ratings: cycle.reviewCycle ? ` · ${t("ratings from {cycle}", { cycle: cycle.reviewCycle })}` : "",
        })}
        actions={
          <Pill t={cycle.status === "open" ? "warn" : cycle.status === "released" ? "good" : "neutral"}>
            {t(cycle.status === "open" ? "Open for proposals" : cycle.status === "released" ? "Released" : "Draft")}
          </Pill>
        }
      />
      <Planner
        cycle={{ id: cycle.id, name: cycle.name, currency: cycle.currency, budgetPct: cycle.budgetPct, status: cycle.status }}
        rows={rows}
        matrix={matrix}
        canRun={comp}
        admin={user.role === "admin"}
      />
    </>
  );
}
