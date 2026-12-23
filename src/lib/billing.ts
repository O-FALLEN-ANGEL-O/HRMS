import "server-only";
import { ne, sql } from "drizzle-orm";
import { DEMO_ORG_ID, getDb, schema } from "@/db/client";
import { getBilling, orgInfo, type BillingRow } from "@/db/control";
import { addDays } from "./utils";
import { UserError } from "./action";
import { billingCurrency, FREE_LIMIT, LAUNCH_GRACE_UNTIL, TRIAL_DAYS, type BillingCurrency, type PlanId } from "./plans";

export type PlanState = {
  plan: PlanId;
  /** Last day of the free trial (trial plan only). */
  trialEnds: string | null;
  limit: number | null;
  active: number;
  currency: BillingCurrency;
  billing: BillingRow | null;
};

/** Paid plans before launch day get the grace period instead of 30 days. */
const LAUNCH_DAY = "2026-12-24";

export async function activeEmployees() {
  const db = await getDb();
  return (
    (
      await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.employees)
        .where(ne(schema.employees.status, "exited"))
    )[0]?.n ?? 0
  );
}

/**
 * Which plan a company is on now. Paying (or a payment retry in progress) = Growth/Enterprise.
 * Otherwise: the 30-day trial after sign-up (companies from before launch: until the grace date),
 * then Free, which covers up to 10 active people. Data is never locked: over the limit only stops new hires.
 */
export async function planState(orgId: string, today = new Date().toISOString().slice(0, 10)): Promise<PlanState> {
  const demo = orgId === DEMO_ORG_ID;
  const [org, billing, active] = await Promise.all([demo ? null : orgInfo(orgId), demo ? null : getBilling(orgId), activeEmployees()]);
  return decidePlan({
    demo: demo || !!org?.is_demo,
    country: org?.country ?? "IN",
    createdAt: org?.created_at ?? new Date().toISOString(),
    billing,
    active,
    today,
  });
}

/** The plan rules on their own, without the database (unit tested). */
export function decidePlan(x: { demo: boolean; country: string; createdAt: string; billing: BillingRow | null; active: number; today: string }): PlanState {
  const { billing, active, today } = x;
  const currency = billing?.currency ?? billingCurrency(x.country);
  if (x.demo) return { plan: "growth", trialEnds: null, limit: null, active, currency, billing: null };
  if (billing && (billing.status === "active" || billing.status === "past_due") && billing.plan !== "free")
    return { plan: billing.plan, trialEnds: null, limit: null, active, currency, billing };
  const created = x.createdAt.slice(0, 10);
  const trialEnds = created < LAUNCH_DAY ? LAUNCH_GRACE_UNTIL : addDays(created, TRIAL_DAYS);
  if (today <= trialEnds) return { plan: "trial", trialEnds, limit: null, active, currency, billing };
  return { plan: "free", trialEnds, limit: FREE_LIMIT, active, currency, billing };
}

/** Throws a plain-words error when adding `n` people would go past the Free plan. */
export async function assertSeats(orgId: string, n: number, t: (s: string, v?: Record<string, string | number>) => string) {
  const s = await planState(orgId);
  if (s.limit === null || s.active + n <= s.limit) return;
  throw new UserError(
    t(
      "The Free plan covers {limit} people and you have {active}. Upgrade to Growth in Settings → Plan & billing to add more. Everything you already have stays.",
      {
        limit: s.limit,
        active: s.active,
      },
    ),
  );
}
