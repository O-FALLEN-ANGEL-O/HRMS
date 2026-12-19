"use server";

import { throttle } from "@/lib/ratelimit";
import { revalidatePath } from "next/cache";
import { and, eq, gte } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { LETTER_KINDS } from "@/db/schema";
import { assert, isPeopleTeam, requireUser } from "@/lib/auth";
import { formObject, run, UserError } from "@/lib/action";
import { issue, LETTER_INFO } from "@/lib/letters";
import { payAccess } from "@/lib/pay-access";
import { audit, notify } from "@/lib/queries";
import { newId } from "@/lib/utils";

const schemaReq = z.object({
  kind: z.enum(LETTER_KINDS),
  addressedTo: z.string().trim().max(160).optional(),
  purpose: z.string().trim().min(4, "Say what it's for.").max(400),
});

function refresh() {
  revalidatePath("/letters");
  revalidatePath("/documents");
  revalidatePath("/approvals");
}

export async function requestLetter(_: unknown, fd: FormData) {
  return run<{ documentId?: string }>(async (t) => {
    const user = await requireUser();
    await throttle("slow", "requestLetter", user.id);
    const v = schemaReq.parse(formObject(fd));
    const db = await getDb();
    // Ten a day is plenty; stops accidental loops.
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const recent = await db
      .select({ id: schema.letterRequests.id })
      .from(schema.letterRequests)
      .where(and(eq(schema.letterRequests.employeeId, user.id), gte(schema.letterRequests.createdAt, since)));
    if (recent.length >= 10) throw new UserError(t("That's a lot of letters for one day. Try again tomorrow, or ask HR."));
    const id = newId("ltr");
    await db.insert(schema.letterRequests).values({ id, employeeId: user.id, kind: v.kind, addressedTo: v.addressedTo || null, purpose: v.purpose });
    await audit(user.id, "letter.request", "letter", id, { kind: v.kind });
    if (LETTER_INFO[v.kind].instant) {
      const documentId = await issue(id, { id: user.id, name: "People team", title: "Human Resources" });
      refresh();
      return { message: t("Your letter is ready."), data: { documentId } };
    }
    const hr = await db
      .select({ id: schema.employees.id, role: schema.employees.role, compAccess: schema.employees.compAccess })
      .from(schema.employees)
      .where(eq(schema.employees.status, "active"));
    for (const h of hr.filter(
      (h) => h.id !== user.id && (LETTER_INFO[v.kind].pay ? h.role === "admin" || (h.role === "hr" && h.compAccess) : h.role === "admin" || h.role === "hr"),
    ))
      await notify(h.id, "{name} asked for a {kind}", { name: user.name, kind: LETTER_INFO[v.kind].label.toLowerCase() }, "/letters");
    refresh();
    return { message: t("Sent to HR. You'll be told when it's ready.") };
  });
}

export async function decideLetter(id: string, decision: "issue" | "reject", note?: string) {
  return run(async (t) => {
    const user = await requireUser();
    assert(isPeopleTeam(user), t("Only the People team issues letters."));
    const db = await getDb();
    const req = await db.query.letterRequests.findFirst({ where: eq(schema.letterRequests.id, id) });
    if (!req || req.status !== "pending") throw new UserError(t("This request was already handled."));
    if (req.employeeId === user.id) throw new UserError(t("Ask a colleague to issue your own letter."));
    if (LETTER_INFO[req.kind].pay) assert((await payAccess(user)).canEdit(req.employeeId), t("Salary letters need compensation access."));
    if (decision === "reject") {
      if (!note || note.trim().length < 4) throw new UserError(t("Say why, so they know what to do next."));
      await db
        .update(schema.letterRequests)
        .set({ status: "rejected", note: note.slice(0, 300), decidedBy: user.id, decidedAt: new Date().toISOString() })
        .where(eq(schema.letterRequests.id, id));
      await notify(req.employeeId, "Your {kind} request was declined", { kind: LETTER_INFO[req.kind].label.toLowerCase() }, "/letters");
      await audit(user.id, "letter.reject", "letter", id);
      refresh();
      return { message: t("Declined.") };
    }
    const docId = await issue(id, { id: user.id, name: user.name, title: user.title });
    await notify(req.employeeId, "Your {kind} is ready", { kind: LETTER_INFO[req.kind].label.toLowerCase() }, `/documents/${docId}`, {
      sensitive: LETTER_INFO[req.kind].pay,
    });
    await audit(user.id, "letter.issue", "letter", id);
    refresh();
    return { message: t("Issued and sent.") };
  });
}

export async function cancelLetter(id: string) {
  return run(async (t) => {
    const user = await requireUser();
    const db = await getDb();
    const req = await db.query.letterRequests.findFirst({ where: eq(schema.letterRequests.id, id) });
    if (!req || req.employeeId !== user.id || req.status !== "pending") throw new UserError(t("Nothing to cancel."));
    await db.update(schema.letterRequests).set({ status: "cancelled" }).where(eq(schema.letterRequests.id, id));
    refresh();
    return { message: t("Cancelled.") };
  });
}
