"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, ScrollText, X } from "lucide-react";
import { cancelLetter, decideLetter, requestLetter } from "@/app/actions/letters";
import { FormDialog } from "@/components/form-dialog";
import { Button, Field, SubmitButton } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import Link from "@/components/link";

type Kind = { id: string; label: string; blurb: string; instant: boolean };

export function RequestLetter({ kinds }: { kinds: Kind[] }) {
  const t = useT();
  const [kind, setKind] = useState(kinds[0]!.id);
  const k = kinds.find((x) => x.id === kind)!;
  return (
    <FormDialog
      openParam="request"
      title={t("Ask for a letter")}
      description={t("Letters use what's on your record. Check your profile is up to date first.")}
      action={requestLetter}
      success={(d) => (
        <div className="space-y-3 text-sm">
          <p>{t("Your letter is ready. It's also saved in your documents.")}</p>
          <Button asChild variant="accent">
            <Link href={`/documents/${(d as { documentId: string }).documentId}`}>{t("Open letter")}</Link>
          </Button>
        </div>
      )}
      trigger={
        <Button variant="accent">
          <ScrollText aria-hidden /> {t("Ask for a letter")}
        </Button>
      }
    >
      {() => (
        <>
          <input type="hidden" name="kind" value={kind} />
          <fieldset>
            <legend className="label">{t("Which letter?")}</legend>
            <div className="mt-1 grid gap-2 sm:grid-cols-2" role="radiogroup">
              {kinds.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  role="radio"
                  aria-checked={kind === x.id}
                  onClick={() => setKind(x.id)}
                  className={cn(
                    "rounded-xl border p-3 text-start text-sm transition-colors",
                    kind === x.id ? "border-ink bg-surface-2" : "border-line hover:border-ink-3",
                  )}
                >
                  <span className="block font-medium">{t(x.label)}</span>
                  <span className="text-ink-3 text-xs">{x.instant ? t("Ready instantly") : t("HR issues it")}</span>
                </button>
              ))}
            </div>
            <p className="text-ink-2 mt-2 text-sm">{t(k.blurb)}</p>
          </fieldset>
          <Field label={t("Addressed to (optional)")} htmlFor="l-to">
            <input id="l-to" name="addressedTo" className="field" maxLength={160} placeholder={t("e.g. The Branch Manager, State Bank of India")} />
          </Field>
          <Field label={t("What's it for?")} htmlFor="l-why">
            <textarea
              id="l-why"
              name="purpose"
              className="field min-h-16"
              required
              minLength={4}
              maxLength={400}
              placeholder={t("e.g. Home loan application")}
            />
          </Field>
          <div className="flex justify-end">
            <SubmitButton variant="accent" pendingLabel={t("Sending")}>
              {k.instant ? t("Get letter") : t("Send to HR")}
            </SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}

function useAct() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return {
    pending,
    go: (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>) =>
      start(async () => {
        const r = await fn();
        if (!r.ok) toast.error(r.error);
        else if (r.message) toast.success(r.message);
        router.refresh();
      }),
  };
}

export function DecideLetter({ id }: { id: string }) {
  const t = useT();
  const { go, pending } = useAct();
  const [no, setNo] = useState(false);
  const [note, setNote] = useState("");
  if (no)
    return (
      <div className="flex w-full gap-2">
        <input
          className="field flex-1"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t("Why? They'll see this.")}
          aria-label={t("Reason")}
        />
        <Button size="sm" disabled={pending} onClick={() => go(() => decideLetter(id, "reject", note))}>
          {t("Decline")}
        </Button>
      </div>
    );
  return (
    <div className="flex gap-2">
      <Button variant="outline" size="sm" disabled={pending} onClick={() => setNo(true)}>
        <X aria-hidden /> {t("Decline")}
      </Button>
      <Button variant="accent" size="sm" disabled={pending} onClick={() => go(() => decideLetter(id, "issue"))}>
        <Check aria-hidden /> {t("Issue letter")}
      </Button>
    </div>
  );
}

export function CancelLetter({ id }: { id: string }) {
  const t = useT();
  const { go, pending } = useAct();
  return (
    <button type="button" className="text-ink-3 hover:text-rose text-xs hover:underline" disabled={pending} onClick={() => go(() => cancelLetter(id))}>
      {t("Cancel")}
    </button>
  );
}
