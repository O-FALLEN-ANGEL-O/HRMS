"use client";

import { useEffect } from "react";
import { ErrorWorld } from "@/components/error-world";
import { useT } from "@/lib/i18n/client";

/** When a page fails: a 3D storm of paperwork. "Try again" gathers it up and reloads. No stack traces. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useT();
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <ErrorWorld
      code="500"
      words={{
        place: t("Paper storm"),
        title: t("A gust scattered this page."),
        body: t("Your data is safe. Something broke on our side; tidy up and try again."),
        retry: t("Try again"),
        home: t("Back to HR+"),
      }}
      reference={error.digest ? `${t("Reference")}: ${error.digest}` : undefined}
      onRetry={reset}
    />
  );
}
