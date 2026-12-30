"use client";

import { toast } from "sonner";
import { undoDelete } from "@/app/actions/undo";

type Result = { ok: true; message?: string; data?: unknown } | { ok: false; error: string };

/**
 * After a delete: a toast that says what happened, with Undo for 10 seconds
 * (the server keeps the rows for 10 minutes). Replaces "Are you sure?" boxes.
 */
export function deletedToast(r: Result, t: (s: string) => string) {
  if (!r.ok) return toast.error(t(r.error));
  const undo = (r.data as { undo?: string } | undefined)?.undo;
  toast.success(t(r.message ?? "Deleted."), {
    duration: 10_000,
    action: undo
      ? {
          label: t("Undo"),
          onClick: () =>
            void undoDelete(undo).then((u) => (u.ok ? toast.success(t(u.message ?? "Restored.")) : toast.error(t(u.error)))),
        }
      : undefined,
  });
}
