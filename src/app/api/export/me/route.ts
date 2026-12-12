import { eq, or } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { getCurrentUser } from "@/lib/auth";

/** Anyone can download the data HR+ holds about them (right of access). */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first.", { status: 401 });
  const db = await getDb();
  const s = schema;
  const me = user.id;
  const [
    profile,
    leave,
    attendance,
    regularizations,
    expenses,
    payslips,
    salary,
    documents,
    signatures,
    tickets,
    goals,
    reviews,
    kudos,
    roster,
    swaps,
    assets,
    notifications,
    questions,
  ] = await Promise.all([
    db.select().from(s.employees).where(eq(s.employees.id, me)),
    db.select().from(s.leaveRequests).where(eq(s.leaveRequests.employeeId, me)),
    db.select().from(s.attendance).where(eq(s.attendance.employeeId, me)),
    db.select().from(s.regularizations).where(eq(s.regularizations.employeeId, me)),
    db.select().from(s.expenses).where(eq(s.expenses.employeeId, me)),
    db.select().from(s.payslips).where(eq(s.payslips.employeeId, me)),
    db.select().from(s.salaryStructures).where(eq(s.salaryStructures.employeeId, me)),
    db
      .select({ id: s.documents.id, title: s.documents.title, kind: s.documents.kind, fileName: s.documents.fileName, createdAt: s.documents.createdAt })
      .from(s.documents)
      .where(eq(s.documents.employeeId, me)),
    db
      .select({
        id: s.signatureRequests.id,
        documentId: s.signatureRequests.documentId,
        status: s.signatureRequests.status,
        signedName: s.signatureRequests.signedName,
        signedAt: s.signatureRequests.signedAt,
      })
      .from(s.signatureRequests)
      .where(eq(s.signatureRequests.signerId, me)),
    db.select().from(s.tickets).where(eq(s.tickets.requesterId, me)),
    db.select().from(s.objectives).where(eq(s.objectives.ownerId, me)),
    db.select().from(s.reviews).where(eq(s.reviews.employeeId, me)),
    db
      .select()
      .from(s.kudos)
      .where(or(eq(s.kudos.fromId, me), eq(s.kudos.toId, me))),
    db.select().from(s.rosterEntries).where(eq(s.rosterEntries.employeeId, me)),
    db
      .select()
      .from(s.shiftSwaps)
      .where(or(eq(s.shiftSwaps.requesterId, me), eq(s.shiftSwaps.withId, me))),
    db.select().from(s.assets).where(eq(s.assets.assignedTo, me)),
    db.select().from(s.notifications).where(eq(s.notifications.employeeId, me)),
    db
      .select({ question: s.assistantLog.question, page: s.assistantLog.page, createdAt: s.assistantLog.createdAt })
      .from(s.assistantLog)
      .where(eq(s.assistantLog.employeeId, me)),
  ]);
  const { passwordHash: _p, inviteToken: _i, inviteExpiresAt: _e, ...self } = profile[0]!;
  const body = {
    exportedAt: new Date().toISOString(),
    profile: self,
    leave,
    attendance,
    regularizations,
    expenses,
    payslips,
    salary,
    documents,
    signatures,
    tickets,
    goals,
    reviews,
    kudos,
    roster,
    swaps,
    assets,
    notifications,
    assistantQuestions: questions,
  };
  return new Response(JSON.stringify(body, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="my-hrplus-data-${new Date().toISOString().slice(0, 10)}.json"`,
      "cache-control": "private, no-store",
    },
  });
}
