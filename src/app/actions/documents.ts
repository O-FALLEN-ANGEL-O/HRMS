"use server";

import { throttle } from "@/lib/ratelimit";
import { payAccess } from "@/lib/pay-access";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, insertChunks, schema } from "@/db/client";
import { DOCUMENT_KINDS } from "@/db/schema";
import { assert, isPeopleTeam, requireUser } from "@/lib/auth";
import { formObject, run, UserError } from "@/lib/action";
import { conflict, versionField } from "@/lib/versioned";
import { audit, notify } from "@/lib/queries";
import { getFmt, getOrg, todayFor } from "@/lib/org";
import { stash } from "@/lib/trash";
import { country as countryInfo } from "@/lib/countries";
import { sha256Hex } from "@/lib/password";
import { newId } from "@/lib/utils";

const { documents, documentChunks, documentTemplates, signatureRequests, acknowledgements, employees, departments, salaryStructures } = schema;

const MAX_BYTES = 8 * 1024 * 1024;

/** File types people may upload, by extension. The stored type comes from this list, never from the browser. */
const ALLOWED: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  txt: "text/plain",
  csv: "text/csv",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  odt: "application/vnd.oasis.opendocument.text",
};

/** Checks the first bytes match the claimed type for the formats that have a signature. */
function signatureOk(ext: string, b: Uint8Array) {
  const starts = (...sig: number[]) => sig.every((x, i) => b[i] === x);
  if (ext === "pdf") return starts(0x25, 0x50, 0x44, 0x46);
  if (ext === "png") return starts(0x89, 0x50, 0x4e, 0x47);
  if (ext === "jpg" || ext === "jpeg") return starts(0xff, 0xd8, 0xff);
  if (ext === "webp") return starts(0x52, 0x49, 0x46, 0x46);
  if (ext === "docx" || ext === "xlsx" || ext === "odt") return starts(0x50, 0x4b);
  return true;
}
const CHUNK = 768 * 1024; // raw bytes per chunk; ~1 MB as base64, under the 2 MB row limit

function refresh(id?: string) {
  revalidatePath("/documents");
  if (id) revalidatePath(`/documents/${id}`);
  revalidatePath("/home");
  revalidatePath("/", "layout");
}

function toBase64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/* ---------------- Upload ---------------- */

const uploadSchema = z.object({
  title: z.string().trim().min(2, "Give the document a title.").max(120),
  kind: z.enum(DOCUMENT_KINDS),
  employeeId: z.string().optional(),
  audience: z.enum(["everyone", "people_team", "employee"]).optional(),
  requiresAck: z.enum(["on"]).optional(),
  expiresOn: z
    .string()
    .regex(/^(20\d\d|2100)-\d\d-\d\d$/)
    .optional()
    .or(z.literal("").transform(() => undefined)),
});

export async function uploadDocument(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireUser();
    await throttle("fast", "uploadDocument", user.id);
    const v = uploadSchema.parse(formObject(fd));
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) throw new UserError(t("Choose a file to upload."));
    if (file.size > MAX_BYTES) throw new UserError(t("Files can be up to 8 MB."));
    const personal = v.employeeId || !isPeopleTeam(user);
    const owner = personal ? v.employeeId || user.id : null;
    assert(isPeopleTeam(user) || owner === user.id, t("You can only upload your own documents."));
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    const mime = ALLOWED[ext];
    if (!mime) throw new UserError(t("Upload a PDF, image (PNG, JPG, WebP), Word, Excel, CSV or text file."));
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!signatureOk(ext, bytes)) throw new UserError(t("That file doesn't look like a real {type} file.", { type: ext.toUpperCase() }));
    const sha = await sha256Hex(bytes);
    const id = newId("doc");
    const db = await getDb();
    const chunks = [];
    for (let i = 0, n = 0; i < bytes.length; i += CHUNK, n++) chunks.push({ documentId: id, idx: n, data: toBase64(bytes.subarray(i, i + CHUNK)) });
    await db.batch([
      db.insert(documents).values({
        id,
        title: v.title,
        kind: v.kind,
        employeeId: owner,
        uploadedBy: user.id,
        fileName: file.name.slice(0, 120),
        mime,
        size: bytes.length,
        chunks: chunks.length,
        sha256: sha,
        audience: owner ? "employee" : (v.audience ?? "everyone"),
        requiresAck: !owner && !!v.requiresAck,
        expiresOn: owner ? (v.expiresOn ?? null) : null,
      }),
      // One chunk per statement keeps each row's parameter under the size limit.
      ...chunks.map((c) => db.insert(documentChunks).values(c)),
    ]);
    if (owner && owner !== user.id)
      await notify(owner, "{name} added a document for you: {title}", { name: user.name.split(" ")[0]!, title: v.title }, `/documents/${id}`);
    if (!owner && v.requiresAck) await announceAck(id, v.title, user.id);
    await audit(user.id, "document.upload", "document", id, { size: bytes.length });
    refresh();
    return { message: t("Uploaded {title}.", { title: v.title }) };
  });
}

