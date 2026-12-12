"use server";

import { and, eq, max } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { requireUser } from "@/lib/auth";
import { run } from "@/lib/action";
import { notify } from "@/lib/queries";
import { gatherFacts } from "@/lib/assistant/context";
import { suggestionsFor } from "@/lib/assistant/intents";
import { newId } from "@/lib/utils";

/** What Pip says when it pops up: a greeting, a few nudges about things waiting, and suggested questions. */
export async function assistantIntro(page: string | null) {
  return run(async (t) => {
    const user = await requireUser();
    const { persona, nudges } = await gatherFacts(user);
    return {
      data: {
        persona,
        nudges: nudges.map((n) => ({ label: t(n.label), href: n.href })),
        suggestions: suggestionsFor(persona, page).map((s) => t(s)),
      },
    };
  });
}

export async function rateAnswer(logId: string, rating: 1 | -1) {
  return run(async () => {
    const user = await requireUser();
    z.string().max(40).parse(logId);
    const db = await getDb();
    await db
      .update(schema.assistantLog)
      .set({ rating: rating === 1 ? 1 : -1 })
      .where(and(eq(schema.assistantLog.id, logId), eq(schema.assistantLog.employeeId, user.id)));
  });
}

const Handoff = z.object({
  transcript: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(3000) }))
    .min(1)
    .max(30),
  private: z.boolean(),
});

/** Turns the conversation into a helpdesk ticket for the People team. */
export async function handoffToPerson(input: z.input<typeof Handoff>) {
  return run(async (t) => {
    const user = await requireUser();
    const v = Handoff.parse(input);
    const db = await getDb();
    const firstQuestion = v.transcript.find((m) => m.role === "user")!.content;
    const subject = v.private ? t("Confidential: please contact me") : firstQuestion.slice(0, 80);
    const description = v.transcript.map((m) => `${m.role === "user" ? user.name : "Pip"}: ${m.content}`).join("\n\n");
    const [{ n }] = await db.select({ n: max(schema.tickets.number) }).from(schema.tickets);
    const number = (n ?? 1040) + 1;
    const id = newId("tkt");
    await db.insert(schema.tickets).values({
      id,
      number,
      requesterId: user.id,
      subject,
      description,
      category: "HR",
      priority: v.private ? "high" : "medium",
      triagedBy: "rules",
    });
    const handlers = await db.select({ id: schema.employees.id }).from(schema.employees).where(eq(schema.employees.role, "hr"));
    const admins = handlers.length ? handlers : await db.select({ id: schema.employees.id }).from(schema.employees).where(eq(schema.employees.role, "admin"));
    for (const h of admins)
      if (h.id !== user.id)
        await notify(
          h.id,
          v.private ? "Confidential request #{number} from {name}" : "{name} asked for help: #{number}",
          { number, name: user.name },
          `/helpdesk/${id}`,
        );
    return { message: t("Ticket #{number} sent to your People team.", { number }), data: { id, number } };
  });
}
