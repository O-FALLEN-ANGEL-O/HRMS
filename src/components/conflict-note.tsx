"use client";

import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n/client";

export type Conflict = { version: number; theirs: Record<string, string> };

/**
 * Shown when someone else saved the same record first. Lists only the fields
 * where their saved value differs from what this person typed, and carries the
 * new version, so pressing Save again keeps this person's version on purpose.
 */
export function ConflictNote({ conflict, sent, form }: { conflict: Conflict; sent: FormData | null; form: React.RefObject<HTMLFormElement | null> }) {
  const t = useT();
  const [rows, setRows] = useState<{ name: string; label: string; theirs: string }[]>([]);
  useEffect(() => {
    const el = form.current;
    if (!el) return;
    const out: { name: string; label: string; theirs: string }[] = [];
    for (const [name, theirs] of Object.entries(conflict.theirs)) {
      const input = el.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null;
      if (!input || !("labels" in input)) continue;
      const mine = sent ? String(sent.get(name) ?? "") : "";
      if (mine.trim() === theirs.trim()) continue;
      let shown = theirs;
      if (input instanceof HTMLSelectElement) shown = Array.from(input.options).find((o) => o.value === theirs)?.text ?? theirs;
      else if (input instanceof HTMLInputElement && input.type === "checkbox") shown = theirs ? t("On") : t("Off");
      const label = input.labels?.[0]?.textContent?.trim() || input.getAttribute("aria-label") || name;
      out.push({ name, label, theirs: shown || t("(empty)") });
    }
    setRows(out);
  }, [conflict, sent, form, t]);

  return (
    <div className="border-line-strong rounded-lg border px-3 py-2 text-sm" data-testid="conflict">
      {/* Comes after the form's own hidden field, so the newer version is the one sent next time. */}
      <input type="hidden" name="version" value={conflict.version} />
      <p className="text-ink-2 font-medium">{rows.length ? t("Their saved version") : t("They saved the same values you have.")}</p>
      {rows.length ? (
        <dl className="mt-1 space-y-1">
          {rows.map((r) => (
            <div key={r.name}>
              <dt className="text-ink-3">{r.label}</dt>
              <dd className="text-ink line-clamp-4 break-words whitespace-pre-wrap">{r.theirs}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}
