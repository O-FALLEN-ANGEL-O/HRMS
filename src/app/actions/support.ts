"use server";

import { revalidatePath } from "next/cache";
import { eq, max } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { assert, canManageAssets, isPeopleTeam, requireUser } from "@/lib/auth";
import { formObject, run, UserError } from "@/lib/action";
import { askAssistant, triageTicket } from "@/lib/ai";
import { audit, leaveBalances, notify } from "@/lib/queries";
import { newId } from "@/lib/utils";
import { currencyOf, getFmt, getOrg, todayFor } from "@/lib/org";
import { getLang } from "@/lib/i18n/server";
import { LANGUAGES } from "@/lib/i18n/core";
import { country as countryInfo } from "@/lib/countries";

const { assets, tickets, ticketComments, employees, surveyResponses, surveys, policies } = schema;

/* ---------------- Assets ---------------- */

const assetSchema = z.object({
  name: z.string().min(2, "Name the item.").max(80),
  category: z.enum(["laptop", "monitor", "phone", "accessory", "furniture", "vehicle", "tool", "uniform"]),
  serial: z.string().max(60).optional(),
  officeId: z.string().optional(),
  cost: z.coerce.number().min(0).max(100_000_000),
});

export async function addAsset(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireUser();
    assert(canManageAssets(user), t("Only HR and admins manage assets."));
    const v = assetSchema.parse(formObject(fd));
    const db = await getDb();
    const org = await getOrg();
    const office = (v.officeId && org.officeById.get(v.officeId)) || user.office;
    const count = await db.$count(assets);
    const prefix = org.name.replace(/[^A-Za-z]/g, "").slice(0, 2).toUpperCase() || "AS";
    const tag = `${prefix}-${1001 + count}`;
    await db.insert(assets).values({
      id: newId("ast"),
      tag,
      ...v,
      officeId: office?.id ?? null,
      currency: office && "currency" in office ? office.currency : await currencyOf(user),
      serial: v.serial || null,
    });
    revalidatePath("/assets");
    return { message: t("Added {name} as {tag}.", { name: v.name, tag }) };
  });
}

export async function assignAsset(id: string, employeeId: string | null) {
  return run(async (t) => {
    const user = await requireUser();
    assert(canManageAssets(user), t("Only HR and admins manage assets."));
    const db = await getDb();
    const a = await db.query.assets.findFirst({ where: eq(assets.id, id) });
    if (!a) throw new UserError(t("Asset not found."));
    if (employeeId) {
      if (a.status === "retired") throw new UserError(t("Retired assets can't be assigned."));
      const emp = await db.query.employees.findFirst({ where: eq(employees.id, employeeId) });
      if (!emp) throw new UserError(t("Choose someone to assign it to."));
      await db.update(assets).set({ status: "assigned", assignedTo: employeeId, assignedOn: await todayFor(user) }).where(eq(assets.id, id));
      await notify(employeeId, "{name} ({tag}) is assigned to you", { name: a.name, tag: a.tag }, "/assets");
      await audit(user.id, "asset.assign", "asset", id, { to: employeeId });
      revalidatePath("/assets");
      return { message: t("{tag} assigned to {name}.", { tag: a.tag, name: emp.name.split(" ")[0]! }) };
    }
    await db.update(assets).set({ status: "available", assignedTo: null, assignedOn: null }).where(eq(assets.id, id));
    await audit(user.id, "asset.return", "asset", id);
    revalidatePath("/assets");
    return { message: t("{tag} returned to inventory.", { tag: a.tag }) };
  });
}

export async function setAssetStatus(id: string, status: "available" | "repair" | "retired") {
  return run(async (t) => {
    const user = await requireUser();
    assert(canManageAssets(user), t("Only HR and admins manage assets."));
    const db = await getDb();
    await db
      .update(assets)
      .set({ status: z.enum(["available", "repair", "retired"]).parse(status), assignedTo: null, assignedOn: null })
      .where(eq(assets.id, id));
    revalidatePath("/assets");
    return { message: status === "repair" ? t("Sent for repair.") : status === "retired" ? t("Retired.") : t("Back in inventory.") };
  });
}

/* ---------------- Helpdesk ---------------- */

