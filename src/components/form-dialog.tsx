"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTrigger } from "./ui";
import { useT } from "@/lib/i18n/client";
import { FAILED_MESSAGE, isNetworkError, isNextSignal, NETWORK_MESSAGE } from "@/lib/net-error";

type Result = { ok: true; message?: string; data?: unknown } | { ok: false; error: string; fieldErrors?: Record<string, string> } | null;

/**
 * A dialog wrapping a form bound to a server action `(prev, formData) => Result`.
 * Closes and toasts on success; shows the error inline otherwise.
 * `openParam` opens it when the URL has ?new=1 (used by the command palette).
 */
export function FormDialog({
  trigger,
  title,
  description,
  action,
  children,
  openParam,
  side,
  success,
}: {
  trigger: React.ReactNode;
  title: string;
  description?: string;
  action: (prev: unknown, fd: FormData) => Promise<Result>;
  children: (state: { fieldErrors?: Record<string, string> }) => React.ReactNode;
  openParam?: string;
  side?: "right";
  /** Shown in the dialog after a successful save instead of closing it (e.g. a link to copy). */
  success?: (data: unknown) => React.ReactNode;
}) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  // A dropped connection or a server hiccup comes back as an inline error, so the form and what
  // was typed stay put and "Save" can simply be pressed again.
  const sent = useRef<FormData | null>(null);
  const [state, formAction, pending] = useActionState(async (prev: unknown, fd: FormData): Promise<Result> => {
    sent.current = fd;
    try {
      return await action(prev, fd);
    } catch (e) {
      if (isNextSignal(e)) throw e;
      return { ok: false, error: isNetworkError(e) ? NETWORK_MESSAGE : FAILED_MESSAGE };
    }
  }, null);
  // Slow connection: after a few seconds say it's still working, so nobody presses Save twice.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!pending) return setSlow(false);
    const id = setTimeout(() => setSlow(true), 6000);
    return () => clearTimeout(id);
  }, [pending]);
  const formRef = useRef<HTMLFormElement>(null);
  const handled = useRef<Result>(null);
  const t = useT();
  const [done, setDone] = useState<{ data: unknown } | null>(null);

  useEffect(() => {
    if (openParam && params.get(openParam)) {
      setOpen(true);
      router.replace(pathname, { scroll: false });
    }
  }, [openParam, params, router, pathname]);

  useEffect(() => {
    if (!state || handled.current === state) return;
    handled.current = state;
    // React clears a form after its action runs. On an error, put back what was typed so nothing is lost.
    if (!state.ok && sent.current) {
      const fd = sent.current;
      setTimeout(() => {
        const form = formRef.current;
        if (!form) return;
        for (const el of Array.from(form.elements) as HTMLInputElement[]) {
          if (!el.name || el.type === "file" || el.type === "hidden" || el.type === "submit") continue;
          const values = fd.getAll(el.name).map(String);
          if (el.type === "checkbox" || el.type === "radio") el.checked = values.includes(el.value);
          else if (values.length) el.value = values[0]!;
        }
      }, 0);
    }
    if (state.ok) {
      toast.success(t(state.message ?? "Saved."));
      formRef.current?.reset();
      if (success && state.data !== undefined) setDone({ data: state.data });
      else setOpen(false);
    }
  }, [state, t, success]);

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setDone(null);
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title={title} description={description} side={side}>
        {done && success ? <div className="space-y-4">{success(done.data)}</div> : null}
        <form ref={formRef} action={formAction} className={done ? "hidden" : "space-y-4"} noValidate={false}>
          {children({ fieldErrors: state && !state.ok ? state.fieldErrors : undefined })}
          {pending && slow ? (
            <p role="status" className="text-ink-3 text-sm">
              {t("Still saving. Slow connection; please don't close this or press Save again.")}
            </p>
          ) : null}
          {state && !state.ok && !pending ? (
            <p role="alert" className="bg-rose-soft text-rose rounded-lg px-3 py-2 text-sm">
              {t(state.error)}
            </p>
          ) : null}
        </form>
      </DialogContent>
    </Dialog>
  );
}
