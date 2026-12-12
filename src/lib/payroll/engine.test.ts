import { describe, expect, it } from "vitest";
import { annualIncomeTax, computePayslip, daysInMonth, validateRules, type IncomeTaxRule } from "./engine";
import { PAYROLL_PRESETS, genericRules } from "./presets";

const { IN, US, GB, AE, SG } = PAYROLL_PRESETS as Required<typeof PAYROLL_PRESETS>;
const line = (lines: { code: string; amount: number }[], code: string) => lines.find((l) => l.code === code)?.amount ?? 0;
const tds = IN!.deductions.find((d) => d.type === "income_tax") as IncomeTaxRule;

describe("India", () => {
  it("splits CTC with basic at half and employer PF capped at the wage ceiling", () => {
    const p = computePayslip(IN!, { annualPay: 12_00_000, daysInPeriod: 30 });
    expect(line(p.earnings, "basic")).toBe(50_000);
    expect(line(p.employer, "er_pf")).toBe(1_800);
    expect(p.gross).toBe(98_200);
    expect(p.employerCost).toBe(100_000);
  });

  it("uses actual basic for PF below the ceiling", () => {
    const p = computePayslip(IN!, { annualPay: 2_40_000, daysInPeriod: 30 });
    expect(line(p.earnings, "basic")).toBe(10_000);
    expect(line(p.deductions, "pf")).toBe(1_200);
  });

  it("is zero tax up to the 87A limit after standard deduction", () => {
    expect(annualIncomeTax(tds, 12_75_000)).toBe(0);
  });

  it("applies marginal relief just above the limit", () => {
    expect(Math.round(annualIncomeTax(tds, 12_85_000))).toBe(10_400);
  });

  it("computes slab tax for higher incomes", () => {
    expect(Math.round(annualIncomeTax(tds, 20_75_000))).toBe(2_08_000);
  });

  it("deducts ESI only for gross at or under 21,000", () => {
    expect(line(computePayslip(IN!, { annualPay: 2_40_000, daysInPeriod: 30 }).deductions, "esi")).toBeGreaterThan(0);
    expect(line(computePayslip(IN!, { annualPay: 6_00_000, daysInPeriod: 30 }).deductions, "esi")).toBe(0);
  });

  it("charges professional tax from 25,000 gross", () => {
    expect(line(computePayslip(IN!, { annualPay: 3_00_000, daysInPeriod: 30 }).deductions, "pt")).toBe(0);
    expect(line(computePayslip(IN!, { annualPay: 4_00_000, daysInPeriod: 30 }).deductions, "pt")).toBe(200);
  });
});

describe("any country", () => {
  it("prorates earnings for unpaid days and keeps net consistent", () => {
    for (const rules of [IN!, US!, GB!, AE!, SG!]) {
      const full = computePayslip(rules, { annualPay: 1_200_000, daysInPeriod: 30 });
      const short = computePayslip(rules, { annualPay: 1_200_000, daysInPeriod: 30, unpaidDays: 3 });
      expect(short.daysPayable).toBe(27);
      expect(short.gross).toBeLessThan(full.gross);
      for (const p of [full, short]) expect(p.net).toBeCloseTo(p.gross - p.totalDeductions, 2);
    }
  });

  it("adds reimbursements to gross without taxing them", () => {
    const a = computePayslip(US!, { annualPay: 90_000, daysInPeriod: 31 });
    const b = computePayslip(US!, { annualPay: 90_000, daysInPeriod: 31, reimbursements: 250 });
    expect(b.gross - a.gross).toBeCloseTo(250, 2);
    expect(b.totalDeductions).toBeCloseTo(a.totalDeductions, 2);
  });

  it("validates presets and the generic template", () => {
    for (const r of [IN!, US!, GB!, AE!, SG!, genericRules("FR", "EUR")]) expect(validateRules(r)).toEqual([]);
    expect(validateRules({ country: "x" }).length).toBeGreaterThan(0);
  });
});

