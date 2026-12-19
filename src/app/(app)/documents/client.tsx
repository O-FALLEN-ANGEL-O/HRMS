"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Eraser, Eye, FilePlus2, Loader2, PenLine, Pencil, Plus, Printer, Send, Trash2, Upload, X } from "lucide-react";
import {
  acknowledge,
  declineSignature,
  deleteDocument,
  deleteTemplate,
  generateDocument,
  previewTemplate,
  requestSignature,
  saveTemplate,
  signDocument,
  uploadDocument,
} from "@/app/actions/documents";
import { FormDialog } from "@/components/form-dialog";
import { Button, Dialog, DialogContent, DialogTrigger, Field, SubmitButton } from "@/components/ui";
import { useT } from "@/lib/i18n/client";

type Kind = { value: string; label: string };

export function UploadDocument({ kinds, people, hr }: { kinds: Kind[]; people: { id: string; name: string }[]; hr: boolean }) {
  const t = useT();
  const [forWhom, setForWhom] = useState(hr ? "" : "me");
  return (
    <FormDialog
      title={t("Upload a document")}
      description={t("PDFs, images or office files up to 8 MB.")}
      action={uploadDocument}
      trigger={
        <Button variant="outline">
          <Upload aria-hidden /> {t("Upload")}
        </Button>
      }
    >
      {() => (
        <>
          <Field label={t("File")} htmlFor="file">
            <input id="file" name="file" type="file" required className="field py-1.5" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.txt,.csv" />
          </Field>
          <Field label={t("Title")} htmlFor="dtitle">
            <input id="dtitle" name="title" className="field" required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("Type")} htmlFor="kind">
              <select id="kind" name="kind" className="field" defaultValue={hr ? "policy" : "identity"}>
                {kinds.map((k) => (
                  <option key={k.value} value={k.value}>
                    {k.label}
                  </option>
                ))}
              </select>
            </Field>
            {hr ? (
              <Field label={t("For")} htmlFor="employeeId">
                <select id="employeeId" name="employeeId" className="field" value={forWhom} onChange={(e) => setForWhom(e.target.value)}>
                  <option value="">{t("The whole company")}</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Field>
            ) : null}
          </div>
          {hr && !forWhom ? (
            <>
              <Field label={t("Who can see it")} htmlFor="audience">
                <select id="audience" name="audience" className="field" defaultValue="everyone">
                  <option value="everyone">{t("Everyone")}</option>
                  <option value="people_team">{t("People team only")}</option>
                </select>
              </Field>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="requiresAck" className="size-4 accent-[var(--ink)]" /> {t("Everyone must read and acknowledge it")}
              </label>
            </>
          ) : null}
          <div className="flex justify-end">
            <SubmitButton pendingLabel={t("Uploading")}>{t("Upload")}</SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}

export function NewFromTemplate({ templates, people }: { templates: { id: string; name: string }[]; people: { id: string; name: string }[] }) {
  const t = useT();
  const router = useRouter();
  return (
    <FormDialog
      title={t("Create from a template")}
      description={t("Fills in the person's details, then sends it for signature if you like.")}
      action={generateDocument}
      success={(data) => {
        const id = (data as { id: string }).id;
        setTimeout(() => router.push(`/documents/${id}`), 50);
        return <p className="text-sm">{t("Opening the document…")}</p>;
      }}
      trigger={
        <Button variant="accent">
          <FilePlus2 aria-hidden /> {t("New from template")}
        </Button>
      }
    >
      {() => (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("Template")} htmlFor="templateId">
              <select id="templateId" name="templateId" className="field">
                {templates.map((x) => (
                  <option key={x.id} value={x.id}>
                    {t(x.name)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("For")} htmlFor="gemployee">
              <select id="gemployee" name="employeeId" className="field" required>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label={t("Extra field (optional)")} htmlFor="custom_days" hint={t("Fills {{custom.days}} in templates that use it.")}>
            <input id="custom_days" name="custom_days" className="field" placeholder="3" />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="sign" defaultChecked className="size-4 accent-[var(--ink)]" /> {t("Ask them to sign it")}
          </label>
          <Field label={t("Message (optional)")} htmlFor="gmessage">
            <textarea id="gmessage" name="message" className="field min-h-16" maxLength={400} />
          </Field>
          <div className="flex justify-end">
            <SubmitButton pendingLabel={t("Creating")}>{t("Create")}</SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}

/** Shows the template text in the editor filled with one person's details, before saving. */
function TemplatePreview({ people }: { people: { id: string; name: string }[] }) {
  const t = useT();
  const [who, setWho] = useState("");
  const [out, setOut] = useState<{ body: string; missing: string[] } | null>(null);
  const [pending, start] = useTransition();
  const ref = useRef<HTMLDivElement>(null);
  const preview = () => {
    const body = ref.current?.closest("form")?.querySelector<HTMLTextAreaElement>('textarea[name="body"]')?.value ?? "";
    if (!body.trim()) return toast.error(t("Write the template text."));
    start(async () => {
      const r = await previewTemplate({ body, employeeId: who || undefined });
      if (r.ok && r.data) setOut(r.data);
      else if (!r.ok) toast.error(r.error);
    });
  };
  return (
    <div ref={ref} className="bg-surface-2 space-y-3 rounded-[10px] p-3">
      <div className="flex flex-wrap items-end gap-2">
        <Field label={t("Preview as")} htmlFor="tpl-preview-who" className="min-w-40 flex-1">
          <select id="tpl-preview-who" className="field" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">{t("Me")}</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Button type="button" variant="outline" onClick={preview} disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Eye aria-hidden />} {t("Preview")}
        </Button>
        {out ? (
          <Button type="button" variant="ghost" onClick={() => setOut(null)}>
            {t("Hide")}
          </Button>
        ) : null}
      </div>
      {out ? (
        <>
          {out.missing.length ? (
            <p className="text-ink-2 text-xs">{t("Filled in when the document is made, or unknown: {fields}", { fields: out.missing.join(", ") })}</p>
          ) : null}
          <div aria-live="polite" className="bg-surface border-line max-h-80 overflow-auto rounded-lg border p-4 text-sm leading-relaxed whitespace-pre-wrap">
            {out.body}
          </div>
        </>
      ) : null}
    </div>
  );
}

export function TemplateEditor({
  kinds,
  template,
  people = [],
}: {
  kinds: Kind[];
  template?: { id: string; name: string; kind: string; body: string };
  /** People to preview the template as. */
  people?: { id: string; name: string }[];
}) {
  const t = useT();
  const [pending, start] = useTransition();
  return (
    <span className="flex items-center gap-1">
      <FormDialog
        side="right"
        title={template ? t("Edit template") : t("New template")}
        description={t("Use {{fields}} for details filled in per person.")}
        action={saveTemplate}
        trigger={
          template ? (
            <Button variant="ghost" size="sm" aria-label={t("Edit")}>
              <Pencil aria-hidden />
            </Button>
          ) : (
            <Button variant="outline" size="sm">
              <Plus aria-hidden /> {t("New template")}
            </Button>
          )
        }
      >
        {() => (
          <>
            {template ? <input type="hidden" name="id" value={template.id} /> : null}
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("Name")} htmlFor={`tn-${template?.id ?? "new"}`}>
                <input id={`tn-${template?.id ?? "new"}`} name="name" className="field" defaultValue={template?.name} required />
              </Field>
              <Field label={t("Type")} htmlFor={`tk-${template?.id ?? "new"}`}>
                <select id={`tk-${template?.id ?? "new"}`} name="kind" className="field" defaultValue={template?.kind ?? "contract"}>
                  {kinds.map((k) => (
                    <option key={k.value} value={k.value}>
                      {k.label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label={t("Text")} htmlFor={`tb-${template?.id ?? "new"}`}>
              <textarea
                id={`tb-${template?.id ?? "new"}`}
                name="body"
                className="field min-h-[360px] font-mono text-xs"
                defaultValue={template?.body}
                required
              />
            </Field>
            <TemplatePreview people={people} />
            <div className="flex justify-end">
              <SubmitButton pendingLabel={t("Saving")}>{t("Save template")}</SubmitButton>
            </div>
          </>
        )}
      </FormDialog>
      {template ? (
        <Button
          variant="ghost"
          size="sm"
          aria-label={t("Delete")}
          disabled={pending}
          onClick={() =>
            confirm(t("Delete this template?")) &&
            start(async () => {
              const r = await deleteTemplate(template.id);
              r.ok ? toast.success(r.message) : toast.error(r.error);
            })
          }
        >
          <Trash2 className="text-rose" aria-hidden />
        </Button>
      ) : null}
    </span>
  );
}

export function RequestSignature({ documentId, people }: { documentId: string; people: { id: string; name: string }[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [who, setWho] = useState(people[0]?.id ?? "");
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Send aria-hidden /> {t("Request signature")}
        </Button>
      </DialogTrigger>
      <DialogContent title={t("Request a signature")}>
        <div className="space-y-4">
          <Field label={t("Who should sign")} htmlFor="signer">
            <select id="signer" className="field" value={who} onChange={(e) => setWho(e.target.value)}>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("Message (optional)")} htmlFor="sigmsg">
            <textarea id="sigmsg" className="field min-h-16" value={msg} onChange={(e) => setMsg(e.target.value)} maxLength={400} />
          </Field>
          <div className="flex justify-end">
            <Button
              disabled={pending || !who}
              onClick={() =>
                start(async () => {
                  const r = await requestSignature(documentId, who, msg);
                  if (r.ok) {
                    toast.success(r.message);
                    setOpen(false);
                  } else toast.error(r.error);
                })
              }
            >
              {t("Send")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteDocument({ id }: { id: string }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      disabled={pending}
      onClick={() =>
        confirm(t("Delete this document and its signing record?")) &&
        start(async () => {
          const r = await deleteDocument(id);
          if (r.ok) {
            toast.success(r.message);
            router.push("/documents");
          } else toast.error(r.error);
        })
      }
    >
      <Trash2 className="text-rose" aria-hidden /> {t("Delete")}
    </Button>
  );
}

export function PrintButton() {
  const t = useT();
  return (
    <Button variant="outline" onClick={() => window.print()}>
      <Printer aria-hidden /> {t("Print or save as PDF")}
    </Button>
  );
}

export function AcknowledgeButton({ id }: { id: string }) {
  const t = useT();
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      <p className="text-ink-2 text-sm">{t("Please read the document, then confirm you've read and understood it.")}</p>
      <Button
        variant="approve"
        className="w-full"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await acknowledge(id);
            r.ok ? toast.success(r.message) : toast.error(r.error);
          })
        }
      >
        <Check aria-hidden /> {t("I've read and understood this")}
      </Button>
    </div>
  );
}

/** Renders a stored signature (SVG path data in a 320×120 box). */
export function SignatureView({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 320 120" className="h-20 w-auto max-w-full" aria-hidden>
      <path d={path} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Draw-to-sign pad. The drawing is kept as SVG path data, which is small and scales cleanly. */
export function SignaturePad({ requestId, name }: { requestId: string; name: string }) {
  const t = useT();
  const svg = useRef<SVGSVGElement>(null);
  const [strokes, setStrokes] = useState<string[]>([]);
  const drawing = useRef<string | null>(null);
  const [live, setLive] = useState<string>("");
  const [state, action] = useActionState(signDocument, null);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!state) return;
    state.ok ? toast.success(state.message) : toast.error(state.error);
  }, [state]);

  const point = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 320;
    const y = ((e.clientY - r.top) / r.height) * 120;
    return `${x.toFixed(1)} ${y.toFixed(1)}`;
  };
  const down = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = `M${point(e)}`;
    setLive(drawing.current);
  };
  const move = (e: React.PointerEvent) => {
    if (!drawing.current) return;
    drawing.current += ` L${point(e)}`;
    setLive(drawing.current);
  };
  const up = () => {
    const stroke = drawing.current;
    drawing.current = null;
    setLive("");
    if (stroke && stroke.includes("L")) setStrokes((s) => [...s, stroke]);
  };
  const path = [...strokes, live].filter(Boolean).join(" ");

  if (declining)
    return (
      <div className="space-y-3">
        <Field label={t("Why are you declining?")} htmlFor="decline">
          <textarea id="decline" className="field min-h-20" value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <div className="flex gap-2">
          <Button
            variant="danger"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await declineSignature(requestId, reason);
                r.ok ? toast.success(r.message) : toast.error(r.error);
              })
            }
          >
            {t("Decline to sign")}
          </Button>
          <Button variant="ghost" onClick={() => setDeclining(false)}>
            {t("Back")}
          </Button>
        </div>
      </div>
    );

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="signature" value={strokes.join(" ")} />
      <div>
        <p className="label">{t("Draw your signature")}</p>
        <div className="border-line bg-surface relative rounded-[10px] border">
          <svg
            ref={svg}
            viewBox="0 0 320 120"
            className="h-32 w-full touch-none select-none"
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerLeave={up}
            role="img"
            aria-label={t("Signature drawing area")}
          >
            <line x1="20" x2="300" y1="96" y2="96" stroke="var(--line-strong)" strokeDasharray="4 4" />
            <path d={path} fill="none" stroke="var(--ink)" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {!path ? (
            <span className="text-ink-3 pointer-events-none absolute inset-0 grid place-items-center text-sm">
              <span className="flex items-center gap-1.5">
                <PenLine className="size-4" aria-hidden /> {t("Sign here with your finger or mouse")}
              </span>
            </span>
          ) : null}
          {strokes.length ? (
            <button type="button" onClick={() => setStrokes([])} className="text-ink-3 hover:text-ink absolute end-2 top-2 flex items-center gap-1 text-xs">
              <Eraser className="size-3.5" aria-hidden /> {t("Clear")}
            </button>
          ) : null}
        </div>
      </div>
      <Field label={t("Type your full name")} htmlFor="signedName">
        <input id="signedName" name="signedName" className="field" defaultValue={name} required />
      </Field>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="agree" className="mt-0.5 size-4 accent-[var(--ink)]" required />
        <span>{t("I agree to sign this document electronically, and that my electronic signature is as valid as a handwritten one.")}</span>
      </label>
      <div className="flex flex-wrap gap-2">
        <SubmitButton variant="approve" className="flex-1" disabled={!strokes.length} pendingLabel={t("Signing")}>
          <PenLine aria-hidden /> {t("Sign document")}
        </SubmitButton>
        <Button type="button" variant="ghost" onClick={() => setDeclining(true)}>
          <X aria-hidden /> {t("Decline")}
        </Button>
      </div>
      <p className="text-ink-3 text-xs">{t("We record the time, your IP address and the document's fingerprint with your signature.")}</p>
    </form>
  );
}
