import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { getCurrentUser, isPeopleTeam } from "@/lib/auth";
import { payAccess } from "@/lib/pay-access";

/** Downloads an uploaded document, after the same access check as the document page. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first.", { status: 401 });
  const { id } = await params;
  const db = await getDb();
  const doc = await db.query.documents.findFirst({ where: eq(schema.documents.id, id) });
  if (!doc) return new Response("Not found", { status: 404 });
  const signer = await db.query.signatureRequests.findFirst({ where: eq(schema.signatureRequests.documentId, id) });
  const allowed =
    isPeopleTeam(user) ||
    doc.employeeId === user.id ||
    signer?.signerId === user.id ||
    (!doc.employeeId && doc.audience === "everyone") ||
    (doc.employeeId && user.reportCount > 0 && (await db.query.employees.findFirst({ where: eq(schema.employees.id, doc.employeeId) }))?.managerId === user.id);
  // Letters with salary in them follow the pay rule, not the document rule.
  const payOk = !doc.containsPay || !doc.employeeId || doc.employeeId === user.id || (await payAccess(user)).canSee(doc.employeeId);
  if (!allowed || !payOk) return new Response("Not found", { status: 404 });

  let body: Uint8Array;
  if (doc.body !== null) body = new TextEncoder().encode(doc.body);
  else {
    const rows = await db.select().from(schema.documentChunks).where(eq(schema.documentChunks.documentId, id)).orderBy(schema.documentChunks.idx);
    const parts = rows.map((r) => Uint8Array.from(atob(r.data), (c) => c.charCodeAt(0)));
    body = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
    let off = 0;
    for (const p of parts) {
      body.set(p, off);
      off += p.length;
    }
  }
  const inline = new URL(req.url).searchParams.get("inline") === "1";
  const name = (doc.fileName ?? `${doc.title}.txt`).replace(/["\r\n]/g, "");
  return new Response(body as BodyInit, {
    headers: {
      "content-type": doc.body !== null ? "text/plain; charset=utf-8" : (doc.mime ?? "application/octet-stream"),
      "content-disposition": `${inline ? "inline" : "attachment"}; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox",
      "cache-control": "private, no-store",
    },
  });
}
