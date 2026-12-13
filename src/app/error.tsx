"use client";

import { useEffect } from "react";
import { ErrorWorld } from "@/components/error-world";

/** Errors on public pages (sign-in, sign-up, legal). The signed-in app has its own. */
export default function PublicError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <ErrorWorld
      kind="error"
      place="Paper storm"
      code="Error 500"
      title="A gust scattered this page."
      body="Nothing you saved is lost. Tidy up and try again in a moment."
      reference={error.digest ? `Reference: ${error.digest}` : undefined}
      retry={{ label: "Try again", onRetry: reset }}
      primary={{ label: "Home page", href: "/" }}
      backLabel="Go back"
    />
  );
}
