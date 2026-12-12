"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "./ui-base";
import { useT } from "@/lib/i18n/client";

/** A read-only link with a copy button, for invite and access links. */
export function CopyLink({ url, note }: { url: string; note?: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input readOnly value={url} className="field tabular min-w-0 flex-1 text-xs" onFocus={(e) => e.currentTarget.select()} aria-label={t("Access link")} />
        <Button
          type="button"
          variant="outline"
          onClick={async () => {
            await navigator.clipboard.writeText(url).catch(() => undefined);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          {copied ? t("Copied") : t("Copy")}
        </Button>
      </div>
      <p className="text-ink-3 text-xs">{note ?? t("Send this link to them by email or chat. It works once and expires in 14 days.")}</p>
    </div>
  );
}
