import Link from "next/link";
import type { Metadata } from "next";
import { Logo } from "@/components/logo";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

/** 404 for every route. Plain, with the two places people usually meant to go. */
export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto w-full max-w-6xl px-5 py-5 sm:px-8">
        <Logo href="/" />
      </header>
      <main id="main" className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-5 pb-24 text-center">
        <p className="font-display text-marigold-ink text-6xl font-bold">404</p>
        <h1 className="mt-3 text-2xl">This page doesn&apos;t exist</h1>
        <p className="text-ink-2 mt-2">The link may be old or mistyped. If someone sent it to you, ask them for a new one.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link href="/home" className="bg-ink text-paper inline-flex h-9 items-center rounded-[var(--radius-control)] px-4 text-sm font-medium">
            Go to HR+
          </Link>
          <Link href="/" className="border-line-strong bg-surface inline-flex h-9 items-center rounded-[var(--radius-control)] border px-4 text-sm font-medium">
            Home page
          </Link>
        </div>
      </main>
    </div>
  );
}
