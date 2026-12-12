/**
 * Starting payroll rules for five countries. Each company can edit its copy in
 * Settings > Payroll rules. Figures are for the tax year current in late 2026
 * and simplified (see each `note`); check them with a local payroll adviser
 * before paying real people.
 */
import type { PayrollRules } from "./engine";

const IN: PayrollRules = {
  country: "IN",
  currency: "INR",
  name: "India — new tax regime",
  note: "FY 2026-27. Pay is annual CTC including employer PF. PF 12% of basic up to ₹15,000; ESI when monthly gross is ₹21,000 or less; Karnataka professional tax; TDS estimated under the new regime with the 87A rebate and 4% cess. Old-regime exemptions are not modelled.",
  decimals: 0,
  payIncludesEmployer: true,
  components: [
    { code: "basic", label: "Basic", kind: "percent_of_pay", rate: 50 },
    { code: "hra", label: "House rent allowance", kind: "percent_of", of: "basic", rate: 50 },
    { code: "special", label: "Special allowance", kind: "remainder" },
  ],
  employer: [
    { type: "percent", code: "er_pf", label: "Employer PF", base: "basic", rate: 12, baseCap: 15_000 },
    { type: "percent", code: "er_esi", label: "Employer ESI", base: "gross", rate: 3.25, maxGross: 21_000 },
  ],
  deductions: [
    { type: "percent", code: "pf", label: "Provident fund", base: "basic", rate: 12, baseCap: 15_000 },
    { type: "percent", code: "esi", label: "ESI", base: "gross", rate: 0.75, maxGross: 21_000 },
    {
      type: "threshold",
      code: "pt",
      label: "Professional tax",
      base: "earnings",
      steps: [
        { min: 0, amount: 0 },
        { min: 25_000, amount: 200 },
      ],
    },
    {
      type: "income_tax",
      code: "tds",
      label: "Income tax (TDS)",
      standardDeduction: 75_000,
      brackets: [
        { upTo: 400_000, rate: 0 },
        { upTo: 800_000, rate: 5 },
        { upTo: 1_200_000, rate: 10 },
        { upTo: 1_600_000, rate: 15 },
        { upTo: 2_000_000, rate: 20 },
        { upTo: 2_400_000, rate: 25 },
        { upTo: null, rate: 30 },
      ],
      rebate: { limit: 1_200_000, marginalRelief: true },
      surcharge: 4,
    },
  ],
  options: [],
};

const US: PayrollRules = {
  country: "US",
  currency: "USD",
  name: "United States — federal",
  note: "Tax year 2026, single filer with the standard deduction and no credits. Social Security 6.2% up to the $184,500 wage base (spread evenly by month), Medicare 1.45%. State income tax is a flat rate you set per person. Additional Medicare tax and local taxes are not modelled.",
  decimals: 2,
  payIncludesEmployer: false,
  components: [{ code: "base", label: "Base salary", kind: "remainder" }],
  employer: [
    { type: "percent", code: "er_ss", label: "Social Security (employer)", base: "gross", rate: 6.2, annualBaseCap: 184_500 },
    { type: "percent", code: "er_medicare", label: "Medicare (employer)", base: "gross", rate: 1.45 },
    { type: "percent", code: "futa", label: "Federal unemployment (FUTA)", base: "gross", rate: 0.6, annualBaseCap: 7_000 },
  ],
  deductions: [
    { type: "percent", code: "401k", label: "401(k)", base: "gross", rate: 5, preTax: true, when: { option: "retirement", equals: true } },
    { type: "percent", code: "ss", label: "Social Security", base: "gross", rate: 6.2, annualBaseCap: 184_500 },
    { type: "percent", code: "medicare", label: "Medicare", base: "gross", rate: 1.45 },
    {
      type: "income_tax",
      code: "fit",
      label: "Federal income tax",
      standardDeduction: 16_100,
      brackets: [
        { upTo: 12_400, rate: 10 },
        { upTo: 50_400, rate: 12 },
        { upTo: 105_700, rate: 22 },
        { upTo: 201_775, rate: 24 },
        { upTo: 256_225, rate: 32 },
        { upTo: 640_600, rate: 35 },
        { upTo: null, rate: 37 },
      ],
    },
    { type: "percent", code: "sit", label: "State income tax", base: "gross", rate: 4.5, when: { option: "stateTax", equals: true } },
  ],
  options: [
    { key: "retirement", label: "Contributes 5% to 401(k)", type: "boolean", default: false },
    {
      key: "stateTax",
      label: "Withhold state income tax (4.5%)",
      type: "boolean",
      default: true,
      help: "Turn off for states without income tax, such as Texas or Florida.",
    },
  ],
};

