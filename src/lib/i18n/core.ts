/**
 * Translations. English text is the key: `t("Apply for time off")`. Each other
 * language has a dictionary from English to that language; anything missing
 * falls back to English, so untranslated text never breaks a page.
 * Placeholders use braces: t("{n} people", { n: 3 }).
 */

export const LANGUAGES = [
  { code: "en", name: "English", native: "English", dir: "ltr" },
  { code: "hi", name: "Hindi", native: "हिन्दी", dir: "ltr" },
  { code: "ar", name: "Arabic", native: "العربية", dir: "rtl" },
  { code: "es", name: "Spanish", native: "Español", dir: "ltr" },
  { code: "fr", name: "French", native: "Français", dir: "ltr" },
] as const;

export type Lang = (typeof LANGUAGES)[number]["code"];
export type Dict = Record<string, string>;
export type Vars = Record<string, string | number>;

export const LANG_COOKIE = "hrp_lang";

export const isLang = (x: unknown): x is Lang => LANGUAGES.some((l) => l.code === x);
export const dirOf = (lang: Lang) => LANGUAGES.find((l) => l.code === lang)?.dir ?? "ltr";

export function interpolate(s: string, vars?: Vars) {
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

export function makeT(dict: Dict) {
  const t = (key: string, vars?: Vars) => interpolate(dict[key] ?? key, vars);
  /** Picks "one" or "other" by count; both are keys. */
  t.plural = (n: number, one: string, other: string, vars?: Vars) => t(n === 1 ? one : other, { n, ...vars });
  return t;
}

export type T = ReturnType<typeof makeT>;

/** Intl locale for a UI language in a company: English keeps the company's regional format. */
export function intlLocale(lang: Lang, companyLocale: string, country: string) {
  if (lang === "en") return companyLocale;
  return `${lang}-${country}`;
}

export async function loadDict(lang: Lang): Promise<Dict> {
  switch (lang) {
    case "hi":
      return (await import("./dict/hi")).default;
    case "ar":
      return (await import("./dict/ar")).default;
    case "es":
      return (await import("./dict/es")).default;
    case "fr":
      return (await import("./dict/fr")).default;
    default:
      return {};
  }
}
