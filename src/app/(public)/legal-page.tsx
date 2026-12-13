import Link from "@/components/link";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { SiteFooter } from "@/components/site-footer";
import { getT } from "@/lib/i18n/server";
import { EFFECTIVE, LEGAL_DOCS, type LegalDoc } from "@/lib/legal";

export async function LegalPage({ doc }: { doc: LegalDoc }) {
  const t = await getT();
  const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${EFFECTIVE}T00:00:00Z`));
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Logo href="/" />
        <ThemeToggle />
      </header>
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-5 pb-16 sm:px-8">
        <div className="grid gap-10 lg:grid-cols-[200px_minmax(0,1fr)]">
          <nav aria-label="Legal" className="text-sm lg:sticky lg:top-8 lg:self-start">
            <ul className="flex flex-wrap gap-2 lg:flex-col lg:gap-1">
              {LEGAL_DOCS.map((d) => (
                <li key={d.slug}>
                  <Link
                    href={`/${d.slug}`}
                    aria-current={d.slug === doc.slug ? "page" : undefined}
                    className="text-ink-2 hover:text-ink aria-[current=page]:bg-surface-2 aria-[current=page]:text-ink block rounded-md px-2.5 py-1.5 aria-[current=page]:font-medium"
                  >
                    {d.title}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <article className="max-w-[68ch]">
            <h1 className="text-4xl">{doc.title}</h1>
            <p className="text-ink-3 mt-2 text-sm">
              {t("Effective")} {date}
            </p>
            <p className="text-ink-2 mt-5 text-lg">{doc.summary}</p>
            {doc.sections.map((s) => (
              <section key={s.heading} className="mt-9">
                <h2 className="text-xl">{s.heading}</h2>
                {s.body.map((p, i) => (
                  <p key={i} className="text-ink-2 mt-3 leading-relaxed">
                    {p}
                  </p>
                ))}
              </section>
            ))}
          </article>
        </div>
      </main>
      <SiteFooter t={t} />
    </div>
  );
}
