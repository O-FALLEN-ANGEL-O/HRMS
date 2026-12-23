/**
 * A country-agnostic monthly payroll calculator driven by editable rules.
 *
 * A rule set describes:
 *  - how annual pay splits into monthly earning components (basic, allowances…),
 *  - employer contributions (and whether quoted pay includes them, as Indian CTC does),
 *  - employee deductions: percentages with wage caps, banded rates, fixed amounts
 *    by threshold, and annualised progressive income tax.
 *
 * Amounts are in the rule set's currency and rounded to `decimals` places.
 * This is a calculator for planning and demos, not tax advice: real payroll
 * needs local review.
 */

import { callText, rustCore } from "../core-wasm";

export type Condition = { option: string; equals: string | number | boolean };

/** What a percentage is taken of. A component code (e.g. "basic") or one of these. */
export type Base = "gross" | "earnings" | "annual_pay" | string;

export type PercentRule = {
  type: "percent";
  code: string;
  label: string;
  base: Base;
  rate: number; // percent, e.g. 12 for 12%
  /** Monthly wage floor below which the base counts as zero (portion above is used). */
  baseFrom?: number;
  /** Monthly cap on the base. */
  baseCap?: number;
  /** Annual cap on the base (e.g. a social security wage base), spread evenly per month. */
  annualBaseCap?: number;
  /** Only applies when monthly gross (before proration) is at or below this. */
  maxGross?: number;
  minAmount?: number;
  maxAmount?: number;
  /** Reduces taxable income (e.g. pension, 401(k)). Deductions only. */
  preTax?: boolean;
  when?: Condition;
};

export type BandedRule = {
  type: "banded";
  code: string;
  label: string;
  base: Base;
  /** Monthly bands: `rate` percent applies to the part of the base between `from` and the next band's `from`. */
  bands: { from: number; rate: number }[];
  preTax?: boolean;
  when?: Condition;
};

export type ThresholdRule = {
  type: "threshold";
  code: string;
  label: string;
  base: Base;
  /** Monthly amount by base: the last threshold with base >= min wins. */
  steps: { min: number; amount: number }[];
  when?: Condition;
};

export type IncomeTaxRule = {
  type: "income_tax";
  code: string;
  label: string;
  /** Deducted from annual taxable pay before brackets. */
  standardDeduction?: number;
  /** Tax-free allowance, tapered by `taperRate` per unit of income over `taperFrom` (UK style). */
  allowance?: { amount: number; taperFrom?: number; taperRate?: number };
  /** Progressive brackets on annual taxable income; `upTo: null` = no upper limit. Rates in percent. */
  brackets: { upTo: number | null; rate: number }[];
  /** No tax at or under `limit` of taxable income; with marginal relief tax ≤ income above the limit (India 87A). */
  rebate?: { limit: number; marginalRelief?: boolean };
  /** Percent added on top of the tax (e.g. India's 4% cess). */
  surcharge?: number;
  when?: Condition;
};

export type DeductionRule = PercentRule | BandedRule | ThresholdRule | IncomeTaxRule;
export type EmployerRule = PercentRule | BandedRule | ThresholdRule;

export type ComponentRule =
  | { code: string; label: string; kind: "percent_of_pay"; rate: number } // percent of monthly pay
  | { code: string; label: string; kind: "percent_of"; of: string; rate: number } // percent of another component
  | { code: string; label: string; kind: "remainder" }; // what's left of gross

export type PayrollRules = {
  country: string;
  currency: string;
  name: string;
  /** Short note shown with the rules: tax year, assumptions, what's not covered. */
  note: string;
  decimals: number;
  /** True when quoted annual pay includes employer contributions (Indian CTC). */
  payIncludesEmployer: boolean;
  components: ComponentRule[];
  employer: EmployerRule[];
  deductions: DeductionRule[];
  /** Per-employee options this country's rules read, shown on the salary form. */
  options: { key: string; label: string; type: "boolean" | "number" | "select"; choices?: string[]; default: string | number | boolean; help?: string }[];
};

export type PayLine = { code: string; label: string; amount: number };

