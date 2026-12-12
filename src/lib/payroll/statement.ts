import type { PayLine } from "@/db/schema";

/** The months (YYYY-MM) in a tax year. India and the UK run April to March; elsewhere the calendar year. */
export function taxYearMonths(country: string, startYear: number) {
  const aprToMar = country === "IN" || country === "GB";
  return Array.from({ length: 12 }, (_, i) => {
    const m = aprToMar ? 3 + i : i;
    const y = startYear + Math.floor(m / 12);
    return `${y}-${String((m % 12) + 1).padStart(2, "0")}`;
  });
}

/** The tax year a given month belongs to, as its starting calendar year. */
export function taxYearOf(country: string, month: string) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return (country === "IN" || country === "GB") && m < 4 ? y - 1 : y;
}

export function taxYearLabel(country: string, startYear: number) {
  if (country === "IN") return `FY ${startYear}-${String(startYear + 1).slice(2)} (AY ${startYear + 1}-${String(startYear + 2).slice(2)})`;
  if (country === "GB") return `${startYear}/${String(startYear + 1).slice(2)}`;
  return String(startYear);
}

export type SlipForStatement = { month: string; currency: string; gross: number; net: number; earnings: PayLine[]; deductions: PayLine[] };

export type Statement = {
  currency: string;
  months: number;
  gross: number;
  net: number;
  tax: number;
  earnings: { label: string; amount: number }[];
  deductions: { code: string; label: string; amount: number }[];
  byCode: Record<string, number>;
  quarters: { gross: number; tax: number }[];
};

/** Totals a year of finalized payslips. `taxCodes` are the income tax lines in the country's rules. */
export function summarize(slips: SlipForStatement[], months: string[], taxCodes: Set<string>): Statement {
  const earn = new Map<string, number>();
  const ded = new Map<string, { label: string; amount: number }>();
  const byCode: Record<string, number> = {};
  const quarters = [0, 1, 2, 3].map(() => ({ gross: 0, tax: 0 }));
  let gross = 0;
  let net = 0;
  let tax = 0;
  for (const s of slips) {
    const qi = Math.floor(months.indexOf(s.month) / 3);
    if (qi < 0) continue;
    gross += s.gross;
    net += s.net;
    quarters[qi]!.gross += s.gross;
    for (const l of s.earnings) earn.set(l.label, (earn.get(l.label) ?? 0) + l.amount);
    for (const l of s.deductions) {
      const key = l.code.includes(":") ? l.code.split(":")[0]! : l.code;
      const d = ded.get(key) ?? { label: key === "loan" ? "Loan recovery" : key === "adj" ? "Other deductions" : l.label, amount: 0 };
      d.amount += l.amount;
      ded.set(key, d);
      byCode[key] = (byCode[key] ?? 0) + l.amount;
      if (taxCodes.has(l.code)) {
        tax += l.amount;
        quarters[qi]!.tax += l.amount;
      }
    }
  }
  const r = (n: number) => Math.round(n * 100) / 100;
  return {
    currency: slips[0]?.currency ?? "",
    months: new Set(slips.map((s) => s.month)).size,
    gross: r(gross),
    net: r(net),
    tax: r(tax),
    earnings: [...earn].map(([label, amount]) => ({ label, amount: r(amount) })),
    deductions: [...ded].map(([code, d]) => ({ code, label: d.label, amount: r(d.amount) })),
    byCode: Object.fromEntries(Object.entries(byCode).map(([k, v]) => [k, r(v)])),
    quarters: quarters.map((q) => ({ gross: r(q.gross), tax: r(q.tax) })),
  };
}

/** The boxes each country's official year-end form shows, filled from the totals. */
export function formBoxes(country: string, s: Statement): { form: string; note: string; boxes: [string, number | string][] } {
  const c = s.byCode;
  if (country === "US") {
    const pre = c["401k"] ?? 0;
    return {
      form: "Form W-2 summary",
      note: "Wage and Tax Statement figures for reference. File the official W-2 through the SSA or your payroll provider.",
      boxes: [
        ["1 Wages, tips, other compensation", s.gross - pre],
        ["2 Federal income tax withheld", c.fit ?? 0],
        ["3 Social security wages", Math.min(s.gross, 184_500)],
        ["4 Social security tax withheld", c.ss ?? 0],
        ["5 Medicare wages and tips", s.gross],
        ["6 Medicare tax withheld", c.medicare ?? 0],
        ["12a D: Elective deferrals to a 401(k)", pre],
        ["17 State income tax", c.sit ?? 0],
      ],
    };
  }
  if (country === "GB") {
    return {
      form: "P60 summary",
      note: "End of year certificate figures for reference. Your official P60 comes from the payroll software that reports to HMRC.",
      boxes: [
        ["Pay in this employment", s.gross],
        ["Tax deducted in this employment", c.paye ?? 0],
        ["Employee NI contributions", c.ni ?? 0],
        ["Pension contributions", c.pension ?? 0],
        ["Final tax code", "1257L"],
      ],
    };
  }
  if (country === "IN") {
    const std = 75_000;
    const pt = c.pt ?? 0;
    const taxable = Math.max(0, s.gross - std - pt);
    return {
      form: "Form 16 Part B summary",
      note: "Salary and TDS details under section 192, new tax regime, for reference. The signed Form 16 is generated from TRACES after the Q4 24Q return is filed.",
      boxes: [
        ["1 Gross salary (section 17(1))", s.gross],
        ["4(a) Standard deduction (section 16(ia))", Math.min(std, s.gross)],
        ["4(c) Tax on employment (section 16(iii))", pt],
        ["6 Income chargeable under the head Salaries", taxable],
        ["Employee provident fund (not deductible in new regime)", c.pf ?? 0],
        ["Tax deducted at source (TDS)", c.tds ?? 0],
      ],
    };
  }
  return {
    form: "Annual pay statement",
    note: "Year totals from finalized payslips, for reference.",
    boxes: [
      ["Gross pay", s.gross],
      ["Income tax withheld", s.tax],
      ["Net pay", s.net],
    ],
  };
}