const ticketSchema = z.object({
  subject: z.string().min(4, "Add a short subject.").max(120),
  description: z.string().min(10, "Describe the problem in a sentence or two.").max(3000),
});

export async function createTicket(_: unknown, fd: FormData) {
  return run(async (tr) => {
    const user = await requireUser();
    const v = ticketSchema.parse(formObject(fd));
    const db = await getDb();
    const triage = await triageTicket(v.subject, v.description);
    const [{ n }] = await db.select({ n: max(tickets.number) }).from(tickets);
    const number = (n ?? 1040) + 1;
    const id = newId("tkt");
    await db.insert(tickets).values({ id, number, requesterId: user.id, ...v, category: triage.category, priority: triage.priority, triagedBy: triage.source });
    // Route to whoever handles that category.
    const handlerRole = triage.category === "IT" || triage.category === "Facilities" ? "admin" : "hr";
    const handlers = await db.select({ id: employees.id }).from(employees).where(eq(employees.role, handlerRole));
    for (const h of handlers)
      await notify(h.id, "New {priority}-priority {category} ticket #{number}: {subject}", { priority: triage.priority, category: triage.category, number, subject: v.subject }, `/helpdesk/${id}`);
    revalidatePath("/helpdesk");
    return {
      message:
        tr("Ticket #{number} raised as {category}, {priority} priority.", { number, category: tr(triage.category), priority: tr(triage.priority) }) +
        (triage.source === "ai" ? ` ${tr("(sorted by AI)")}` : ""),
      data: { id },
    };
  });
}

export async function commentOnTicket(_: unknown, fd: FormData) {
  return run(async () => {
    const user = await requireUser();
    const v = z.object({ ticketId: z.string(), body: z.string().min(1, "Write a reply.").max(3000) }).parse(formObject(fd));
    const db = await getDb();
    const t = await db.query.tickets.findFirst({ where: eq(tickets.id, v.ticketId) });
    if (!t) throw new UserError("Ticket not found.");
    assert(t.requesterId === user.id || isPeopleTeam(user) || t.assigneeId === user.id, "You can't reply to this ticket.");
    await db.insert(ticketComments).values({ id: newId("tc"), ticketId: t.id, authorId: user.id, body: v.body });
    await db
      .update(tickets)
      .set({ updatedAt: new Date().toISOString(), status: t.status === "open" && user.id !== t.requesterId ? "in_progress" : t.status })
      .where(eq(tickets.id, t.id));
    const to = user.id === t.requesterId ? t.assigneeId : t.requesterId;
    if (to) await notify(to, "New reply on #{number}: {subject}", { number: t.number, subject: t.subject }, `/helpdesk/${t.id}`);
    revalidatePath(`/helpdesk/${t.id}`);
    return { message: "Reply sent." };
  });
}

export async function updateTicket(
  id: string,
  patch: {
    status?: "open" | "in_progress" | "resolved";
    assigneeId?: string | null;
    priority?: "low" | "medium" | "high";
    category?: "IT" | "HR" | "Payroll" | "Facilities" | "General";
  },
) {
  return run(async () => {
    const user = await requireUser();
    const db = await getDb();
    const t = await db.query.tickets.findFirst({ where: eq(tickets.id, id) });
    if (!t) throw new UserError("Ticket not found.");
    const requesterClosing = t.requesterId === user.id && patch.status === "resolved" && Object.keys(patch).length === 1;
    assert(isPeopleTeam(user) || t.assigneeId === user.id || requesterClosing, "Only the helpdesk team can change this.");
    const v = z
      .object({
        status: z.enum(["open", "in_progress", "resolved"]).optional(),
        assigneeId: z.string().nullable().optional(),
        priority: z.enum(["low", "medium", "high"]).optional(),
        category: z.enum(["IT", "HR", "Payroll", "Facilities", "General"]).optional(),
      })
      .parse(patch);
    await db
      .update(tickets)
      .set({ ...v, ...(v.category || v.priority ? { triagedBy: "person" as const } : {}), updatedAt: new Date().toISOString() })
      .where(eq(tickets.id, id));
    if (v.status === "resolved" && t.requesterId !== user.id) await notify(t.requesterId, "#{number} was resolved", { number: t.number }, `/helpdesk/${id}`);
    if (v.assigneeId) await notify(v.assigneeId, "#{number} was assigned to you", { number: t.number }, `/helpdesk/${id}`);
    revalidatePath(`/helpdesk/${id}`);
    revalidatePath("/helpdesk");
    return { message: v.status === "resolved" ? "Marked resolved." : "Ticket updated." };
  });
}

