import Link from "@/components/link";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { SiteFooter } from "@/components/site-footer";
import { getT } from "@/lib/i18n/server";

/** Header and footer for public pages other than the landing page (pricing, help, status, features...). */
export async function PublicShell({ children, current }: { children: React.ReactNode; current?: string }) {
  const t = await getT();
  const links = [
    { href: "/features", label: t("Features") },
    { href: "/pricing", label: t("Pricing") },
    { href: "/help", label: t("Help") },
  ];
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-5 py-5 sm:px-8">
        <Logo href="/" />
        <nav className="flex items-center gap-1 sm:gap-2" aria-label={t("Main")}>
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={current === l.href ? "page" : undefined}
              className="text-ink-2 hover:text-ink aria-[current=page]:text-ink hidden px-2 text-sm font-medium aria-[current=page]:font-semibold sm:inline"
            >
              {l.label}
            </Link>
          ))}
          <Link href="/login" className="text-ink-2 hover:text-ink px-2 text-sm font-medium">
            {t("Sign in")}
          </Link>
          <ThemeToggle />
        </nav>
      </header>
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-5 pb-20 sm:px-8">
        {children}
      </main>
      <SiteFooter t={t} />
    </div>
  );
}
