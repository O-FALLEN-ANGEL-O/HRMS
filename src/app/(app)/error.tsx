"use client";

import { useEffect } from "react";
import { ErrorWorld } from "@/components/error-world";
import { useT } from "@/lib/i18n/client";
import { isNetworkError } from "@/lib/net-error";

/** When a page fails: a 3D storm of paperwork. "Try again" gathers it up and reloads. No stack traces. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useT();
  useEffect(() => {
    console.error(error);
  }, [error]);
  if (isNetworkError(error))
    return (
      <ErrorWorld
        code="503"
        words={{
          place: t("Out of signal"),
          title: t("Couldn't reach HR+."),
          body: t("Your connection dropped or this network is blocking HR+. Nothing was lost; when you're back online, try again."),
          retry: t("Try again"),
          home: t("Back to HR+"),
        }}
        onRetry={reset}
      />
    );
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
