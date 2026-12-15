import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => ({ getDb: vi.fn(), schema: { announcements: {}, postRecipients: {}, employees: {} } }));
vi.mock("./queries", () => ({ notify: vi.fn() }));

const { resolveAudience, teamBelow, parseAudience } = await import("./feed");

type P = Parameters<typeof resolveAudience>[0][number];
const p = (id: string, managerId: string | null, departmentId: string | null, officeId: string | null, role: P["role"] = "employee"): P => ({
  id,
  managerId,
  departmentId,
  officeId,
  role,
  name: id,
});
const people = [
  p("ceo", null, "exec", "blr", "admin"),
  p("hr", "ceo", "people", "blr", "hr"),
  p("mgr", "ceo", "eng", "blr", "manager"),
  p("dev", "mgr", "eng", "pune"),
  p("intern", "dev", "eng", "pune"),
  p("sales", "ceo", "sales", "dxb"),
];

describe("feed audience", () => {
  it("team is the whole chain below", () => {
    expect([...teamBelow(people, "mgr")].sort()).toEqual(["dev", "intern"]);
    expect(teamBelow(people, "sales").size).toBe(0);
  });
  it("everyone means everyone but the author", () => {
    expect(resolveAudience(people, { all: true }, "hr")).toHaveLength(5);
  });
  it("targets union departments, offices, roles and named people", () => {
    const r = resolveAudience(people, { departments: ["sales"], offices: ["pune"], people: ["ceo"] }, "hr").sort();
    expect(r).toEqual(["ceo", "dev", "intern", "sales"]);
    expect(resolveAudience(people, { roles: ["manager"] }, "hr")).toEqual(["mgr"]);
  });
  it("a heads-up to one person reaches only them", () => {
    expect(resolveAudience(people, { people: ["dev"] }, "hr")).toEqual(["dev"]);
  });
  it("bad audience JSON falls back to everyone", () => {
    expect(parseAudience("nope")).toEqual({ all: true });
    expect(parseAudience('{"team":true}')).toEqual({ team: true });
  });
});
