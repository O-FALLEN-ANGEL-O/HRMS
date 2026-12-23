import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => ({ DEMO_ORG_ID: "demo", getDb: vi.fn(), schema: {} }));
vi.mock("@/db/control", () => ({ getBilling: vi.fn(), orgInfo: vi.fn() }));
const { decidePlan } = await import("./billing");

const base = { demo: false, country: "IN", billing: null, active: 14 };
const paid = (status: string, plan = "growth") =>
  ({
    org_id: "o",
    plan,
    status,
    period: "monthly",
    currency: "INR",
    seats: 14,
    provider_sub_id: "sub_1",
    current_period_end: null,
    cancel_at_period_end: 0,
    updated_at: "",
  }) as never;

describe("plans", () => {
  it("new companies get a 30-day trial, then Free with 10 seats", () => {
    expect(decidePlan({ ...base, createdAt: "2027-01-10T08:00:00Z", today: "2027-02-09" })).toMatchObject({
      plan: "trial",
      trialEnds: "2027-02-09",
      limit: null,
    });
    expect(decidePlan({ ...base, createdAt: "2027-01-10T08:00:00Z", today: "2027-02-10" })).toMatchObject({ plan: "free", limit: 10 });
  });
  it("companies from before launch keep Growth until the grace date", () => {
    expect(decidePlan({ ...base, createdAt: "2026-12-12T00:00:00Z", today: "2027-02-28" })).toMatchObject({ plan: "trial", trialEnds: "2027-02-28" });
    expect(decidePlan({ ...base, createdAt: "2026-12-12T00:00:00Z", today: "2027-03-01" })).toMatchObject({ plan: "free" });
  });
  it("paying or retrying a payment is Growth; cancelled falls back", () => {
    expect(decidePlan({ ...base, createdAt: "2026-01-01", today: "2027-06-01", billing: paid("active") }).plan).toBe("growth");
    expect(decidePlan({ ...base, createdAt: "2026-01-01", today: "2027-06-01", billing: paid("past_due") }).plan).toBe("growth");
    expect(decidePlan({ ...base, createdAt: "2026-01-01", today: "2027-06-01", billing: paid("cancelled", "free") }).plan).toBe("free");
    expect(decidePlan({ ...base, createdAt: "2026-01-01", today: "2027-06-01", billing: paid("created") }).plan).toBe("free");
  });
  it("demo is never limited; currency follows country", () => {
    expect(decidePlan({ ...base, demo: true, createdAt: "2020-01-01", today: "2030-01-01" }).limit).toBeNull();
    expect(decidePlan({ ...base, country: "GB", createdAt: "2027-01-01", today: "2027-01-02" }).currency).toBe("USD");
  });
});
