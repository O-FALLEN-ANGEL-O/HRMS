import { getDict, getLang } from "@/lib/i18n/server";
import { LocaleProvider } from "@/lib/i18n/client";
import { DEFAULT_FMT } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const [lang, dict] = await Promise.all([getLang(), getDict()]);
  return (
    <LocaleProvider lang={lang} dict={dict} fmt={{ ...DEFAULT_FMT, locale: lang === "en" ? "en-GB" : lang, timeZone: "UTC" }}>
      {children}
    </LocaleProvider>
  );
}
