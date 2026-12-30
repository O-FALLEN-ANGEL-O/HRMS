import type { Metadata } from "next";
import { PublicShell } from "@/components/public-shell";
import { CHANGELOG } from "@/lib/changelog";
import { getT } from "@/lib/i18n/server";

export const metadata: Metadata = { title: "What's new", description: "Recent changes to HR+.", alternates: { canonical: "/changelog" } };

export default async function ChangelogPage() {
  const t = await getT();
  const date = (d: string) =>
    new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
  return (
    <PublicShell>
      <section className="mx-auto max-w-2xl pt-8">
        <h1 className="text-4xl">{t("What's new")}</h1>
        <ol className="border-line mt-10 space-y-10 border-s ps-6">
          {CHANGELOG.map((c, i) => (
            <li key={c.date} className={i > 1 ? "cv-auto relative" : "relative"} style={i > 1 ? ({ "--cv-h": "220px" } as React.CSSProperties) : undefined}>
              <span className="bg-ink absolute -start-[1.85rem] top-2 size-2.5 rounded-full" aria-hidden />
              <time dateTime={c.date} className="text-ink-3 text-sm">
                {date(c.date)}
              </time>
              <h2 className="mt-1 text-xl">{t(c.title)}</h2>
              <ul className="text-ink-2 mt-3 list-disc space-y-1.5 ps-5">
                {c.items.map((i) => (
                  <li key={i}>{t(i)}</li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </section>
    </PublicShell>
  );
}
