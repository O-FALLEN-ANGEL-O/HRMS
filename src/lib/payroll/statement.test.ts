import { describe, expect, it } from "vitest";
import { formBoxes, summarize, taxYearMonths, taxYearOf } from "./statement";

describe("tax statements", () => {
  it("uses April to March in India", () => {
    expect(taxYearMonths("IN", 2026)[0]).toBe("2026-04");
    expect(taxYearMonths("IN", 2026)[11]).toBe("2027-03");
    expect(taxYearOf("IN", "2027-02")).toBe(2026);
    expect(taxYearMonths("US", 2026)[0]).toBe("2026-01");
  });
  it("totals a year and fills W-2 boxes", () => {
    const months = taxYearMonths("US", 2026);
    const slip = (month: string) => ({
      month,
      currency: "USD",
      gross: 10_000,
      net: 7_000,
      earnings: [{ code: "base", label: "Base", amount: 10_000 }],
      deductions: [
        { code: "fit", label: "Federal", amount: 1_500 },
        { code: "401k", label: "401(k)", amount: 500 },
        { code: "loan:abc", label: "Loan", amount: 100 },
      ],
    });
    const s = summarize([slip("2026-01"), slip("2026-05"), slip("2025-12")], months, new Set(["fit"]));
    expect(s.gross).toBe(20_000);
    expect(s.tax).toBe(3_000);
    expect(s.quarters[0]).toEqual({ gross: 10_000, tax: 1_500 });
    expect(s.byCode.loan).toBe(200);
    const w2 = formBoxes("US", s);
    expect(w2.boxes[0]![1]).toBe(19_000);
  });
});

import { gratuity } from "./settlement";
describe("gratuity", () => {
  it("India needs 5 years, rounds part years over 6 months", () => {
    expect(gratuity("IN", 26_000, 4.9).amount).toBe(0);
    expect(gratuity("IN", 26_000, 5.7).amount).toBe(15_000 * 6);
  });
  it("UAE uses 21 then 30 days", () => {
    const daily = (36_500 * 12) / 365;
    expect(gratuity("AE", 36_500, 6).amount).toBe(Math.round(daily * (105 + 30)));
  });
});