describe("United States", () => {
  it("withholds FICA and federal tax on a $90k salary", () => {
    const p = computePayslip(US!, { annualPay: 90_000, daysInPeriod: 30, options: { stateTax: false } });
    expect(p.gross).toBe(7_500);
    expect(line(p.deductions, "ss")).toBe(465);
    expect(line(p.deductions, "medicare")).toBe(108.75);
    // taxable 73,900: 1,240 + 4,560 + 22% of 23,500 = 10,970 a year
    expect(line(p.deductions, "fit")).toBeCloseTo(10_970 / 12, 2);
  });

  it("caps Social Security at the wage base and lowers tax with 401(k)", () => {
    const rich = computePayslip(US!, { annualPay: 400_000, daysInPeriod: 30 });
    expect(line(rich.deductions, "ss")).toBeCloseTo((184_500 / 12) * 0.062, 2);
    const a = computePayslip(US!, { annualPay: 90_000, daysInPeriod: 30, options: { retirement: false } });
    const b = computePayslip(US!, { annualPay: 90_000, daysInPeriod: 30, options: { retirement: true } });
    expect(line(b.deductions, "fit")).toBeLessThan(line(a.deductions, "fit"));
  });
});

describe("United Kingdom", () => {
  it("charges PAYE and NI on a £45k salary", () => {
    const p = computePayslip(GB!, { annualPay: 45_000, daysInPeriod: 30, options: { pension: false } });
    // tax: (45,000 - 12,570) * 20% = 6,486; NI: (3,750 - 1,047.5) * 8%
    expect(line(p.deductions, "paye")).toBeCloseTo(6_486 / 12, 2);
    expect(line(p.deductions, "ni")).toBeCloseTo(216.2, 2);
  });

  it("tapers the personal allowance above £100k", () => {
    const tax = GB!.deductions.find((d) => d.type === "income_tax") as IncomeTaxRule;
    // at £125,140 the allowance is gone
    expect(annualIncomeTax(tax, 125_140)).toBeCloseTo(37_700 * 0.2 + (125_140 - 37_700) * 0.4, 0);
  });
});

describe("UAE and Singapore", () => {
  it("withholds nothing for an expat in the UAE but accrues gratuity", () => {
    const p = computePayslip(AE!, { annualPay: 240_000, daysInPeriod: 30 });
    expect(p.totalDeductions).toBe(0);
    expect(line(p.earnings, "basic")).toBe(12_000);
    expect(line(p.employer, "gratuity")).toBeCloseTo(699.6, 1);
  });

  it("caps CPF at the ordinary wage ceiling", () => {
    const p = computePayslip(SG!, { annualPay: 180_000, daysInPeriod: 30 });
    expect(line(p.deductions, "cpf")).toBe(1_600);
    expect(line(p.employer, "sdl")).toBe(11.25);
    const foreigner = computePayslip(SG!, { annualPay: 180_000, daysInPeriod: 30, options: { cpf: false } });
    expect(foreigner.totalDeductions).toBe(0);
  });
});

it("knows month lengths", () => {
  expect(daysInMonth("2026-02")).toBe(28);
  expect(daysInMonth("2028-02")).toBe(29);
});

describe("one-off pay", () => {
  it("adds a taxable bonus with its marginal tax, and a post-tax loan instalment", async () => {
    const { PAYROLL_PRESETS } = await import("./presets");
    const rules = PAYROLL_PRESETS.GB!;
    const base = computePayslip(rules, { annualPay: 60_000, daysInPeriod: 30 });
    const withBonus = computePayslip(rules, {
      annualPay: 60_000,
      daysInPeriod: 30,
      extraEarnings: [{ code: "bonus", label: "Bonus", amount: 5_000, taxable: true }],
      extraDeductions: [{ code: "loan:1", label: "Loan instalment", amount: 200 }],
    });
    expect(withBonus.gross).toBeCloseTo(base.gross + 5_000, 2);
    const tax = (s: typeof base) => s.deductions.find((l) => l.code === "paye")!.amount;
    // £5,000 at 40% higher rate on top of a £60k salary.
    expect(tax(withBonus) - tax(base)).toBeCloseTo(2_000, 0);
    expect(withBonus.deductions.find((l) => l.code === "loan:1")!.amount).toBe(200);
  });
});
