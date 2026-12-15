/**
 * The Rust compensation engine (rust/comp), compiled to WebAssembly.
 * One `.wasm` everywhere so the browser's live numbers and the server's checks agree:
 *  - Workers: worker.ts imports the module (Workers can't compile WASM from bytes) and
 *    leaves it on globalThis;
 *  - browser: streamed from /comp.wasm;
 *  - Node tests: vitest.setup.ts preloads it the same way worker.ts does.
 * Rebuild with `npm run wasm` after changing the Rust code.
 */

export const FLAG = { aboveMax: 1, belowMin: 2, offGuideline: 4, inversion: 8, needsAdmin: 16, unrated: 32 } as const;
export const ADMIN_OVER_PCT = 15;

/** Merit guideline: rows are ratings 1..5, columns are compa-ratio zones (below 0.9, 0.9-1.1, above 1.1). */
export type Matrix = [number, number, number][];
export const DEFAULT_MATRIX: Matrix = [
  [0, 0, 0],
  [2, 1.5, 1],
  [5, 4, 3],
  [8, 6.5, 5],
  [12, 10, 8],
];

export type PlanRow = { pay: number; min?: number | null; mid?: number | null; max?: number | null; rating?: number | null; proposedPct?: number | null };
export type PlanResult = {
  rows: { compa: number; guidelinePct: number; pct: number; newPay: number; newCompa: number; flags: number }[];
  totalCurrent: number;
  totalNew: number;
  spendPct: number;
  flagged: number;
  maxPct: number;
};

type Exports = {
  memory: WebAssembly.Memory;
  compa_ratio(pay: number, mid: number): number;
  range_position(pay: number, min: number, max: number): number;
  round_to(amount: number, step: number): number;
  guideline(rating: number, compa: number, matrix: number): number;
  plan(n: number, rows: number, matrix: number, step: number, out: number): number;
  hrp_alloc(n: number): number;
  hrp_free(p: number, n: number): void;
};

let ready: Promise<Exports> | null = null;

async function load(): Promise<Exports> {
  const g = globalThis as { __HRP_COMP_WASM?: WebAssembly.Module };
  let mod = g.__HRP_COMP_WASM;
  if (!mod && typeof window !== "undefined") {
    mod = await WebAssembly.compileStreaming(fetch("/comp.wasm")).catch(async () => WebAssembly.compile(await (await fetch("/comp.wasm")).arrayBuffer()));
  }
  if (!mod) throw new Error("Comp engine not loaded: worker.ts (server) or /comp.wasm (browser) provides it; tests preload it in vitest.setup.ts.");
  const instance: WebAssembly.Instance = await WebAssembly.instantiate(mod, {});
  return instance.exports as unknown as Exports;
}

function engine() {
  ready ??= load().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

/** Currency rounding step for new salaries: whole hundreds for low-value currencies, whole units otherwise. */
export function roundingStep(currency: string) {
  return ["INR", "JPY", "KRW", "IDR", "PHP", "VND", "HUF", "LKR", "PKR", "NGN", "KES"].includes(currency) ? 100 : 1;
}

export async function compaRatio(pay: number, mid: number | null | undefined) {
  return (await engine()).compa_ratio(pay, mid ?? 0);
}

export async function rangePosition(pay: number, min: number, max: number) {
  return (await engine()).range_position(pay, min, max);
}

/** Plan raises for many people at once: guideline, new pay, compa-ratios, budget and fairness flags. */
export async function plan(rows: PlanRow[], matrix: Matrix = DEFAULT_MATRIX, step = 1): Promise<PlanResult> {
  const e = await engine();
  const n = rows.length;
  const inLen = n * 6;
  const outLen = n * 6 + 5;
  const pIn = e.hrp_alloc(Math.max(1, inLen));
  const pM = e.hrp_alloc(15);
  const pOut = e.hrp_alloc(outLen);
  try {
    const f64 = () => new Float64Array(e.memory.buffer);
    const buf = f64();
    rows.forEach((r, i) => {
      buf.set([r.pay, r.min ?? 0, r.mid ?? 0, r.max ?? 0, r.rating ?? 0, r.proposedPct ?? NaN], pIn / 8 + i * 6);
    });
    buf.set(matrix.flat().slice(0, 15), pM / 8);
    e.plan(n, pIn, pM, step, pOut);
    const out = f64().slice(pOut / 8, pOut / 8 + outLen);
    const s = n * 6;
    return {
      rows: rows.map((_, i) => ({
        compa: out[i * 6]!,
        guidelinePct: out[i * 6 + 1]!,
        pct: out[i * 6 + 2]!,
        newPay: out[i * 6 + 3]!,
        newCompa: out[i * 6 + 4]!,
        flags: out[i * 6 + 5]!,
      })),
      totalCurrent: out[s]!,
      totalNew: out[s + 1]!,
      spendPct: out[s + 2]!,
      flagged: out[s + 3]!,
      maxPct: out[s + 4]!,
    };
  } finally {
    e.hrp_free(pIn, Math.max(1, inLen));
    e.hrp_free(pM, 15);
    e.hrp_free(pOut, outLen);
  }
}

/** One person's raise, checked by the same engine. */
export async function single(row: PlanRow, step = 1, matrix: Matrix = DEFAULT_MATRIX) {
  return (await plan([row], matrix, step)).rows[0]!;
}
