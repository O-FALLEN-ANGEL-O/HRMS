"use client";

import { useEffect } from "react";
import { ErrorWorld } from "@/components/error-world";

/** Errors on public pages (sign-in, sign-up, legal). The signed-in app has its own. */
export default function PublicError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return <ErrorWorld code="500" homeHref="/" onRetry={reset} reference={error.digest ? `Reference: ${error.digest}` : undefined} />;
}
