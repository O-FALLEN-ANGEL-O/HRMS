import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => ({ getDb: vi.fn(), schema: {} }));

const { payRule } = await import("./pay-access");

// ceo (confidential) → vp → mgr → dev ; hr (with access), hr2 (without)
const people = new Map(
  [
    { id: "ceo", managerId: null, payConfidential: true },
    { id: "vp", managerId: "ceo", payConfidential: false },
    { id: "mgr", managerId: "vp", payConfidential: false },
    { id: "dev", managerId: "mgr", payConfidential: false },
    { id: "peer", managerId: "mgr", payConfidential: false },
    { id: "hr", managerId: "ceo", payConfidential: false },
    { id: "hr2", managerId: "hr", payConfidential: false },
  ].map((p) => [p.id, p]),
);
const as = (id: string, role: "admin" | "hr" | "manager" | "employee", compAccess = false, view: "none" | "direct" | "chain" = "chain") =>
  payRule({ id, role, compAccess }, people, view);

describe("who sees pay", () => {
  it("everyone sees their own, peers never", () => {
    expect(as("dev", "employee").canSee("dev")).toBe(true);
    expect(as("dev", "employee").canSee("peer")).toBe(false);
    expect(as("dev", "employee").canSee("mgr")).toBe(false);
  });
  it("managers see down the chain, as the company chose", () => {
    expect(as("mgr", "manager").canSee("dev")).toBe(true);
    expect(as("vp", "manager").canSee("dev")).toBe(true);
    expect(as("vp", "manager", false, "direct").canSee("dev")).toBe(false);
    expect(as("vp", "manager", false, "direct").canSee("mgr")).toBe(true);
    expect(as("mgr", "manager", false, "none").canSee("dev")).toBe(false);
  });
  it("HR needs compensation access; confidential pay is admin-only", () => {
    expect(as("hr2", "hr").canSee("dev")).toBe(false);
    expect(as("hr", "hr", true).canSee("dev")).toBe(true);
    expect(as("hr", "hr", true).canSee("ceo")).toBe(false);
    expect(as("ceo", "admin").canSee("ceo")).toBe(true);
    expect(as("vp", "admin").canSee("ceo")).toBe(true);
  });
  it("only compensation access edits, never your own", () => {
    expect(as("mgr", "manager").canEdit("dev")).toBe(false);
    expect(as("hr", "hr", true).canEdit("dev")).toBe(true);
    expect(as("hr", "hr", true).canEdit("hr")).toBe(false);
    expect(as("hr", "hr", true).canEdit("ceo")).toBe(false);
  });
});
