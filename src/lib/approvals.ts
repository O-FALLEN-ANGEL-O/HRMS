import "server-only";
import { and, eq, gte } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { isPeopleTeam, type CurrentUser } from "./auth";
import { safeJson } from "./utils";

/**
 * Two-step approvals. A request goes to the person's manager first; when the
 * company's rules say so (long leave, large expenses) it then needs a second
 * approval from the People team. A manager can hand approvals to a stand-in
 * while away.
 */
export type ApprovalRules = {
  /** Leave longer than this many days also needs the People team. */
  leaveDaysOver?: number | null;
  /** Expenses above this amount, in the company's reporting currency, also need the People team. */
  expenseOver?: number | null;
};

export async function approvalRules(): Promise<ApprovalRules> {
  const db = await getDb();
  const s = await db.query.orgSettings.findFirst({ columns: { approvalRules: true } });
  return safeJson<ApprovalRules>(s?.approvalRules, {});
}

export function needsSecondStep(kind: "leave" | "expense", rules: ApprovalRules, value: number) {
  const limit = kind === "leave" ? rules.leaveDaysOver : rules.expenseOver;
  return limit !== null && limit !== undefined && limit >= 0 && value > limit;
}

/** Managers who have handed their approvals to this user and are still away. */
export async function delegatorsOf(userId: string): Promise<string[]> {
  const db = await getDb();
  const today = new Date().toISOString().slice(0, 10);
  const rows = await db
    .select({ id: schema.employees.id })
    .from(schema.employees)
    .where(and(eq(schema.employees.delegateId, userId), gte(schema.employees.delegateUntil, today)));
  return rows.map((r) => r.id);
}

/**
 * Can this user decide a request from `employee` at this step? Step 1: their
 * manager, the manager's active stand-in, or the People team. Step 2: the People
 * team only, and not the same person who approved step 1.
 */
export async function canDecide(user: CurrentUser, employee: { id: string; managerId: string | null }, step: number, firstApproverId?: string | null) {
  if (employee.id === user.id) return false;
  if (step >= 2) return isPeopleTeam(user) && firstApproverId !== user.id;
  if (isPeopleTeam(user) || employee.managerId === user.id) return true;
  return !!employee.managerId && (await delegatorsOf(user.id)).includes(employee.managerId);
}