/** Sets or clears when a personal document runs out. The People team or the document's owner. */
export async function setDocumentExpiry(id: string, expiresOn: string | null) {
  return run(async (t) => {
    const user = await requireUser();
    await throttle("fast", "setDocumentExpiry", user.id);
    const date = expiresOn
      ? z
          .string()
          .regex(/^(20\d\d|2100)-\d\d-\d\d$/)
          .parse(expiresOn)
      : null;
    const db = await getDb();
    const doc = await db.query.documents.findFirst({ where: eq(documents.id, z.string().max(64).parse(id)) });
    if (!doc?.employeeId) throw new UserError(t("Document not found."));
    assert(isPeopleTeam(user) || doc.employeeId === user.id, t("You don't have access to that."));
    await db.update(documents).set({ expiresOn: date }).where(eq(documents.id, doc.id));
    await audit(user.id, "document.expiry", "document", doc.id, { expiresOn: date });
    refresh(doc.id);
    return { message: date ? t("Saved. HR+ will remind you before it runs out.") : t("Expiry date removed.") };
  });
}

async function announceAck(documentId: string, title: string, fromId: string) {
  const db = await getDb();
  const people = await db
    .select({ id: employees.id })
    .from(employees)
    .where(and(eq(employees.status, "active")));
  await db.batch(
    insertChunks(
      db,
      schema.notifications,
      people
        .filter((p) => p.id !== fromId)
        .map((p) => ({
          id: newId("nt"),
          employeeId: p.id,
          title: "Please read and acknowledge: {title}",
          vars: JSON.stringify({ title }),
          href: `/documents/${documentId}`,
        })),
    ) as [never, ...never[]],
  );
}

/* ---------------- Templates ---------------- */

export async function saveTemplate(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireUser();
    assert(isPeopleTeam(user), t("Only the People team manages templates."));
    const v = z
      .object({
        id: z.string().optional(),
        name: z.string().trim().min(2).max(80),
        kind: z.enum(DOCUMENT_KINDS),
        body: z.string().min(20, "Write the template text.").max(20_000),
        version: versionField,
      })
      .parse(formObject(fd));
    const db = await getDb();
    if (v.id) {
      const saved = await db
        .update(documentTemplates)
        .set({ name: v.name, kind: v.kind, body: v.body, version: sql`${documentTemplates.version} + 1` })
        .where(v.version ? and(eq(documentTemplates.id, v.id), eq(documentTemplates.version, v.version)) : eq(documentTemplates.id, v.id))
        .returning({ id: documentTemplates.id });
      if (!saved.length) {
        const now = await db.query.documentTemplates.findFirst({ where: eq(documentTemplates.id, v.id) });
        if (!now) throw new UserError(t("That template was deleted."));
        throw conflict(t("Someone else saved this template while you had it open. Your text is still in the form; check theirs below, then save again to keep yours."), now, ["name", "kind", "body"]);
      }
    }
    else await db.insert(documentTemplates).values({ id: newId("tpl"), name: v.name, kind: v.kind, body: v.body });
    await audit(user.id, "template.save", "template", v.id ?? v.name);
    refresh();
    return { message: t("Template saved.") };
  });
}