export type PayslipResult = {
  daysInPeriod: number;
  daysPayable: number;
  earnings: PayLine[];
  reimbursements: number;
  gross: number;
  deductions: PayLine[];
  totalDeductions: number;
  net: number;
  employer: PayLine[];
  employerCost: number;
  /** Full-month figures before proration, for salary previews. */
  monthlyGross: number;
};

export type PayInput = {
  annualPay: number;
  daysInPeriod: number;
  unpaidDays?: number;
  reimbursements?: number;
  options?: Record<string, unknown>;
  /** One-off earnings this month (bonus, arrears, leave encashment...). Taxable ones raise this month's income tax by the extra tax they cause over the year. */
  extraEarnings?: { code: string; label: string; amount: number; taxable: boolean }[];
  /** One-off deductions after tax (loan instalments, recoveries). */
  extraDeductions?: { code: string; label: string; amount: number }[];
};

const roundTo = (n: number, d: number) => {
  const f = 10 ** d;
  return Math.round((n + Number.EPSILON) * f) / f;
};

function applies(rule: { when?: Condition }, options: Record<string, unknown>) {
  if (!rule.when) return true;
  const v = options[rule.when.option];
  return v === rule.when.equals || String(v) === String(rule.when.equals);
}

/** Monthly components at full pay (before proration). */
export function splitComponents(rules: PayrollRules, monthlyGross: number, monthlyPay: number) {
  const out = new Map<string, number>();
  let assigned = 0;
  for (const c of rules.components) {
    if (c.kind === "percent_of_pay") {
      const v = (monthlyPay * c.rate) / 100;
      out.set(c.code, v);
      assigned += v;
    } else if (c.kind === "percent_of") {
      const v = ((out.get(c.of) ?? 0) * c.rate) / 100;
      out.set(c.code, v);
      assigned += v;
    }
  }
  for (const c of rules.components) if (c.kind === "remainder") out.set(c.code, Math.max(0, monthlyGross - assigned));
  return out;
}

function baseValue(base: Base, comps: Map<string, number>, gross: number, annualPay: number) {
  if (base === "gross" || base === "earnings") return gross;
  if (base === "annual_pay") return annualPay / 12;
  return comps.get(base) ?? 0;
}

function percentAmount(r: PercentRule, base: number, fullGross: number) {
  if (r.maxGross !== undefined && fullGross > r.maxGross) return 0;
  let b = Math.max(0, base - (r.baseFrom ?? 0));
  if (r.baseCap !== undefined) b = Math.min(b, r.baseCap - (r.baseFrom ?? 0));
  if (r.annualBaseCap !== undefined) b = Math.min(b, r.annualBaseCap / 12);
  let a = (Math.max(0, b) * r.rate) / 100;
  if (r.minAmount !== undefined && a > 0) a = Math.max(a, r.minAmount);
  if (r.maxAmount !== undefined) a = Math.min(a, r.maxAmount);
  return a;
}

function bandedAmount(r: BandedRule, base: number) {
  const bands = [...r.bands].sort((a, b) => a.from - b.from);
  let total = 0;
  bands.forEach((band, i) => {
    const upper = bands[i + 1]?.from ?? Infinity;
    if (base > band.from) total += ((Math.min(base, upper) - band.from) * band.rate) / 100;
  });
  return total;
}

function thresholdAmount(r: ThresholdRule, base: number) {
  let amount = 0;
  for (const s of [...r.steps].sort((a, b) => a.min - b.min)) if (base >= s.min) amount = s.amount;
  return amount;
}

/** Annual income tax on annual taxable pay (after pre-tax deductions). */
export function annualIncomeTax(r: IncomeTaxRule, annualIncome: number): number {
  let taxable = Math.max(0, annualIncome - (r.standardDeduction ?? 0));
  if (r.allowance) {
    let allowance = r.allowance.amount;
    if (r.allowance.taperFrom !== undefined && taxable > r.allowance.taperFrom) {
      allowance = Math.max(0, allowance - (taxable - r.allowance.taperFrom) * (r.allowance.taperRate ?? 0.5));
    }
    taxable = Math.max(0, taxable - allowance);
  }
  if (r.rebate && taxable <= r.rebate.limit) return 0;
  let tax = 0;
  let lower = 0;
  for (const b of r.brackets) {
    const upper = b.upTo ?? Infinity;
    if (taxable > lower) tax += ((Math.min(taxable, upper) - lower) * b.rate) / 100;
    lower = upper;
  }
  if (r.rebate?.marginalRelief) tax = Math.min(tax, taxable - r.rebate.limit);
  return tax * (1 + (r.surcharge ?? 0) / 100);
}

