import { describe, expect, it } from "vitest";
import { expiryState } from "./doc-expiry";

describe("expiryState", () => {
  it("is null without a date", () => expect(expiryState(null, "2026-12-21")).toBeNull());
  it("counts days and picks a tone", () => {
    expect(expiryState("2026-12-20", "2026-12-21")).toEqual({ days: -1, tone: "bad" });
    expect(expiryState("2026-12-21", "2026-12-21")).toEqual({ days: 0, tone: "warn" });
    expect(expiryState("2027-02-19", "2026-12-21")).toEqual({ days: 60, tone: "warn" });
    expect(expiryState("2027-02-20", "2026-12-21")).toEqual({ days: 61, tone: "good" });
  });
});
