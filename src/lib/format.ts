/**
 * Locale-aware formatting for one viewer: their company's locale, and their
 * office's currency and time zone. Built on the server with getFmt() and in
 * client components with useFmt(); both take the same plain config so the
 * output matches during hydration.
 */
import { todayIn } from "./utils";

export type FmtConfig = {
  locale: string; // number/date formatting, e.g. "en-IN"
  currency: string; // default currency for this viewer
  timeZone: string; // this viewer's time zone
  baseCurrency: string; // company reporting currency
  weekend: number[];
  weekStart: number;
};

export const DEFAULT_FMT: FmtConfig = { locale: "en-IN", currency: "INR", timeZone: "Asia/Kolkata", baseCurrency: "INR", weekend: [0, 6], weekStart: 1 };

const cache = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat>();
function nf(locale: string, opts: Intl.NumberFormatOptions) {
  const key = `n|${locale}|${JSON.stringify(opts)}`;
  let f = cache.get(key) as Intl.NumberFormat | undefined;
  if (!f) {
    try {
      f = new Intl.NumberFormat(locale, opts);
    } catch {
      f = new Intl.NumberFormat("en", opts);
    }
    cache.set(key, f);
  }
  return f;
}
function df(locale: string, opts: Intl.DateTimeFormatOptions) {
  const key = `d|${locale}|${JSON.stringify(opts)}`;
  let f = cache.get(key) as Intl.DateTimeFormat | undefined;
  if (!f) {
    try {
      f = new Intl.DateTimeFormat(locale, opts);
    } catch {
      f = new Intl.DateTimeFormat("en", opts);
    }
    cache.set(key, f);
  }
  return f;
}

/** Currencies whose payroll is kept in whole units (matching the payroll presets). */
const WHOLE_UNITS = new Set(["INR", "JPY", "KRW", "VND", "IDR", "CLP", "HUF"]);

export function makeFmt(cfg: FmtConfig) {
  const { locale, timeZone } = cfg;
  const money = (n: number, currency = cfg.currency, opts: { exact?: boolean } = {}) =>
    !Number.isFinite(n)
      ? "—"
      : nf(locale, {
          style: "currency",
          currency,
          maximumFractionDigits: opts.exact ? undefined : 0,
          minimumFractionDigits: opts.exact ? undefined : 0,
        }).format(opts.exact ? n : Math.round(n));
  const date = (d: string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) => {
    if (!d) return "—";
    const isDay = d.length === 10;
    return df(locale, { timeZone: isDay ? "UTC" : timeZone, ...opts }).format(new Date(isDay ? `${d}T00:00:00Z` : d));
  };
  return {
    cfg,
    /** Whole units, e.g. ₹12,000 or $1,250. */
    money,
    /** With minor units, e.g. $1,250.40. */
    moneyExact: (n: number, currency = cfg.currency) => money(n, currency, { exact: !WHOLE_UNITS.has(currency) }),
    moneyCompact: (n: number, currency = cfg.currency) =>
      !Number.isFinite(n) ? "—" : nf(locale, { style: "currency", currency, notation: "compact", maximumFractionDigits: 1 }).format(n),
    currencySymbol: (currency = cfg.currency) =>
      nf(locale, { style: "currency", currency, currencyDisplay: "narrowSymbol" })
        .formatToParts(0)
        .find((p) => p.type === "currency")?.value ?? currency,
    number: (n: number, digits = 0) => nf(locale, { maximumFractionDigits: digits }).format(n),
    compact: (n: number) => nf(locale, { notation: "compact", maximumFractionDigits: 1 }).format(n),
    percent: (n: number, digits = 0) => nf(locale, { style: "percent", maximumFractionDigits: digits }).format(n),
    date,
    longDate: (d: string | null | undefined) => date(d, { day: "numeric", month: "long", year: "numeric" }),
    weekday: (d: string) => date(d, { weekday: "short" }),
    time: (iso: string | null | undefined, tz = timeZone) =>
      iso ? df(locale, { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date(iso)) : "—",
    dateTime: (iso: string | null | undefined) =>
      iso ? df(locale, { timeZone, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso)) : "—",
    month: (month: string) => date(`${month}-01`, { month: "long", year: "numeric" }),
    timeAgo: (iso: string) => {
      const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
      const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto", style: "short" });
      if (s < 60) return rtf.format(0, "second");
      if (s < 3600) return rtf.format(-Math.floor(s / 60), "minute");
      if (s < 86400) return rtf.format(-Math.floor(s / 3600), "hour");
      if (s < 86400 * 7) return rtf.format(-Math.floor(s / 86400), "day");
      return date(iso);
    },
    today: () => todayIn(timeZone),
    /** Short zone name like "IST" or "GMT+4". */
    zoneName: (tz = timeZone) =>
      df(locale, { timeZone: tz, timeZoneName: "short" })
        .formatToParts(new Date())
        .find((p) => p.type === "timeZoneName")?.value ?? tz,
  };
}

export type Fmt = ReturnType<typeof makeFmt>;

/** Converts an amount into the company's reporting currency. NaN when no exchange rate is set, which formats as "—". */
export function toBase(amount: number, currency: string, base: string, rates: Record<string, number>) {
  if (currency === base) return amount;
  const r = rates[currency];
  return r ? amount * r : NaN;
}
