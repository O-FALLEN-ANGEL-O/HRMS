/**
 * Review cycles. A cycle is just a name ("H2 2026") shared by one review per
 * person, written by their manager. Starting a cycle creates the missing
 * draft reviews; running it again later tops it up for new joiners.
 */

export type CyclePerson = { id: string; managerId: string | null; status: string; departmentId: string | null };

export type CyclePlan = {
  /** Reviews to create: one per person, reviewer is their manager. */
  create: { employeeId: string; reviewerId: string }[];
  /** People left out because nobody is set as their manager. */
  noManager: string[];
  /** People who already have a review in this cycle. */
  existing: number;
};

const INCLUDED = new Set(["active", "onboarding"]);

/** Works out which reviews a cycle needs, without touching the database. */
export function planReviewCycle(people: CyclePerson[], alreadyReviewed: Iterable<string>, opts: { departmentId?: string | null } = {}): CyclePlan {
  const ids = new Set(people.filter((p) => p.status !== "exited").map((p) => p.id));
  const done = new Set(alreadyReviewed);
  const plan: CyclePlan = { create: [], noManager: [], existing: 0 };
  for (const p of people) {
    if (!INCLUDED.has(p.status)) continue;
    if (opts.departmentId && p.departmentId !== opts.departmentId) continue;
    if (done.has(p.id)) {
      plan.existing++;
      continue;
    }
    // The manager must still be with the company, and nobody reviews themselves.
    if (!p.managerId || p.managerId === p.id || !ids.has(p.managerId)) {
      plan.noManager.push(p.id);
      continue;
    }
    plan.create.push({ employeeId: p.id, reviewerId: p.managerId });
  }
  return plan;
}

/** How many reviews each reviewer was given, for one notification each. */
export function byReviewer(create: CyclePlan["create"]) {
  const out = new Map<string, number>();
  for (const c of create) out.set(c.reviewerId, (out.get(c.reviewerId) ?? 0) + 1);
  return out;
}
