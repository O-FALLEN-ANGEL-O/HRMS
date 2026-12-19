"use client";

import Link from "@/components/link";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { LanguageMenu } from "@/components/language-menu";

/** Shared frame for sign-in, sign-up and invite pages. */
export function AuthFrame({ title, intro, children, footer }: { title: string; intro?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Logo href="/" />
        <div className="flex items-center gap-1">
          <LanguageMenu />
          <ThemeToggle />
        </div>
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pt-6 pb-16 sm:pt-12">
        <div className="rise-in w-full max-w-md">
          <h1 className="text-3xl">{title}</h1>
          {intro ? <div className="text-ink-2 mt-2">{intro}</div> : null}
          <div className="panel mt-6 p-6">{children}</div>
          {footer ? <div className="text-ink-2 mt-5 text-center text-sm">{footer}</div> : null}
        </div>
      </main>
      <footer className="text-ink-3 px-5 pb-6 text-center text-xs">
        <Link href="/" className="hover:text-ink">
          HR+
        </Link>
        {" · "}
        <a href="mailto:contact@praxel.space" className="hover:text-ink">
          contact@praxel.space
        </a>
      </footer>
    </div>
  );
}
