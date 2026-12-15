import "server-only";
import { cache } from "react";
import { getDb, schema } from "@/db/client";
import { hasCompAccess, type CurrentUser } from "./auth";

/**
 * Who may see someone's pay. One rule, used by every page, action, export and
 * API that shows salary, payslips, raises, loans or pay letters:
 *
 *  - the person themselves;
 *  - admins (always), and HR people an admin gave "Compensation access";
 *  - managers above them, as the company chose: nobody, direct reports, or
 *    everyone below them in the chain;
 *  - nobody else: not peers, not people below them, not recruiters.
 *
 * People marked "confidential pay" (founders, the HR head) are visible only to
 * themselves and admins, whatever else applies.
 */

export type Node = { id: string; managerId: string | null; payConfidential: boolean };

const graph = cache(async () => {
  const db = await getDb();
  const [people, settings] = await Promise.all([
    db.select({ id: schema.employees.id, managerId: schema.employees.managerId, payConfidential: schema.employees.payConfidential }).from(schema.employees),
    db.query.orgSettings.findFirst({ columns: { managerPayView: true } }),
  ]);
  return { byId: new Map<string, Node>(people.map((p) => [p.id, p])), view: settings?.managerPayView ?? "chain" };
});

export { hasCompAccess };

export type PayViewer = { id: string; role: CurrentUser["role"]; compAccess: boolean };

/** The rule itself, with no database: easy to test. */
export function payRule(viewer: PayViewer, byId: Map<string, Node>, view: "none" | "direct" | "chain") {
  const above = (id: string) => {
    // Walk up the reporting line (guarding against loops in bad data).
    const seen = new Set<string>();
    let cur = byId.get(id)?.managerId ?? null;
    let depth = 0;
    while (cur && !seen.has(cur) && depth < 50) {
      if (cur === viewer.id) return depth === 0 ? "direct" : "chain";
      seen.add(cur);
      cur = byId.get(cur)?.managerId ?? null;
      depth++;
    }
    return null;
  };
  const canSee = (id: string) => {
    if (id === viewer.id) return true;
    const p = byId.get(id);
    if (!p) return false;
    if (p.payConfidential) return viewer.role === "admin";
    if (hasCompAccess(viewer)) return true;
    if (view === "none") return false;
    const rel = above(id);
    return rel === "direct" || (rel === "chain" && view === "chain");
  };
  /** Change pay: compensation access, and admins only for confidential people. Nobody but an admin changes their own. */
  const canEdit = (id: string) => {
    if (id === viewer.id && viewer.role !== "admin") return false;
    const p = byId.get(id);
    if (!p) return false;
    if (p.payConfidential) return viewer.role === "admin";
    return hasCompAccess(viewer);
  };
  /** Propose a raise: people who can change it, or a manager above them who can see it. Never yourself. */
  const canPropose = (id: string) => id !== viewer.id && (canEdit(id) || (above(id) !== null && canSee(id)));
  return { canSee, canEdit, canPropose, isAbove: (id: string) => above(id) !== null, isConfidential: (id: string) => !!byId.get(id)?.payConfidential };
}

/** A checker for one viewer, loaded once per request. */
export const payAccess = cache(async (viewer: CurrentUser) => {
  const { byId, view } = await graph();
  return payRule(viewer, byId, view);
});

/** Keep only the people whose pay this viewer may see. */
export async function filterPayVisible<T>(viewer: CurrentUser, rows: T[], id: (r: T) => string) {
  const a = await payAccess(viewer);
  return rows.filter((r) => a.canSee(id(r)));
}
