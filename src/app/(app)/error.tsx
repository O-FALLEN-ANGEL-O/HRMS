"use client";

import Link from "next/link";
import { useEffect } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui-base";
import { useT } from "@/lib/i18n/client";

/** When a page fails: say what happened in plain words, offer a retry and a way out. No stack traces. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useT();
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="text-2xl">{t("This page didn't load")}</h1>
      <p className="text-ink-2 mt-2">{t("Your data is safe. It's usually a brief connection problem; try again, or go back home.")}</p>
      {error.digest ? (
        <p className="text-ink-3 mt-3 font-mono text-xs">
          {t("Reference")}: {error.digest}
        </p>
      ) : null}
      <div className="mt-6 flex justify-center gap-2">
        <Button onClick={reset}>
          <RotateCcw aria-hidden /> {t("Try again")}
        </Button>
        <Button asChild variant="outline">
          <Link href="/home">{t("Go home")}</Link>
        </Button>
      </div>
    </div>
  );
}
