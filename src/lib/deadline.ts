import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Every request gets a total time budget (10 s by default). worker.ts starts it;
 * database calls check it and outside calls (email, payments, webhooks, bot
 * check) get an abort signal that fires when the budget runs out or the person
 * closes the page, so a slow service can't keep work running behind a reply
 * nobody is waiting for.
 *
 * Kept on globalThis so the worker and the Next.js bundle share one store even
 * if this module ends up in both.
 */
type Budget = { end: number; signal: AbortSignal };
const g = globalThis as unknown as { __hrpBudget?: AsyncLocalStorage<Budget> };
const store = (g.__hrpBudget ??= new AsyncLocalStorage<Budget>());

export const DEFAULT_BUDGET_MS = 10_000;

/** Longer budgets for the few things that are slow by nature. */
export function budgetFor(pathname: string, override?: number): number {
  if (override && override > 0) return override;
  if (pathname.startsWith("/api/assistant")) return 40_000; // streams for up to 30 s
  if (pathname.startsWith("/api/export") || pathname.startsWith("/api/csv")) return 30_000;
  if (pathname.startsWith("/payroll") || pathname.startsWith("/setup")) return 30_000; // pay runs, imports
  return DEFAULT_BUDGET_MS;
}

export class DeadlineError extends Error {
  constructor() {
    super("This took too long, so we stopped it.");
    this.name = "DeadlineError";
  }
}

/** Runs `fn` with a budget of `ms`, cancelled early if `outer` aborts (the person left). */
export function withBudget<T>(ms: number, outer: AbortSignal | undefined, fn: () => Promise<T>): Promise<T> {
  const signals = [AbortSignal.timeout(ms), ...(outer ? [outer] : [])];
  const signal = signals.length > 1 ? AbortSignal.any(signals) : signals[0]!;
  return store.run({ end: Date.now() + ms, signal }, fn);
}

/** Milliseconds left in this request's budget (Infinity outside a request). */
export function timeLeft(): number {
  const b = store.getStore();
  return b ? b.end - Date.now() : Number.POSITIVE_INFINITY;
}

/** Throws if the budget has run out or the person left. Call before each step. */
export function checkBudget() {
  const b = store.getStore();
  if (b && (b.signal.aborted || Date.now() >= b.end)) throw new DeadlineError();
}

/**
 * The signal for one outside call: aborts at the call's own limit or when the
 * request's budget runs out, whichever comes first.
 */
export function callSignal(ownMs: number): AbortSignal {
  const b = store.getStore();
  const own = AbortSignal.timeout(ownMs);
  return b ? AbortSignal.any([own, b.signal]) : own;
}

/** True for the errors an aborted or timed-out call throws, also when wrapped (drizzle wraps query errors). */
export function isTimeout(e: unknown): boolean {
  for (let x = e, depth = 0; x && depth < 5; x = (x as { cause?: unknown }).cause, depth++) {
    if (x instanceof DeadlineError) return true;
    if (x instanceof Error && (x.name === "AbortError" || x.name === "TimeoutError" || x.name === "DeadlineError")) return true;
  }
  return false;
}
