"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import * as Popover from "@radix-ui/react-popover";
import { Check, Languages } from "lucide-react";
import { Button } from "./ui-base";
import { LANGUAGES, type Lang } from "@/lib/i18n/core";
import { useLang, useT } from "@/lib/i18n/client";
import { setLanguage } from "@/app/actions/language";
import { cn } from "@/lib/utils";

export function LanguageMenu({ className }: { className?: string }) {
  const lang = useLang();
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const choose = (code: Lang) =>
    start(async () => {
      await setLanguage(code);
      router.refresh();
    });
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button variant="ghost" size="icon" aria-label={t("Language")} className={cn(pending && "opacity-60", className)}>
          <Languages />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          className="border-line bg-surface data-[state=open]:animate-in data-[state=open]:fade-in-0 z-50 w-48 rounded-[12px] border p-1.5 shadow-[var(--shadow)]"
        >
          <p className="text-ink-3 px-2.5 pt-1 pb-1.5 text-xs">{t("Language")}</p>
          {LANGUAGES.map((l) => (
            <Popover.Close asChild key={l.code}>
              <button
                lang={l.code}
                onClick={() => choose(l.code)}
                className="hover:bg-surface-2 flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-start text-sm"
                aria-current={l.code === lang ? "true" : undefined}
              >
                <span className="flex-1">{l.native}</span>
                {l.code === lang ? <Check className="text-teal size-4" aria-hidden /> : null}
              </button>
            </Popover.Close>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
