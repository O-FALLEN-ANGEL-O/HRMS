/**
 * Country facts used to set up offices: currency, a default time zone, the
 * locale used to format numbers and dates, and the usual weekend.
 * Weekend days use JavaScript numbering: 0 = Sunday … 6 = Saturday.
 */

export type Country = {
  code: string;
  name: string;
  currency: string;
  timezone: string;
  locale: string;
  weekend: number[];
  flag: string;
};

const c = (code: string, name: string, currency: string, timezone: string, locale: string, weekend: number[] = [0, 6]): Country => ({
  code,
  name,
  currency,
  timezone,
  locale,
  weekend,
  flag: String.fromCodePoint(...[...code].map((ch) => 0x1f1a5 + ch.charCodeAt(0))),
});

export const COUNTRIES: Country[] = [
  c("AE", "United Arab Emirates", "AED", "Asia/Dubai", "en-AE"),
  c("AR", "Argentina", "ARS", "America/Argentina/Buenos_Aires", "es-AR"),
  c("AU", "Australia", "AUD", "Australia/Sydney", "en-AU"),
  c("BD", "Bangladesh", "BDT", "Asia/Dhaka", "en-BD", [5, 6]),
  c("BH", "Bahrain", "BHD", "Asia/Bahrain", "en-BH", [5, 6]),
  c("BR", "Brazil", "BRL", "America/Sao_Paulo", "pt-BR"),
  c("CA", "Canada", "CAD", "America/Toronto", "en-CA"),
  c("CH", "Switzerland", "CHF", "Europe/Zurich", "de-CH"),
  c("CN", "China", "CNY", "Asia/Shanghai", "zh-CN"),
  c("DE", "Germany", "EUR", "Europe/Berlin", "de-DE"),
  c("EG", "Egypt", "EGP", "Africa/Cairo", "en-EG", [5, 6]),
  c("ES", "Spain", "EUR", "Europe/Madrid", "es-ES"),
  c("FR", "France", "EUR", "Europe/Paris", "fr-FR"),
  c("GB", "United Kingdom", "GBP", "Europe/London", "en-GB"),
  c("GH", "Ghana", "GHS", "Africa/Accra", "en-GH"),
  c("HK", "Hong Kong", "HKD", "Asia/Hong_Kong", "en-HK"),
  c("ID", "Indonesia", "IDR", "Asia/Jakarta", "id-ID"),
  c("IE", "Ireland", "EUR", "Europe/Dublin", "en-IE"),
  c("IL", "Israel", "ILS", "Asia/Jerusalem", "en-IL", [5, 6]),
  c("IN", "India", "INR", "Asia/Kolkata", "en-IN"),
  c("IT", "Italy", "EUR", "Europe/Rome", "it-IT"),
  c("JP", "Japan", "JPY", "Asia/Tokyo", "ja-JP"),
  c("KE", "Kenya", "KES", "Africa/Nairobi", "en-KE"),
  c("KR", "South Korea", "KRW", "Asia/Seoul", "ko-KR"),
  c("KW", "Kuwait", "KWD", "Asia/Kuwait", "en-KW", [5, 6]),
  c("LK", "Sri Lanka", "LKR", "Asia/Colombo", "en-LK"),
  c("MX", "Mexico", "MXN", "America/Mexico_City", "es-MX"),
  c("MY", "Malaysia", "MYR", "Asia/Kuala_Lumpur", "en-MY"),
  c("NG", "Nigeria", "NGN", "Africa/Lagos", "en-NG"),
  c("NL", "Netherlands", "EUR", "Europe/Amsterdam", "nl-NL"),
  c("NP", "Nepal", "NPR", "Asia/Kathmandu", "en-NP", [6]),
  c("NZ", "New Zealand", "NZD", "Pacific/Auckland", "en-NZ"),
  c("OM", "Oman", "OMR", "Asia/Muscat", "en-OM", [5, 6]),
  c("PH", "Philippines", "PHP", "Asia/Manila", "en-PH"),
  c("PK", "Pakistan", "PKR", "Asia/Karachi", "en-PK"),
  c("PL", "Poland", "PLN", "Europe/Warsaw", "pl-PL"),
  c("PT", "Portugal", "EUR", "Europe/Lisbon", "pt-PT"),
  c("QA", "Qatar", "QAR", "Asia/Qatar", "en-QA", [5, 6]),
  c("SA", "Saudi Arabia", "SAR", "Asia/Riyadh", "en-SA", [5, 6]),
  c("SE", "Sweden", "SEK", "Europe/Stockholm", "sv-SE"),
  c("SG", "Singapore", "SGD", "Asia/Singapore", "en-SG"),
  c("TH", "Thailand", "THB", "Asia/Bangkok", "th-TH"),
  c("TR", "Türkiye", "TRY", "Europe/Istanbul", "tr-TR"),
  c("US", "United States", "USD", "America/New_York", "en-US"),
  c("VN", "Vietnam", "VND", "Asia/Ho_Chi_Minh", "vi-VN"),
  c("ZA", "South Africa", "ZAR", "Africa/Johannesburg", "en-ZA"),
];

const byCode = new Map(COUNTRIES.map((x) => [x.code, x]));

export function country(code: string): Country {
  return byCode.get(code) ?? c(code, code, "USD", "UTC", "en-US");
}

/** Time zones offered in pickers: each country's default plus common extras. */
export const EXTRA_TIMEZONES = [
  "UTC",
  "America/Los_Angeles",
  "America/Chicago",
  "America/Denver",
  "America/Vancouver",
  "Australia/Melbourne",
  "Australia/Perth",
  "Europe/Manchester",
  "Asia/Kolkata",
];

export function timezoneOptions(): string[] {
  return [...new Set([...COUNTRIES.map((x) => x.timezone), ...EXTRA_TIMEZONES])].sort();
}

export const weekendLabel = (days: number[], locale = "en") => {
  const fmt = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  // 2023-01-01 was a Sunday.
  return days.map((d) => fmt.format(new Date(Date.UTC(2023, 0, 1 + d)))).join(" + ") || "None";
};

export const parseWeekend = (s: string): number[] =>
  s
    .split(",")
    .map((x) => Number(x.trim()))
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