export async function deleteTemplate(id: string) {
  return run(async (t) => {
    const user = await requireUser();
    assert(isPeopleTeam(user), t("Only the People team manages templates."));
    const db = await getDb();
    const undo = await stash(db, user.id, [{ table: "document_templates", rows: await db.select().from(documentTemplates).where(eq(documentTemplates.id, id)) }]);
    await db.delete(documentTemplates).where(eq(documentTemplates.id, id));
    refresh();
    return { message: t("Template deleted."), data: { undo } };
  });
}

/** Values for {{fields}} in a template, for one employee. */
async function mergeFields(employeeId: string, extra: Record<string, string>) {
  const db = await getDb();
  const org = await getOrg();
  const emp = await db.query.employees.findFirst({ where: eq(employees.id, employeeId) });
  if (!emp) throw new UserError("Employee not found.");
  const [manager, dept, salary] = await Promise.all([
    emp.managerId ? db.query.employees.findFirst({ where: eq(employees.id, emp.managerId) }) : null,
    emp.departmentId ? db.query.departments.findFirst({ where: eq(departments.id, emp.departmentId) }) : null,
    db.query.salaryStructures.findFirst({ where: eq(salaryStructures.employeeId, emp.id) }),
  ]);
  const office = emp.officeId ? org.officeById.get(emp.officeId) : undefined;
  const fmt = await getFmt();
  const vars: Record<string, string> = {
    "employee.name": emp.name,
    "employee.firstName": emp.name.split(" ")[0]!,
    "employee.title": emp.title,
    "employee.email": emp.email,
    "employee.code": emp.code,
    "employee.joinedOn": fmt.longDate(emp.joinedOn),
    "department.name": dept?.name ?? "",
    "manager.name": manager?.name ?? org.name,
    "office.name": office?.name ?? "",
    "office.city": office?.city ?? "",
    "office.country": countryInfo(office?.country ?? org.country).name,
    "office.timezone": office?.timezone ?? org.timezone,
    "company.name": org.name,
    "salary.annual": salary ? fmt.money(salary.annualPay, salary.currency) : "",
    "salary.currency": salary?.currency ?? office?.currency ?? org.currency,
    today: fmt.longDate(await todayFor({ office: office ? { timezone: office.timezone } : null })),
  };
  for (const [k, val] of Object.entries(extra)) vars[`custom.${k}`] = val;
  return { emp, vars };
}

function fill(body: string, vars: Record<string, string>) {
  return body.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (m, k: string) => (Object.hasOwn(vars, k) ? vars[k]! : m));
}

const generateSchema = z.object({
  templateId: z.string().min(1, "Choose a template."),
  employeeId: z.string().min(1, "Choose who it's for."),
  sign: z.enum(["on"]).optional(),
  message: z.string().max(400).optional(),
});

