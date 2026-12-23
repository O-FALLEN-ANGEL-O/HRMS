import { rustQuote } from "./core-wasm";

/**
 * HR+ plans. Safe to import in the browser (pricing page, settings) and on the server.
 * Prices are per active employee per month, before tax. India pays in rupees with 18% GST;
 * everyone else in US dollars.
 */
export const FREE_LIMIT = 10;
export const TRIAL_DAYS = 30;
/** Companies that existed before paid plans keep Growth free until this day. */
export const LAUNCH_GRACE_UNTIL = "2027-02-28";
export const PRICE = { INR: 99, USD: 2 } as const;
export const GST_PCT = 18;
export type BillingCurrency = keyof typeof PRICE;

export const billingCurrency = (country: string): BillingCurrency => (country === "IN" ? "INR" : "USD");
export const taxPct = (c: BillingCurrency) => (c === "INR" ? GST_PCT : 0);

export type Quote = { list: number; discount: number; tax: number; total: number; perMonth: number };

/** What a company pays, from the Rust core (TypeScript fallback while it loads in the browser). */
export function quote(employees: number, currency: BillingCurrency, yearly: boolean): Quote {
  const unit = PRICE[currency];
  const tax = taxPct(currency);
  const [list, discount, taxAmt, total] = rustQuote(employees, unit, yearly, tax) ?? quoteTs(employees, unit, yearly, tax);
  return { list, discount, tax: taxAmt, total, perMonth: Math.round((total / (yearly ? 12 : 1)) * 100) / 100 };
}

const round2 = (x: number) => Math.floor((x + Number.EPSILON) * 100 + 0.5) / 100;
export function quoteTs(employees: number, unit: number, yearly: boolean, taxPct: number): [number, number, number, number] {
  const n = Math.floor(Math.max(0, employees));
  const list = round2(n * unit * (yearly ? 12 : 1));
  const discount = yearly ? round2(n * unit * 2) : 0;
  const tax = round2(((list - discount) * Math.max(0, taxPct)) / 100);
  return [list, discount, tax, round2(list - discount + tax)];
}

export type PlanId = "free" | "trial" | "growth" | "enterprise";
