import Link from "@/components/link";
import { OPERATOR } from "@/lib/legal";

/** Footer for public pages: legal links, who runs HR+, and the current year. */
export function SiteFooter({ t }: { t: (s: string, v?: Record<string, string | number>) => string }) {
  const year = new Date().getFullYear();
  return (
    <footer className="border-line border-t">
      <div className="text-ink-3 mx-auto flex max-w-6xl flex-col gap-3 px-5 py-6 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <p>
          © {year} HR+ · {t("Built by")}{" "}
          <a className="link" href="https://praxel.space/" rel="noopener">
            Prajwal DL
          </a>
        </p>
        <nav aria-label={t("Legal")} className="flex flex-wrap gap-x-4 gap-y-1">
          <Link className="hover:text-ink" href="/features">
            {t("Features")}
          </Link>
          <Link className="hover:text-ink" href="/pricing">
            {t("Pricing")}
          </Link>
          <Link className="hover:text-ink" href="/help">
            {t("Help")}
          </Link>
          <Link className="hover:text-ink" href="/changelog">
            {t("What's new")}
          </Link>
          <Link className="hover:text-ink" href="/support">
            {t("Contact")}
          </Link>
          <Link className="hover:text-ink" href="/status">
            {t("Status")}
          </Link>
          <Link className="hover:text-ink" href="/terms">
            {t("Terms")}
          </Link>
          <Link className="hover:text-ink" href="/privacy">
            {t("Privacy")}
          </Link>
          <Link className="hover:text-ink" href="/cookies">
            {t("Cookies")}
          </Link>
          <Link className="hover:text-ink" href="/refunds">
            {t("Refunds")}
          </Link>
          <Link className="hover:text-ink" href="/accessibility">
            {t("Accessibility")}
          </Link>
          <Link className="hover:text-ink" href="/security">
            {t("Security")}
          </Link>
          <a className="hover:text-ink" href={`mailto:${OPERATOR.email}`}>
            {OPERATOR.email}
          </a>
        </nav>
      </div>
    </footer>
  );
}
