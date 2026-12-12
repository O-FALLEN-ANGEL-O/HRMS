"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Logo } from "@/components/logo";
import { ErrorScene } from "@/components/error-scene";
import { ErrorCopy, Rise } from "@/components/error-copy";

/** Errors on public pages (sign-in, sign-up, legal). The signed-in app has its own. */
export default function PublicError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="flex min-h-dvh flex-col overflow-x-hidden">
      <header className="mx-auto w-full max-w-6xl px-5 py-5 sm:px-8">
        <Logo href="/" />
      </header>
      <main id="main" className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-5 pb-20">
        <ErrorScene kind="error" />
        <ErrorCopy>
          <Rise>
            <h1 className="mt-4 text-2xl">Something tore on our side</h1>
          </Rise>
          <Rise>
            <p className="text-ink-2 mt-2">Nothing you saved is lost. Try again in a moment.</p>
          </Rise>
          {error.digest ? (
            <Rise>
              <p className="text-ink-3 mt-3 font-mono text-xs">Reference: {error.digest}</p>
            </Rise>
          ) : null}
          <Rise className="mt-6 flex flex-wrap justify-center gap-2">
            <button onClick={reset} className="bg-ink text-paper inline-flex h-10 items-center rounded-[var(--radius-control)] px-4 text-sm font-medium">
              Try again
            </button>
            <Link
              href="/"
              className="border-line-strong bg-surface inline-flex h-10 items-center rounded-[var(--radius-control)] border px-4 text-sm font-medium"
            >
              Home page
            </Link>
          </Rise>
        </ErrorCopy>
      </main>
    </div>
  );
}
