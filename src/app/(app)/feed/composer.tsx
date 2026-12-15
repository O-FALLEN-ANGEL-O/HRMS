"use client";

import { useMemo, useRef, useState } from "react";
import { BarChart3, BellRing, ImagePlus, Megaphone, PenLine, X } from "lucide-react";
import { createPost } from "@/app/actions/feed";
import { FormDialog } from "@/components/form-dialog";
import { Avatar, Field, SubmitButton } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

type Kind = "post" | "announcement" | "poll" | "heads_up";
type Opt = { id: string; name: string };

export type ComposerProps = {
  me: { name: string; hue: number; departmentId: string | null };
  /** HR and admins: any audience, pin, urgent. */
  people: boolean;
  /** Has a team: can send announcements and heads-ups to it. */
  manager: boolean;
  departments: Opt[];
  offices: Opt[];
  everyone: (Opt & { hue: number; inTeam: boolean })[];
};

/** Shrink a photo in the browser: at most 1600px wide, JPEG, so posts stay light. */
async function shrink(file: File): Promise<{ data: string; w: number; h: number }> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale);
  const h = Math.round(bmp.height * scale);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  c.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
  let q = 0.82;
  let data = c.toDataURL("image/jpeg", q);
  while (data.length > 800_000 && q > 0.4) data = c.toDataURL("image/jpeg", (q -= 0.12));
  return { data, w, h };
}

