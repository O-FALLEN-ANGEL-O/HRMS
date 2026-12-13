"use client";

import { useEffect, useRef } from "react";

import Link from "@/components/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function SettingsTabs({ tabs }: { tabs: { href: string; label: string }[] }) {
  const path = usePathname();
  const ref = useRef<HTMLElement>(null);
  // On phones the tab row scrolls; keep the current tab in view.
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("[aria-current=page]")?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [path]);
  return (
    <nav
      ref={ref}
      aria-label="Settings"
      className="border-line -mx-4 flex [scrollbar-width:none] gap-1 overflow-x-auto border-b px-3 sm:-mx-1 sm:px-1 [&::-webkit-scrollbar]:hidden"
    >
      {tabs.map((t) => {
        const active = t.href === "/settings" ? path === "/settings" : path.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-3 py-2.5 text-sm whitespace-nowrap transition-colors",
              active ? "border-marigold text-ink font-medium" : "text-ink-2 hover:text-ink border-transparent",
            )}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
