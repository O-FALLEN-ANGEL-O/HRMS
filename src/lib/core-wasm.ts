/**
 * Synchronous access to the Rust core (rust/comp → comp.wasm) for hot, pure functions:
 * payroll and tax, CSV, working days. On the server the compiled module is already on
 * globalThis (worker.ts; vitest.setup.ts in tests), so it is ready before the first request.
 * In the browser it streams from /comp.wasm; until then callers use the TypeScript reference,
 * which tests keep byte-for-byte identical to the Rust code.
 */
type Core = {
  memory: WebAssembly.Memory;
  hrp_bytes(n: number): number;
  hrp_bytes_free(p: number, n: number): void;
  payslip(p: number, n: number): bigint;
  csv(p: number, n: number): bigint;
  working_days(start: number, end: number, holidays: number, n: number, weekendMask: number): number;
  billing_quote(employees: number, unit: number, yearly: number, taxPct: number, out: number): void;
  hrp_alloc(n: number): number;
  hrp_free(p: number, n: number): void;
};

let core: Core | null = null;
let loading: Promise<void> | null = null;

export function rustCore(): Core | null {
  if (core) return core;
  const mod = (globalThis as { __HRP_COMP_WASM?: WebAssembly.Module }).__HRP_COMP_WASM;
  if (mod) {
    core = new WebAssembly.Instance(mod, {}).exports as unknown as Core;
    return core;
  }
  if (typeof window !== "undefined" && !loading)
    loading = WebAssembly.instantiateStreaming(fetch("/comp.wasm"), {})
      .then((r) => void (core = r.instance.exports as unknown as Core))
      .catch(() => void (loading = null));
  return null;
}

const enc = new TextEncoder();
const dec = new TextDecoder("utf-8", { ignoreBOM: true }); // keep the BOM that makes Excel read CSV as UTF-8

/** Calls a JSON-in, text-out Rust function. */
export function callText(c: Core, fn: "payslip" | "csv", input: string): string {
  const bytes = enc.encode(input);
  const cap = Math.max(1, bytes.length);
  const p = c.hrp_bytes(cap);
  new Uint8Array(c.memory.buffer, p, bytes.length).set(bytes);
  const packed = c[fn](p, bytes.length);
  c.hrp_bytes_free(p, cap);
  const outP = Number(packed >> 32n);
  const outN = Number(packed & 0xffffffffn);
  const text = dec.decode(new Uint8Array(c.memory.buffer, outP, outN).slice());
  c.hrp_bytes_free(outP, outN);
  return text;
}

const DAY = 86_400_000;
const dayNum = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY);

/** Working days through Rust, or null if the core isn't loaded yet. */
export function rustWorkingDays(start: string, end: string, holidays: string[], weekend: number[]): number | null {
  const c = rustCore();
  if (!c) return null;
  const hs = holidays.map(dayNum);
  const p = hs.length ? c.hrp_alloc(Math.ceil(hs.length / 2)) : 0; // hrp_alloc counts f64s (8 bytes) = 2 × i32
  if (hs.length) new Int32Array(c.memory.buffer, p, hs.length).set(hs);
  const mask = weekend.reduce((m, d) => m | (1 << d), 0);
  const n = c.working_days(dayNum(start), dayNum(end), p, hs.length, mask);
  if (hs.length) c.hrp_free(p, Math.ceil(hs.length / 2));
  return n >>> 0;
}

/** Subscription quote through Rust, or null if the core isn't loaded yet. */
export function rustQuote(employees: number, unit: number, yearly: boolean, taxPct: number): [number, number, number, number] | null {
  const c = rustCore();
  if (!c) return null;
  const p = c.hrp_alloc(4);
  c.billing_quote(employees, unit, yearly ? 1 : 0, taxPct, p);
  const q = Array.from(new Float64Array(c.memory.buffer, p, 4)) as [number, number, number, number];
  c.hrp_free(p, 4);
  return q;
}