/** Creates a document for one person from a template and, optionally, asks them to sign it. */
export async function generateDocument(_: unknown, fd: FormData) {
  return run<{ id: string }>(async (t) => {
    const user = await requireUser();
    await throttle("fast", "generateDocument", user.id);
    assert(isPeopleTeam(user), t("Only the People team creates documents from templates."));
    const raw = formObject(fd);
    const v = generateSchema.parse(raw);
    const db = await getDb();
    const tpl = await db.query.documentTemplates.findFirst({ where: eq(documentTemplates.id, v.templateId) });
    if (!tpl) throw new UserError(t("Template not found."));
    const containsPay = /\{\{\s*salary\./.test(tpl.body);
    if (containsPay)
      assert((await payAccess(user)).canEdit(v.employeeId), t("This template includes salary. Only people with compensation access can create it."));
    const extra: Record<string, string> = {};
    for (const [k, val] of Object.entries(raw)) if (k.startsWith("custom_") && typeof val === "string") extra[k.slice(7)] = val;
    const { emp, vars } = await mergeFields(v.employeeId, extra);
    const body = fill(tpl.body, vars);
    const missing = [...body.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map((m) => m[1]);
    if (missing.length) throw new UserError(t("Fill in: {fields}", { fields: [...new Set(missing)].join(", ") }));
    const id = newId("doc");
    const title = `${tpl.name} — ${emp.name}`;
    const statements = [
      db.insert(documents).values({
        id,
        title,
        kind: tpl.kind,
        employeeId: emp.id,
        uploadedBy: user.id,
        mime: "text/plain",
        size: new TextEncoder().encode(body).length,
        body,
        sha256: await sha256Hex(body),
        audience: "employee",
        containsPay,
      }),
    ];
    if (v.sign)
      statements.push(
        db.insert(signatureRequests).values({ id: newId("sig"), documentId: id, signerId: emp.id, requestedBy: user.id, message: v.message || null }) as never,
      );
    await db.batch(statements as [never, ...never[]]);
    await notify(
      emp.id,
      v.sign ? "{name} asked you to sign {title}" : "{name} added a document for you: {title}",
      { name: user.name.split(" ")[0]!, title: tpl.name },
      `/documents/${id}`,
    );
    await audit(user.id, "document.generate", "document", id, { template: tpl.id, sign: !!v.sign });
    refresh();
    return { message: v.sign ? t("Created and sent to {name} to sign.", { name: emp.name.split(" ")[0]! }) : t("Document created."), data: { id } };
  });
}

/* ---------------- Signatures ---------------- */

export async function requestSignature(documentId: string, signerId: string, message?: string) {
  return run(async (t) => {
    const user = await requireUser();
    await throttle("fast", "requestSignature", user.id);
    assert(isPeopleTeam(user), t("Only the People team requests signatures."));
    const db = await getDb();
    const doc = await db.query.documents.findFirst({ where: eq(documents.id, documentId) });
    if (!doc) throw new UserError(t("Document not found."));
    const open = await db.query.signatureRequests.findFirst({
      where: and(eq(signatureRequests.documentId, documentId), eq(signatureRequests.signerId, signerId), eq(signatureRequests.status, "pending")),
    });
    if (open) throw new UserError(t("They already have a signature request for this document."));
    await db.insert(signatureRequests).values({ id: newId("sig"), documentId, signerId, requestedBy: user.id, message: message?.slice(0, 400) || null });
    await notify(signerId, "{name} asked you to sign {title}", { name: user.name.split(" ")[0]!, title: doc.title }, `/documents/${documentId}`);
    refresh(documentId);
    return { message: t("Signature requested.") };
  });
}

async function documentBytes(doc: typeof documents.$inferSelect): Promise<Uint8Array | string> {
  if (doc.body !== null) return doc.body;
  const db = await getDb();
  const rows = await db.select().from(documentChunks).where(eq(documentChunks.documentId, doc.id)).orderBy(documentChunks.idx);
  const parts = rows.map((r) => Uint8Array.from(atob(r.data), (c) => c.charCodeAt(0)));
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

const signSchema = z.object({
  requestId: z.string(),
  signedName: z.string().trim().min(2, "Type your full name.").max(80),
  signature: z
    .string()
    .min(10, "Draw your signature.")
    .max(20_000)
    .regex(/^[MLCSQZ0-9 .,-]+$/i, "Draw your signature."),
  agree: z.literal("on", { message: "Tick the box to agree to sign electronically." }),
});

export async function signDocument(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireUser();
    const v = signSchema.parse(formObject(fd));
    const db = await getDb();
    const req = await db.query.signatureRequests.findFirst({ where: eq(signatureRequests.id, v.requestId) });
    if (!req || req.signerId !== user.id) throw new UserError(t("This signature request isn't for you."));
    if (req.status !== "pending") throw new UserError(t("This request was already handled."));
    const doc = await db.query.documents.findFirst({ where: eq(documents.id, req.documentId) });
    if (!doc) throw new UserError(t("Document not found."));
    // Hash the document as it is now; it must match what was sent for signature.
    const hash = await sha256Hex(await documentBytes(doc));
    if (hash !== doc.sha256) throw new UserError(t("This document changed after it was sent. Ask the sender for a fresh copy."));
    const h = await headers();
    await db
      .update(signatureRequests)
      .set({
        status: "signed",
        signedName: v.signedName,
        signature: v.signature,
        signedAt: new Date().toISOString(),
        ip: h.get("cf-connecting-ip") ?? h.get("x-forwarded-for")?.split(",")[0] ?? null,
        userAgent: h.get("user-agent")?.slice(0, 200) ?? null,
        documentHash: hash,
      })
      .where(eq(signatureRequests.id, req.id));
    await notify(req.requestedBy, "{name} signed {title}", { name: user.name, title: doc.title }, `/documents/${doc.id}`);
    await audit(user.id, "document.sign", "document", doc.id, { hash });
    refresh(doc.id);
    return { message: t("Signed. A copy with the signing record is kept in Documents.") };
  });
}

export async function declineSignature(requestId: string, reason: string) {
  return run(async (t) => {
    const user = await requireUser();
    const db = await getDb();
    const req = await db.query.signatureRequests.findFirst({ where: eq(signatureRequests.id, requestId) });
    if (!req || req.signerId !== user.id || req.status !== "pending") throw new UserError(t("This request was already handled."));
    const r = z.string().trim().min(3, "Say why you're declining.").max(300).parse(reason);
    await db
      .update(signatureRequests)
      .set({ status: "declined", declineReason: r, signedAt: new Date().toISOString() })
      .where(eq(signatureRequests.id, requestId));
    await notify(req.requestedBy, "{name} declined to sign: {reason}", { name: user.name, reason: r }, `/documents/${req.documentId}`);
    refresh(req.documentId);
    return { message: t("Declined. The sender has been told why.") };
  });
}

export async function acknowledge(documentId: string) {
  return run(async (t) => {
    const user = await requireUser();
    const db = await getDb();
    const doc = await db.query.documents.findFirst({ where: eq(documents.id, documentId) });
    if (!doc || !doc.requiresAck) throw new UserError(t("This document doesn't need acknowledging."));
    await db.insert(acknowledgements).values({ documentId, employeeId: user.id, documentHash: doc.sha256 }).onConflictDoNothing();
    refresh(documentId);
    return { message: t("Thanks, acknowledged.") };
  });
}

export async function deleteDocument(id: string) {
  return run(async (t) => {
    const user = await requireUser();
    const db = await getDb();
    const doc = await db.query.documents.findFirst({ where: eq(documents.id, id) });
    if (!doc) throw new UserError(t("Document not found."));
    assert(isPeopleTeam(user) || (doc.uploadedBy === user.id && doc.employeeId === user.id), t("You can't delete this document."));
    const signed = await db.$count(signatureRequests, and(eq(signatureRequests.documentId, id), eq(signatureRequests.status, "signed")));
    if (signed && !isPeopleTeam(user)) throw new UserError(t("Signed documents can only be removed by the People team."));
    await db.delete(documents).where(eq(documents.id, id));
    await audit(user.id, "document.delete", "document", id, { title: doc.title });
    refresh();
    return { message: t("Document deleted.") };
  });
}

/** Template preview with sample values for the editor. */
export async function previewTemplate(templateId: string, employeeId: string) {
  return run<{ body: string }>(async (t) => {
    const user = await requireUser();
    assert(isPeopleTeam(user), t("Only the People team creates documents from templates."));
    const db = await getDb();
    const tpl = await db.query.documentTemplates.findFirst({ where: eq(documentTemplates.id, templateId) });
    if (!tpl) throw new UserError(t("Template not found."));
    // Same rule as creating it: a preview with salary in it shows that person's pay.
    if (/\{\{\s*salary\./.test(tpl.body))
      assert((await payAccess(user)).canEdit(employeeId), t("This template includes salary. Only people with compensation access can create it."));
    const { vars } = await mergeFields(employeeId, {});
    return { data: { body: fill(tpl.body, vars) } };
  });
}
