"use client";

import { useEffect } from "react";
import { ErrorWorld } from "@/components/error-world";
import { useT } from "@/lib/i18n/client";

/** When a page fails: a gust of paperwork. "Try again" gathers it up and reloads. No stack traces. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useT();
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <ErrorWorld
      kind="error"
      place={t("Paper storm")}
      code={t("Error 500")}
      title={t("A gust scattered this page.")}
      body={t("Your data is safe. It's usually a brief connection problem; tidy up and try again.")}
      reference={error.digest ? `${t("Reference")}: ${error.digest}` : undefined}
      retry={{ label: t("Try again"), onRetry: reset }}
      primary={{ label: t("Go home"), href: "/home" }}
      backLabel={t("Go back")}
    />
  );
}