/**
 * Payslip maths. Runs in the Rust core (rust/comp/src/payroll.rs) whenever it's loaded, which on the
 * server is always; `computePayslipTs` is the reference the Rust port is tested against.
 */
export function computePayslip(rules: PayrollRules, input: PayInput): PayslipResult {
  const c = rustCore();
  if (!c) return computePayslipTs(rules, input);
  const out = JSON.parse(callText(c, "payslip", JSON.stringify({ rules, input }))) as PayslipResult & { error?: string };
  if (out.error) throw new Error(out.error);
  return out;
}

export function computePayslipTs(rules: PayrollRules, input: PayInput): PayslipResult {
  const options = { ...Object.fromEntries(rules.options.map((o) => [o.key, o.default])), ...(input.options ?? {}) };
  const d = rules.decimals;
  const monthlyPay = input.annualPay / 12;

  // Employer contributions at full pay; when pay includes them, gross is what's left.
  // Contributions based on a component need the components first, so iterate once:
  // assume gross = pay, split, compute employer, then recompute gross.
  let monthlyGross = monthlyPay;
  let comps = splitComponents(rules, monthlyGross, monthlyPay);
  const employerFull = () =>
    rules.employer
      .filter((r) => applies(r, options))
      .map((r) => {
        const base = baseValue(r.base, comps, monthlyGross, input.annualPay);
        const amount = r.type === "percent" ? percentAmount(r, base, monthlyGross) : r.type === "banded" ? bandedAmount(r, base) : thresholdAmount(r, base);
        return { code: r.code, label: r.label, amount };
      });
  if (rules.payIncludesEmployer) {
    const employerTotal = employerFull().reduce((s, l) => s + l.amount, 0);
    monthlyGross = monthlyPay - employerTotal;
    comps = splitComponents(rules, monthlyGross, monthlyPay);
  }
  const fullGross = monthlyGross;

  // Proration for unpaid days.
  const daysInPeriod = input.daysInPeriod;
  const daysPayable = Math.max(0, daysInPeriod - (input.unpaidDays ?? 0));
  const factor = daysInPeriod > 0 ? daysPayable / daysInPeriod : 0;
  const earnings: PayLine[] = rules.components.map((c) => ({ code: c.code, label: c.label, amount: roundTo((comps.get(c.code) ?? 0) * factor, d) }));
  const earned = earnings.reduce((s, l) => s + l.amount, 0);
  const earnedComps = new Map(earnings.map((l) => [l.code, l.amount]));

  // Employer contributions on what was actually earned.
  const employer: PayLine[] = rules.employer
    .filter((r) => applies(r, options))
    .map((r) => {
      const base = baseValue(r.base, earnedComps, earned, input.annualPay * factor);
      const amount = r.type === "percent" ? percentAmount(r, base, fullGross) : r.type === "banded" ? bandedAmount(r, base) : thresholdAmount(r, base);
      return { code: r.code, label: r.label, amount: roundTo(amount, d) };
    })
    .filter((l) => l.amount !== 0);

  // Deductions other than income tax first (some reduce taxable pay).
  const deductions: PayLine[] = [];
  let preTaxMonthly = 0;
  for (const r of rules.deductions) {
    if (!applies(r, options) || r.type === "income_tax") continue;
    const base = baseValue(r.base, earnedComps, earned, input.annualPay * factor);
    const amount = r.type === "percent" ? percentAmount(r, base, fullGross) : r.type === "banded" ? bandedAmount(r, base) : thresholdAmount(r, base);
    if ((r.type === "percent" || r.type === "banded") && r.preTax) {
      // Pre-tax at full pay, so the annual projection isn't skewed by one short month.
      const fullBase = baseValue(r.base, comps, fullGross, input.annualPay);
      preTaxMonthly += r.type === "percent" ? percentAmount(r, fullBase, fullGross) : bandedAmount(r, fullBase);
    }
    deductions.push({ code: r.code, label: r.label, amount: roundTo(amount, d) });
  }
  // Income tax: projected on a full year at this pay, spread evenly.
  const extras = (input.extraEarnings ?? []).filter((x) => x.amount);
  const taxableExtra = extras.filter((x) => x.taxable).reduce((a, x) => a + x.amount, 0);
  for (const r of rules.deductions) {
    if (!applies(r, options) || r.type !== "income_tax") continue;
    const base = (fullGross - preTaxMonthly) * 12;
    const annual = annualIncomeTax(r, base);
    // A one-off taxable payment is taxed at the extra it adds to the year's tax.
    const oneOff = taxableExtra > 0 ? annualIncomeTax(r, base + taxableExtra) - annual : 0;
    deductions.push({ code: r.code, label: r.label, amount: roundTo(annual / 12 + oneOff, d) });
  }
  for (const x of input.extraDeductions ?? []) if (x.amount) deductions.push({ code: x.code, label: x.label, amount: roundTo(x.amount, d) });
  for (const x of extras) earnings.push({ code: x.code, label: x.label, amount: roundTo(x.amount, d) });
  const extraTotal = extras.reduce((a, x) => a + x.amount, 0);

  const reimbursements = roundTo(input.reimbursements ?? 0, d);
  const gross = roundTo(earned + extraTotal + reimbursements, d);
  const nonZero = deductions.filter((l) => l.amount !== 0);
  const totalDeductions = roundTo(
    nonZero.reduce((s, l) => s + l.amount, 0),
    d,
  );
  const employerTotal = roundTo(
    employer.reduce((s, l) => s + l.amount, 0),
    d,
  );
  return {
    daysInPeriod,
    daysPayable,
    earnings,
    reimbursements,
    gross,
    deductions: nonZero,
    totalDeductions,
    net: roundTo(gross - totalDeductions, d),
    employer,
    employerCost: roundTo(earned + extraTotal + employerTotal + reimbursements, d),
    monthlyGross: roundTo(fullGross, d),
  };
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Light validation for rules edited by hand. Returns a list of problems. */
export function validateRules(x: unknown): string[] {
  const problems: string[] = [];
  const r = x as Partial<PayrollRules>;
  if (!r || typeof r !== "object") return ["Rules must be a JSON object."];
  if (!/^[A-Z]{2}$/.test(String(r.country))) problems.push("country must be a 2-letter code.");
  if (!/^[A-Z]{3}$/.test(String(r.currency))) problems.push("currency must be a 3-letter code.");
  if (!Array.isArray(r.components) || r.components.length === 0) problems.push("components must list at least one earning.");
  if (!Array.isArray(r.employer)) problems.push("employer must be a list (it can be empty).");
  if (!Array.isArray(r.deductions)) problems.push("deductions must be a list (it can be empty).");
  if (!Array.isArray(r.options)) problems.push("options must be a list (it can be empty).");
  if (typeof r.decimals !== "number" || r.decimals < 0 || r.decimals > 3) problems.push("decimals must be 0 to 3.");
  const remainders = (r.components ?? []).filter((c) => c.kind === "remainder").length;
  if (remainders > 1) problems.push("only one component can be the remainder.");
  for (const d of [...(r.deductions ?? []), ...(r.employer ?? [])]) {
    if (!d.code || !d.label) problems.push("every rule needs a code and a label.");
    if (!["percent", "banded", "threshold", "income_tax"].includes(d.type)) problems.push(`unknown rule type "${(d as { type: string }).type}".`);
  }
  if (problems.length === 0) {
    try {
      computePayslip(r as PayrollRules, { annualPay: 600_000, daysInPeriod: 30 });
    } catch (e) {
      problems.push(`rules failed a test calculation: ${(e as Error).message}`);
    }
  }
  return problems;
}
