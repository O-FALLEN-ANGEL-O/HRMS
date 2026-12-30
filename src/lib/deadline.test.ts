import { describe, expect, it } from "vitest";
import { budgetFor, callSignal, checkBudget, DeadlineError, isTimeout, timeLeft, withBudget } from "./deadline";

/** A service that answers after `ms`, unless aborted. Counts work done after it answers. */
function slowService(ms: number, state: { finished: number }) {
  return (signal: AbortSignal) =>
    new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        state.finished++;
        resolve("late answer");
      }, ms);
      signal.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(signal.reason);
      });
    });
}

describe("request time budget", () => {
  it("a slow service gets a clear timeout in time, and nothing keeps running behind it", async () => {
    const state = { finished: 0 };
    let stepsAfter = 0;
    const call = slowService(5_000, state);
    const t0 = Date.now();
    const err = await withBudget(150, undefined, async () => {
      await call(callSignal(8_000)); // its own limit is longer; the budget wins
      checkBudget();
      stepsAfter++; // would be a database write
    }).catch((e) => e);
    const took = Date.now() - t0;
    expect(isTimeout(err)).toBe(true);
    expect(took).toBeLessThan(1_000);
    await new Promise((r) => setTimeout(r, 300));
    expect(state.finished).toBe(0);
    expect(stepsAfter).toBe(0);
  });

  it("a call's own limit still applies when it's shorter than the budget", async () => {
    const state = { finished: 0 };
    const err = await withBudget(5_000, undefined, () => slowService(5_000, state)(callSignal(100))).catch((e) => e);
    expect(isTimeout(err)).toBe(true);
    expect(timeLeft()).toBe(Number.POSITIVE_INFINITY); // outside a request
  });

  it("stops when the person leaves (the request is aborted)", async () => {
    const left = new AbortController();
    const state = { finished: 0 };
    setTimeout(() => left.abort(), 50);
    const err = await withBudget(10_000, left.signal, () => slowService(5_000, state)(callSignal(8_000))).catch((e) => e);
    expect(err).toBeTruthy();
    await new Promise((r) => setTimeout(r, 100));
    expect(state.finished).toBe(0);
  });

  it("checkBudget throws once the budget is spent and is silent before", async () => {
    await withBudget(80, undefined, async () => {
      expect(() => checkBudget()).not.toThrow();
      expect(timeLeft()).toBeGreaterThan(0);
      await new Promise((r) => setTimeout(r, 120));
      expect(() => checkBudget()).toThrow(DeadlineError);
    });
    expect(() => checkBudget()).not.toThrow(); // no budget outside a request
  });

  it("recognises a timeout wrapped by the database layer", () => {
    expect(isTimeout(new Error("Failed query: select 1", { cause: new DeadlineError() }))).toBe(true);
    expect(isTimeout(new Error("Failed query", { cause: new Error("syntax error") }))).toBe(false);
  });

  it("fast work is unaffected", async () => {
    const out = await withBudget(1_000, undefined, async () => {
      checkBudget();
      return "ok";
    });
    expect(out).toBe("ok");
  });

  it("slow-by-nature routes get longer budgets", () => {
    expect(budgetFor("/home")).toBe(10_000);
    expect(budgetFor("/api/assistant")).toBe(40_000);
    expect(budgetFor("/api/export")).toBe(30_000);
    expect(budgetFor("/payroll/run")).toBe(30_000);
    expect(budgetFor("/home", 50)).toBe(50);
  });
});
