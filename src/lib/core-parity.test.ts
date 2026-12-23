import { describe, expect, it } from "vitest";
import { rustCore } from "./core-wasm";
import { computePayslip, computePayslipTs, type PayrollRules } from "./payroll/engine";
import { PAYROLL_PRESETS as PRESETS } from "./payroll/presets";
import { toCsv, toCsvTs } from "./csv";
import { addDays, workingDays, workingDaysTs } from "./utils";

/** The Rust core must give exactly what the TypeScript reference gives, for every country preset. */
describe("Rust core matches the TypeScript reference", () => {
  it("is loaded in tests", () => expect(rustCore()).not.toBeNull());

  const presets = Object.values(PRESETS) as PayrollRules[];
  const pays = [0, 1, 18_000, 250_000, 600_000, 1_200_000, 3_650_000, 12_500_000, 95_000_000];
  it.each(presets.map((p) => [p.country, p] as const))("payslips for %s", (_, rules) => {
    for (const annualPay of pays)
      for (const unpaidDays of [0, 3, 31])
        for (const optionSet of [
          {},
          Object.fromEntries(rules.options.map((o) => [o.key, o.type === "boolean" ? !o.default : o.type === "number" ? 2 : (o.choices?.at(-1) ?? o.default)])),
        ]) {
          const input = {
            annualPay,
            daysInPeriod: 31,
            unpaidDays,
            reimbursements: annualPay ? 1234.56 : 0,
            options: optionSet,
            extraEarnings: [
              { code: "bonus", label: "Bonus", amount: annualPay / 10, taxable: true },
              { code: "gift", label: "Gift", amount: 999.99, taxable: false },
            ],
            extraDeductions: [{ code: "loan", label: "Loan", amount: 2500.5 }],
          };
          expect(computePayslip(rules, input), `${rules.country} ${annualPay} ${unpaidDays}`).toEqual(computePayslipTs(rules, input));
        }
  });

  it("CSV is byte-identical, formulas blocked", () => {
    const rows = [
      { name: "=1+1", n: 3, f: 0.1 + 0.2, ok: true, none: null, obj: { a: [1, "x"] }, q: 'say "hi", ok', nl: "a\nb" },
      { name: "+cmd", n: -4.5, at: "@sum", tab: "\tx", big: 1e21, small: 1e-7, neg: -0 },
      { name: "Asha Rao", n: 12_345_678_901 },
    ];
    expect(toCsv(rows)).toBe(toCsvTs(rows));
    expect(toCsv(rows, ["n", "name", "missing"])).toBe(toCsvTs(rows, ["n", "name", "missing"]));
    expect(toCsv([])).toBe(toCsvTs([]));
  });

  it("working days agree across weekends and holidays", () => {
    const weekends = [[0, 6], [5, 6], [5], [0], []];
    let start = "2025-12-20";
    for (let i = 0; i < 60; i++) {
      const end = addDays(start, (i * 7) % 45);
      const hol = [addDays(start, 2), addDays(start, 9), "2026-01-26"];
      for (const w of weekends) expect(workingDays(start, end, hol, w)).toBe(workingDaysTs(start, end, hol, w));
      start = addDays(start, 11);
    }
    expect(workingDays("2026-12-25", "2026-12-21")).toBe(0);
  });
});

import { quoteTs } from "./plans";
import { rustQuote } from "./core-wasm";

describe("billing quotes", () => {
  it("Rust and TypeScript agree", () => {
    for (const n of [0, 1, 9, 10, 11, 25, 137, 999, 10.5])
      for (const unit of [99, 2])
        for (const yearly of [false, true]) for (const tax of [0, 18]) expect(rustQuote(n, unit, yearly, tax)).toEqual(quoteTs(n, unit, yearly, tax));
  });
});