/* ---------------- HR assistant ---------------- */

export async function ask(question: string, history: { role: "user" | "assistant"; content: string }[]) {
  return run(async () => {
    const user = await requireUser();
    const q = z.string().min(2).max(500).parse(question.trim());
    const h = z
      .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(2000) }))
      .max(12)
      .parse(history);
    const db = await getDb();
    const today = await todayFor(user);
    const [pols, balances, manager, org, lang] = await Promise.all([
      db.select().from(policies),
      leaveBalances(user.id, today.slice(0, 4), user.office?.country),
      user.managerId ? db.query.employees.findFirst({ where: eq(employees.id, user.managerId) }) : null,
      getOrg(),
      getLang(),
    ]);
    const country = countryInfo(user.office?.country ?? org.country);
    const context = [
      `Name: ${user.name}. Role: ${user.title}, ${user.departmentName ?? ""}. Office: ${user.office?.name ?? "—"}, ${country.name}. Currency: ${user.office?.currency ?? org.currency}. Joined ${user.joinedOn}. Employment: ${user.employmentType.replace("_", "-")}.`,
      manager ? `Manager: ${manager.name}.` : "",
      `Leave left this year: ${balances
        .filter((b) => b.paid && b.annualQuota > 0)
        .map((b) => `${b.name} ${b.remaining} of ${b.annualQuota}`)
        .join(", ")}.`,
      `Today is ${today}.`,
    ].join(" ");
    const res = await askAssistant({
      question: q,
      history: h,
      policies: pols,
      context,
      company: org.name,
      language: LANGUAGES.find((l) => l.code === lang)?.name ?? "English",
    });
    return { data: res };
  });
}

/* ---------------- Surveys ---------------- */

export async function answerSurvey(surveyId: string, score: number, comment: string) {
  return run(async () => {
    const user = await requireUser();
    const db = await getDb();
    const s = await db.query.surveys.findFirst({ where: eq(surveys.id, surveyId) });
    if (!s || s.status !== "open") throw new UserError("This survey is closed.");
    const max = s.kind === "enps" ? 10 : 5;
    const v = z
      .object({
        score: z
          .number()
          .int()
          .min(s.kind === "enps" ? 0 : 1)
          .max(max),
        comment: z.string().max(500),
      })
      .parse({ score, comment });
    const existing = await db.query.surveyResponses.findFirst({ where: (r, { and, eq }) => and(eq(r.surveyId, surveyId), eq(r.employeeId, user.id)) });
    if (existing)
      await db
        .update(surveyResponses)
        .set({ score: v.score, comment: v.comment || null })
        .where(eq(surveyResponses.id, existing.id));
    else await db.insert(surveyResponses).values({ id: newId("sr"), surveyId, employeeId: user.id, score: v.score, comment: v.comment || null });
    revalidatePath("/surveys");
    return { message: existing ? "Answer updated." : "Thanks — your answer is anonymous in results." };
  });
}

export async function createSurvey(_: unknown, fd: FormData) {
  return run(async () => {
    const user = await requireUser();
    assert(isPeopleTeam(user), "Only the People team can launch surveys.");
    const v = z.object({ title: z.string().min(3).max(80), question: z.string().min(8).max(200), kind: z.enum(["enps", "pulse"]) }).parse(formObject(fd));
    const db = await getDb();
    await db.insert(surveys).values({ id: newId("srv"), ...v });
    revalidatePath("/surveys");
    return { message: "Survey launched to everyone." };
  });
}

export async function closeSurvey(id: string) {
  return run(async () => {
    const user = await requireUser();
    assert(isPeopleTeam(user), "Only the People team can close surveys.");
    const db = await getDb();
    await db.update(surveys).set({ status: "closed" }).where(eq(surveys.id, id));
    revalidatePath("/surveys");
    return { message: "Survey closed." };
  });
}
