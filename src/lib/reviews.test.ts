import { describe, expect, it } from "vitest";
import { byReviewer, planReviewCycle, type CyclePerson } from "./reviews";
import { halfLabel } from "./utils";

const p = (id: string, managerId: string | null, status = "active", departmentId: string | null = "eng"): CyclePerson => ({
  id,
  managerId,
  status,
  departmentId,
});

describe("planReviewCycle", () => {
  const people = [
    p("ceo", null),
    p("a", "ceo"),
    p("b", "a"),
    p("c", "a", "onboarding", "ops"),
    p("d", "a", "exited"),
    p("e", "a", "offboarding"),
    p("f", "gone"),
  ];

  it("gives each current person a review by their manager", () => {
    const plan = planReviewCycle(people, []);
    expect(plan.create).toEqual([
      { employeeId: "a", reviewerId: "ceo" },
      { employeeId: "b", reviewerId: "a" },
      { employeeId: "c", reviewerId: "a" },
    ]);
  });

  it("lists people with no manager, or a manager who isn't here", () => {
    expect(planReviewCycle(people, []).noManager).toEqual(["ceo", "f"]);
  });

  it("skips people already in the cycle, so it can be run again", () => {
    const plan = planReviewCycle(people, ["a", "b"]);
    expect(plan.create.map((c) => c.employeeId)).toEqual(["c"]);
    expect(plan.existing).toBe(2);
  });

  it("can be limited to one team", () => {
    expect(planReviewCycle(people, [], { departmentId: "ops" }).create).toEqual([{ employeeId: "c", reviewerId: "a" }]);
  });

  it("never makes someone their own reviewer", () => {
    expect(planReviewCycle([p("x", "x")], []).create).toEqual([]);
  });

  it("counts reviews per reviewer", () => {
    expect([...byReviewer(planReviewCycle(people, []).create)]).toEqual([
      ["ceo", 1],
      ["a", 2],
    ]);
  });
});

describe("halfLabel", () => {
  it("names the half year", () => {
    expect(halfLabel("2026-03-31")).toBe("H1 2026");
    expect(halfLabel("2026-07-01")).toBe("H2 2026");
  });
});