export function Composer({ me, people, manager, departments, offices, everyone }: ComposerProps) {
  const t = useT();
  const kinds = useMemo(
    () =>
      [
        { k: "post" as Kind, label: t("Post"), icon: PenLine, ok: true },
        { k: "announcement" as Kind, label: t("Announcement"), icon: Megaphone, ok: people || manager },
        { k: "poll" as Kind, label: t("Poll"), icon: BarChart3, ok: true },
        { k: "heads_up" as Kind, label: t("Heads-up"), icon: BellRing, ok: people || manager },
      ].filter((x) => x.ok),
    [people, manager, t],
  );
  const [kind, setKind] = useState<Kind>("post");
  const [scope, setScope] = useState<"all" | "team" | "dept" | "custom">("all");
  const [deps, setDeps] = useState<string[]>([]);
  const [offs, setOffs] = useState<string[]>([]);
  const [who, setWho] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [image, setImage] = useState<{ data: string; w: number; h: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const restricted = !people && (kind === "announcement" || kind === "heads_up");
  const pickable = everyone.filter((p) => !restricted || p.inTeam);

  // What the audience means, in the shape the server checks.
  const audience =
    kind === "heads_up"
      ? { people: who }
      : scope === "all"
        ? { all: true }
        : scope === "team"
          ? { team: true }
          : scope === "dept"
            ? { departments: me.departmentId ? [me.departmentId] : [] }
            : { departments: deps, offices: offs, people: who };
  const reach = kind === "heads_up" || scope === "custom" ? who.length + deps.length + offs.length : 1;

  const scopes =
    kind === "heads_up"
      ? []
      : restricted
        ? ([
            ["team", t("My team")],
            ["custom", t("Pick people")],
          ] as const)
        : people
          ? ([
              ["all", t("Everyone")],
              ["custom", t("Choose")],
            ] as const)
          : ([
              ["all", t("Everyone")],
              ["dept", t("My department")],
            ] as const);

  const toggle = (list: string[], set: (v: string[]) => void, id: string) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  return (
    <FormDialog
      openParam="compose"
      side="right"
      title={t("Share with your team")}
      action={createPost}
      trigger={
        <button
          type="button"
          className="panel hover:border-line-strong flex w-full items-center gap-3 px-4 py-3 text-start transition-colors"
          onClick={() => {
            if (restricted && scope === "all") setScope("team");
          }}
        >
          <Avatar name={me.name} hue={me.hue} size={36} />
          <span className="text-ink-3 flex-1 text-sm">{t("Share news, a photo or a question…")}</span>
          <span className="text-ink-3 hidden items-center gap-3 sm:flex" aria-hidden>
            <ImagePlus className="size-4" />
            <BarChart3 className="size-4" />
            <Megaphone className="size-4" />
          </span>
        </button>
      }
    >
      {() => (
        <>
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="audience" value={JSON.stringify(audience)} />
          <input type="hidden" name="tz" value={Intl.DateTimeFormat().resolvedOptions().timeZone} />
          {image ? (
            <>
              <input type="hidden" name="image" value={image.data} />
              <input type="hidden" name="imageSize" value={`${image.w}x${image.h}`} />
            </>
          ) : null}
          <div role="tablist" aria-label={t("What are you sharing?")} className="bg-surface-2 grid grid-cols-2 gap-1 rounded-xl p-1 sm:grid-cols-4">
            {kinds.map(({ k, label, icon: Icon }) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={kind === k}
                onClick={() => {
                  setKind(k);
                  if (!people && (k === "announcement" || k === "heads_up")) setScope("team");
                  else if (!people && scope === "team") setScope("all");
                }}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium transition-colors",
                  kind === k ? "bg-surface text-ink shadow-sm" : "text-ink-2 hover:text-ink",
                )}
              >
                <Icon className="size-3.5" aria-hidden /> {label}
              </button>
            ))}
          </div>

          {kind !== "post" ? (
            <Field label={kind === "poll" ? t("Question") : t("Title")} htmlFor="c-title">
              <input id="c-title" name="title" className="field" required minLength={3} maxLength={120} />
            </Field>
          ) : null}
          <Field label={kind === "poll" ? t("More detail (optional)") : t("Message")} htmlFor="c-body" hint={t("Type @ and a full name to mention someone.")}>
            <textarea id="c-body" name="body" className="field min-h-28" maxLength={5000} required={kind !== "poll" && !image} />
          </Field>
          {kind === "poll" ? (
            <Field label={t("Options, one per line")} htmlFor="c-options">
              <textarea id="c-options" name="options" className="field min-h-24" required placeholder={t("Friday lunch\nSaturday picnic\nNo preference")} />
            </Field>
          ) : null}

          {kind === "post" || kind === "announcement" ? (
            <div>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="sr-only"
                id="c-photo"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setImage(await shrink(f));
                }}
              />
              {image ? (
                <div className="relative w-fit">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={image.data} alt={t("Photo to post")} className="max-h-48 rounded-lg" />
                  <button
                    type="button"
                    onClick={() => setImage(null)}
                    className="bg-ink text-paper absolute end-1 top-1 rounded-full p-1"
                    aria-label={t("Remove photo")}
                  >
                    <X className="size-3.5" aria-hidden />
                  </button>
                </div>
              ) : (
                <label htmlFor="c-photo" className="text-ink-2 hover:text-ink inline-flex cursor-pointer items-center gap-1.5 text-sm">
                  <ImagePlus className="size-4" aria-hidden /> {t("Add a photo")}
                </label>
              )}
            </div>
          ) : null}

          <fieldset className="space-y-2">
            <legend className="label">{kind === "heads_up" ? t("Who should get it") : t("Who can see it")}</legend>
            {scopes.length ? (
              <div className="flex flex-wrap gap-1.5">
                {scopes.map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setScope(v)}
                    aria-pressed={scope === v}
                    className={cn("rounded-full border px-3 py-1 text-xs font-medium", scope === v ? "border-ink bg-ink text-paper" : "border-line text-ink-2")}
                  >
                    {l}
                  </button>
                ))}
              </div>
            ) : null}
            {scope === "custom" && people && kind !== "heads_up" ? (
              <div className="space-y-2">
                <Chips label={t("Departments")} options={departments} value={deps} onToggle={(id) => toggle(deps, setDeps, id)} />
                <Chips label={t("Offices")} options={offices} value={offs} onToggle={(id) => toggle(offs, setOffs, id)} />
              </div>
            ) : null}
            {kind === "heads_up" || scope === "custom" ? (
              <div className="border-line rounded-lg border">
                <input
                  className="field border-0 border-b"
                  placeholder={t("Search people")}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  aria-label={t("Search people")}
                />
                <ul className="max-h-44 overflow-y-auto p-1">
                  {pickable
                    .filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase()))
                    .slice(0, 60)
                    .map((p) => (
                      <li key={p.id}>
                        <label className="hover:bg-surface-2 flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm">
                          <input type="checkbox" checked={who.includes(p.id)} onChange={() => toggle(who, setWho, p.id)} className="accent-[var(--ink)]" />
                          <Avatar name={p.name} hue={p.hue} size={22} />
                          {p.name}
                        </label>
                      </li>
                    ))}
                </ul>
              </div>
            ) : null}
            {(kind === "heads_up" || scope === "custom") && !reach ? <p className="text-ink-3 text-xs">{t("Pick at least one.")}</p> : null}
          </fieldset>

          {kind === "announcement" || kind === "heads_up" ? (
            <details className="text-sm">
              <summary className="text-ink-2 cursor-pointer">{t("Options")}</summary>
              <div className="mt-3 space-y-2.5">
                <Check name="requiresAck" label={t("Ask people to acknowledge")} hint={t("They get a button; you see who hasn't, and can remind them.")} />
                {people ? <Check name="urgent" label={t("Urgent")} hint={t("Also emails people who turned email alerts off.")} /> : null}
                {people && kind === "announcement" ? <Check name="pinned" label={t("Pin to the top")} /> : null}
                {kind === "announcement" ? <Check name="noComments" label={t("Turn off comments")} /> : null}
                <div className="grid grid-cols-2 gap-3">
                  <Field label={t("Send at (optional)")} htmlFor="c-at">
                    <input id="c-at" name="publishAt" type="datetime-local" className="field" />
                  </Field>
                  <Field label={t("Hide after (optional)")} htmlFor="c-exp">
                    <input id="c-exp" name="expiresAt" type="date" className="field" />
                  </Field>
                </div>
              </div>
            </details>
          ) : null}

          <div className="flex justify-end pt-1">
            <SubmitButton variant="accent" pendingLabel={t("Sending")} disabled={!reach}>
              {kind === "post" ? t("Post") : kind === "poll" ? t("Ask") : t("Send")}
            </SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}

function Check({ name, label, hint }: { name: string; label: string; hint?: string }) {
  return (
    <label className="flex items-start gap-2">
      <input type="checkbox" name={name} className="mt-0.5 size-4 accent-[var(--ink)]" />
      <span>
        {label}
        {hint ? <span className="text-ink-3 block text-xs">{hint}</span> : null}
      </span>
    </label>
  );
}

function Chips({ label, options, value, onToggle }: { label: string; options: Opt[]; value: string[]; onToggle: (id: string) => void }) {
  if (!options.length) return null;
  return (
    <div>
      <p className="text-ink-3 mb-1 text-xs">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            onClick={() => onToggle(o.id)}
            aria-pressed={value.includes(o.id)}
            className={cn("rounded-full border px-2.5 py-1 text-xs", value.includes(o.id) ? "border-ink bg-surface-2 font-medium" : "border-line text-ink-2")}
          >
            {o.name}
          </button>
        ))}
      </div>
    </div>
  );
}
