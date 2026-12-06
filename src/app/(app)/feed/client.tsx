"use client";

import { useT } from "@/lib/i18n/client";
import { Heart, Megaphone } from "lucide-react";
import { giveKudos, postAnnouncement } from "@/app/actions/people";
import { FormDialog } from "@/components/form-dialog";
import { Button, Field, SubmitButton } from "@/components/ui";

export function GiveKudos({ people }: { people: { id: string; name: string }[] }) {
  const t = useT();
  return (
    <FormDialog
      openParam="kudos"
      title={t("Give kudos")}
      description={t("Say thanks for something specific. They'll get a notification.")}
      action={giveKudos}
      trigger={
        <Button variant="outline">
          <Heart aria-hidden /> {t("Give kudos")}
        </Button>
      }
    >
      {() => (
        <>
          <Field label={t("To")} htmlFor="toId">
            <select id="toId" name="toId" className="field" required defaultValue="">
              <option value="" disabled>
                {t("Choose a colleague")}
              </option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <fieldset>
            <legend className="label">{t("For")}</legend>
            <div className="grid grid-cols-2 gap-2">
              {[
                ["ownership", "Ownership"],
                ["craft", "Craft"],
                ["kindness", "Kindness"],
                ["customers", "Customers"],
              ].map(([v, l], i) => (
                <label
                  key={v}
                  className="border-line has-[:checked]:border-ink has-[:checked]:bg-surface-2 flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm"
                >
                  <input type="radio" name="value" value={v} defaultChecked={i === 0} className="accent-[var(--ink)]" />
                  {l}
                </label>
              ))}
            </div>
          </fieldset>
          <Field label={t("What did they do?")} htmlFor="message">
            <textarea
              id="message"
              name="message"
              className="field min-h-24"
              required
              minLength={8}
              maxLength={280}
              placeholder={t("Be specific — it means more.")}
            />
          </Field>
          <div className="flex justify-end">
            <SubmitButton variant="accent" pendingLabel={t("Sending")}>
              {t("Send kudos")}
            </SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}

export function NewAnnouncement({ canPin }: { canPin: boolean }) {
  const t = useT();
  return (
    <FormDialog
      title={t("Post an announcement")}
      action={postAnnouncement}
      trigger={
        <Button variant="primary">
          <Megaphone aria-hidden /> {t("Post announcement")}
        </Button>
      }
    >
      {() => (
        <>
          <Field label={t("Title")} htmlFor="title">
            <input id="title" name="title" className="field" required minLength={4} maxLength={120} />
          </Field>
          <Field label={t("Message")} htmlFor="body">
            <textarea id="body" name="body" className="field min-h-32" required minLength={10} />
          </Field>
          {canPin ? (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="pinned" className="size-4 accent-[var(--ink)]" /> {t("Pin to the top of everyone's home page")}
            </label>
          ) : null}
          <div className="flex justify-end">
            <SubmitButton pendingLabel={t("Posting")}>{t("Post")}</SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}
