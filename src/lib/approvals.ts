import "server-only";
import { and, eq, gte } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { isPeopleTeam, type CurrentUser } from "./auth";
import { safeJson } from "./utils";

/**
 * Approval workflows. Every request goes to the person's manager first (step 1).
 * The company can add more steps per request type: the manager's manager, the
 * People team, or an admin, each optionally only above a threshold (days of
 * leave, or expense amount in the reporting currency). A manager can hand
 * approvals to a stand-in while away.
 */
export type ApproverKind = "skip" | "people" | "admin";
export type WorkflowStep = { who: ApproverKind; over?: number | null };
export type FlowKind = "leave" | "expense";

export type ApprovalRules = {
  leave?: WorkflowStep[];
  expense?: WorkflowStep[];
  /** Older single-rule form: leave longer than this also needs the People team. */
  leaveDaysOver?: number | null;
  /** Older single-rule form: expenses above this also need the People team. */
  expenseOver?: number | null;
};

export async function approvalRules(): Promise<ApprovalRules> {
  const db = await getDb();
  const s = await db.query.orgSettings.findFirst({ columns: { approvalRules: true } });
  return safeJson<ApprovalRules>(s?.approvalRules, {});
}

/** The steps after the manager for a request type, reading the older form too. */
export function stepsFor(kind: FlowKind, rules: ApprovalRules): WorkflowStep[] {
  if (Array.isArray(rules[kind])) return rules[kind]!.slice(0, 5);
  const limit = kind === "leave" ? rules.leaveDaysOver : rules.expenseOver;
  return limit !== null && limit !== undefined && limit >= 0 ? [{ who: "people", over: limit }] : [];
}

/** Who decides a given step number. Step 1 is always the manager. */
export function approverAt(kind: FlowKind, rules: ApprovalRules, step: number): "manager" | ApproverKind {
  return step <= 1 ? "manager" : (stepsFor(kind, rules)[step - 2]?.who ?? "people");
}

const applies = (s: WorkflowStep, value: number) => s.over === null || s.over === undefined || value > s.over;

export function needsSecondStep(kind: FlowKind, rules: ApprovalRules, value: number) {
  return stepsFor(kind, rules).some((s) => applies(s, value));
}

type Subject = { id: string; managerId: string | null };

async function skipLevelOf(employee: Subject) {
  if (!employee.managerId) return null;
  const db = await getDb();
  const m = await db.query.employees.findFirst({ where: eq(schema.employees.id, employee.managerId), columns: { managerId: true } });
  return m?.managerId ?? null;
}

/** Whether this user is one of the people who can decide for this approver kind. */
export async function isApprover(user: CurrentUser, employee: Subject, who: "manager" | ApproverKind) {
  if (employee.id === user.id) return false;
  if (who === "admin") return user.role === "admin";
  if (isPeopleTeam(user)) return true;
  if (who === "people") return false;
  const target = who === "manager" ? employee.managerId : await skipLevelOf(employee);
  if (!target) return false;
  return target === user.id || (await delegatorsOf(user.id)).includes(target);
}

/**
 * The step a request moves to after this user approves `current`, or null when
 * it's fully approved. Steps the approver could also decide are treated as done,
 * so nobody approves the same request twice.
 */
export async function nextStep(user: CurrentUser, employee: Subject, kind: FlowKind, current: number, value: number, rules: ApprovalRules) {
  const steps = stepsFor(kind, rules);
  for (let i = Math.max(0, current - 1); i < steps.length; i++) {
    const s = steps[i]!;
    if (!applies(s, value)) continue;
    if (await isApprover(user, employee, s.who)) continue;
    return i + 2;
  }
  return null;
}

export function approverLabel(who: "manager" | ApproverKind) {
  return who === "manager" ? "their manager" : who === "skip" ? "their manager's manager" : who === "people" ? "the People team" : "an admin";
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
 * Can this user decide a request from `employee` at this step? Regularizations
 * and swaps are single-step (kind omitted). The person who approved the previous
 * step can't approve the next one.
 */
export async function canDecide(user: CurrentUser, employee: Subject, step: number, lastApproverId?: string | null, kind?: FlowKind, rules?: ApprovalRules) {
  if (employee.id === user.id) return false;
  if (step >= 2 && lastApproverId === user.id) return false;
  const who = kind ? approverAt(kind, rules ?? (await approvalRules()), step) : "manager";
  return isApprover(user, employee, who);
}