const GB: PayrollRules = {
  country: "GB",
  currency: "GBP",
  name: "United Kingdom — PAYE",
  note: "Tax year 2026/27, England, Wales and Northern Ireland bands, tax code 1257L on a cumulative-free (month 1) basis. Employee NI 8% between £12,570 and £50,270, 2% above; employer NI 15% above £5,000. Workplace pension auto-enrolment 5% employee and 3% employer on qualifying earnings. Student loans and Scottish rates are not modelled.",
  decimals: 2,
  payIncludesEmployer: false,
  components: [{ code: "base", label: "Salary", kind: "remainder" }],
  employer: [
    {
      type: "banded",
      code: "er_ni",
      label: "Employer National Insurance",
      base: "gross",
      bands: [
        { from: 0, rate: 0 },
        { from: 416.67, rate: 15 },
      ],
    },
    {
      type: "percent",
      code: "er_pension",
      label: "Employer pension",
      base: "gross",
      rate: 3,
      baseFrom: 520,
      baseCap: 4_189.17,
      when: { option: "pension", equals: true },
    },
  ],
  deductions: [
    {
      type: "percent",
      code: "pension",
      label: "Pension",
      base: "gross",
      rate: 5,
      baseFrom: 520,
      baseCap: 4_189.17,
      preTax: true,
      when: { option: "pension", equals: true },
    },
    {
      type: "banded",
      code: "ni",
      label: "National Insurance",
      base: "gross",
      bands: [
        { from: 0, rate: 0 },
        { from: 1_047.5, rate: 8 },
        { from: 4_189.17, rate: 2 },
      ],
    },
    {
      type: "income_tax",
      code: "paye",
      label: "Income tax (PAYE)",
      allowance: { amount: 12_570, taperFrom: 100_000, taperRate: 0.5 },
      brackets: [
        { upTo: 37_700, rate: 20 },
        { upTo: 125_140, rate: 40 },
        { upTo: null, rate: 45 },
      ],
    },
  ],
  options: [{ key: "pension", label: "Enrolled in the workplace pension", type: "boolean", default: true }],
};

const AE: PayrollRules = {
  country: "AE",
  currency: "AED",
  name: "United Arab Emirates",
  note: "No personal income tax. Pay splits into basic (60%), housing (25%) and transport (10%) allowances. UAE nationals contribute to GPSSA pension (employee 11%, employer 15%, federal scheme). The employer accrues end-of-service gratuity at 21 days of basic pay per year (5.83% of basic) for the first five years.",
  decimals: 2,
  payIncludesEmployer: false,
  components: [
    { code: "basic", label: "Basic salary", kind: "percent_of_pay", rate: 60 },
    { code: "housing", label: "Housing allowance", kind: "percent_of_pay", rate: 25 },
    { code: "transport", label: "Transport allowance", kind: "percent_of_pay", rate: 10 },
    { code: "other", label: "Other allowance", kind: "remainder" },
  ],
  employer: [
    { type: "percent", code: "gratuity", label: "Gratuity accrual", base: "basic", rate: 5.83 },
    { type: "percent", code: "er_gpssa", label: "GPSSA pension (employer)", base: "gross", rate: 15, when: { option: "national", equals: true } },
  ],
  deductions: [{ type: "percent", code: "gpssa", label: "GPSSA pension", base: "gross", rate: 11, when: { option: "national", equals: true } }],
  options: [{ key: "national", label: "UAE national (GPSSA pension)", type: "boolean", default: false }],
};

const SG: PayrollRules = {
  country: "SG",
  currency: "SGD",
  name: "Singapore",
  note: "2026 CPF rates for citizens and permanent residents aged 55 and under: employee 20%, employer 17%, on ordinary wages up to S$8,000 a month. Skills Development Levy 0.25% (min S$2, max S$11.25). Income tax is assessed yearly by IRAS, so nothing is withheld from pay. Additional wages and older-age CPF rates are not modelled.",
  decimals: 2,
  payIncludesEmployer: false,
  components: [{ code: "base", label: "Basic salary", kind: "remainder" }],
  employer: [
    { type: "percent", code: "er_cpf", label: "CPF (employer)", base: "gross", rate: 17, baseCap: 8_000, when: { option: "cpf", equals: true } },
    { type: "percent", code: "sdl", label: "Skills Development Levy", base: "gross", rate: 0.25, minAmount: 2, maxAmount: 11.25 },
  ],
  deductions: [{ type: "percent", code: "cpf", label: "CPF", base: "gross", rate: 20, baseCap: 8_000, when: { option: "cpf", equals: true } }],
  options: [{ key: "cpf", label: "Citizen or PR (pays CPF)", type: "boolean", default: true }],
};

export const PAYROLL_PRESETS: Record<string, PayrollRules> = { IN, US, GB, AE, SG };

/** A plain rule set for countries without a preset: one salary line, nothing withheld. Admins add rules. */
export function genericRules(country: string, currency: string): PayrollRules {
  return {
    country,
    currency,
    name: `${country} — custom`,
    note: "No built-in rules for this country yet. Add employer contributions, deductions and income tax brackets to match local law.",
    decimals: ["JPY", "KRW", "VND", "IDR", "CLP"].includes(currency) ? 0 : 2,
    payIncludesEmployer: false,
    components: [{ code: "base", label: "Salary", kind: "remainder" }],
    employer: [],
    deductions: [],
    options: [],
  };
}

export function presetFor(country: string, currency: string): PayrollRules {
  const p = PAYROLL_PRESETS[country];
  return p ? structuredClone(p) : genericRules(country, currency);
}
