import Link from "next/link";
import type { Metadata } from "next";
import { Logo } from "@/components/logo";
import { ErrorScene } from "@/components/error-scene";
import { ErrorCopy, Rise } from "@/components/error-copy";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

/** 404 for every route: Pip searching, and the two places people usually meant to go. */
export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col overflow-x-hidden">
      <header className="mx-auto w-full max-w-6xl px-5 py-5 sm:px-8">
        <Logo href="/" />
      </header>
      <main id="main" className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-5 pb-20">
        <ErrorScene kind="404" />
        <ErrorCopy>
          <Rise>
            <h1 className="mt-4 text-2xl sm:text-3xl">This page doesn&apos;t exist</h1>
          </Rise>
          <Rise>
            <p className="text-ink-2 mt-2">Pip looked everywhere. The link may be old or mistyped; if someone sent it to you, ask them for a new one.</p>
          </Rise>
          <Rise className="mt-6 flex flex-wrap justify-center gap-2">
            <Link href="/home" className="bg-ink text-paper inline-flex h-10 items-center rounded-[var(--radius-control)] px-4 text-sm font-medium">
              Go to HR+
            </Link>
            <Link
              href="/"
              className="border-line-strong bg-surface inline-flex h-10 items-center rounded-[var(--radius-control)] border px-4 text-sm font-medium"
            >
              Home page
            </Link>
          </Rise>
          <Rise>
            <p className="text-ink-3 mt-6 text-xs">Error 404</p>
          </Rise>
        </ErrorCopy>
      </main>
    </div>
  );
}
