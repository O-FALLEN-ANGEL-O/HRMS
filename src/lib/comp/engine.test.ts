import { describe, expect, it } from "vitest";
import { FLAG, compaRatio, plan, roundingStep, single } from "./engine";

describe("Rust comp engine via WASM", () => {
  it("compa-ratio", async () => {
    expect(await compaRatio(90, 100)).toBe(0.9);
    expect(await compaRatio(90, null)).toBe(0);
  });
  it("guideline, rounding and flags", async () => {
    const r = await single({ pay: 1_000_000, min: 800_000, mid: 1_000_000, max: 1_200_000, rating: 4 }, roundingStep("INR"));
    expect(r.pct).toBe(6.5);
    expect(r.newPay).toBe(1_065_000);
    const big = await single({ pay: 100, mid: 100, max: 120, rating: 3, proposedPct: 25 });
    expect(big.flags & FLAG.needsAdmin).toBeTruthy();
    expect(big.flags & FLAG.aboveMax).toBeTruthy();
  });
  it("budget across a team", async () => {
    const p = await plan([
      { pay: 100, mid: 100, rating: 5 },
      { pay: 100, mid: 100, rating: 3 },
    ]);
    expect(p.totalCurrent).toBe(200);
    expect(p.totalNew).toBe(214);
    expect(p.spendPct).toBeCloseTo(7);
    expect(p.flagged).toBe(0);
  });
});
