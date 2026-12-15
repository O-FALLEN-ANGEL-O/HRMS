"use server";

import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { assert, isPeopleTeam, requireUser } from "@/lib/auth";
import { dateStr, formObject, run, UserError } from "@/lib/action";
import { audit, notify } from "@/lib/queries";
import { newTotpSecret, otpauthUrl, verifyTotp } from "@/lib/totp";
import { newId, randomToken, safeJson } from "@/lib/utils";

const { employees, profileChanges } = schema;

export async function setEmailAlerts(on: boolean) {
  return run(async (t) => {
    const user = await requireUser();
    const db = await getDb();
    await db.update(employees).set({ emailAlerts: on }).where(eq(employees.id, user.id));
    revalidatePath("/account");
    return { message: on ? t("Email alerts on.") : t("Email alerts off. You'll still see them in HR+.") };
  });
}

/* ---------------- Stand-in approver ---------------- */

export async function setDelegate(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireUser();
    const v = z.object({ delegateId: z.string().optional(), until: dateStr.optional().or(z.literal("")) }).parse(formObject(fd));
    const db = await getDb();
    if (!v.delegateId) {
      await db.update(employees).set({ delegateId: null, delegateUntil: null }).where(eq(employees.id, user.id));
      revalidatePath("/account");
      return { message: t("You're approving your own team's requests again.") };
    }
    assert(v.until, t("Pick the last day you're away."));
    assert(v.delegateId !== user.id, t("Pick someone else."));
    const d = await db.query.employees.findFirst({ where: and(eq(employees.id, v.delegateId), ne(employees.status, "exited")) });
    if (!d) throw new UserError(t("That person isn't available."));
    await db.update(employees).set({ delegateId: d.id, delegateUntil: v.until }).where(eq(employees.id, user.id));
    await notify(d.id, "{name} asked you to approve their team's requests until {date}", { name: user.name.split(" ")[0]!, date: v.until! }, "/approvals");
    await audit(user.id, "approvals.delegate", "employee", d.id, { until: v.until });
    revalidatePath("/account");
    return { message: t("{name} approves for you until {date}.", { name: d.name.split(" ")[0]!, date: v.until! }) };
  });
}

/* ---------------- Two-factor sign-in ---------------- */

/** Starts setup: stores a new secret (not yet active) and returns what the authenticator app needs. */
export async function startTotp() {
  return run<{ secret: string; url: string }>(async () => {
    const user = await requireUser();
    const db = await getDb();
    const secret = newTotpSecret();
    await db.update(employees).set({ totpSecret: secret, totpEnabled: false }).where(eq(employees.id, user.id));
    return { data: { secret, url: otpauthUrl(secret, user.email) } };
  });
}

export async function confirmTotp(code: string) {
  return run(async (t) => {
    const user = await requireUser();
    const db = await getDb();
    const me = await db.query.employees.findFirst({ where: eq(employees.id, user.id) });
    if (!me?.totpSecret || !(await verifyTotp(me.totpSecret, code)))
      throw new UserError(t("That code didn't match. Check your phone's time and try the newest code."));
    await db.update(employees).set({ totpEnabled: true }).where(eq(employees.id, user.id));
    await audit(user.id, "security.totp_on", "employee", user.id);
    revalidatePath("/account");
    return { message: t("Two-step sign-in is on.") };
  });
}

export async function disableTotp(code: string) {
  return run(async (t) => {
    const user = await requireUser();
    const db = await getDb();
    const me = await db.query.employees.findFirst({ where: eq(employees.id, user.id) });
    if (!me?.totpEnabled || !me.totpSecret || !(await verifyTotp(me.totpSecret, code)))
      throw new UserError(t("Enter a current code from your authenticator app to turn this off."));
    await db.update(employees).set({ totpEnabled: false, totpSecret: null }).where(eq(employees.id, user.id));
    await audit(user.id, "security.totp_off", "employee", user.id);
    revalidatePath("/account");
    return { message: t("Two-step sign-in is off.") };
  });
}

/** Admins can reset someone's two-step sign-in if they lose their phone. */
export async function resetTotpFor(employeeId: string) {
  return run(async (t) => {
    const user = await requireUser();
    assert(user.role === "admin", t("Only admins can do this."));
    // Your own two-step sign-in is turned off from your account page, with a code.
    if (employeeId === user.id) throw new UserError(t("Turn off your own two-step sign-in from your account page."));
    const db = await getDb();
    const emp = await db.query.employees.findFirst({ where: eq(employees.id, employeeId) });
    if (!emp || emp.status === "exited") throw new UserError(t("Employee not found."));
    if (!emp.totpEnabled) throw new UserError(t("Two-step sign-in is already off for them."));
    await db.update(employees).set({ totpEnabled: false, totpSecret: null }).where(eq(employees.id, employeeId));
    await db.delete(schema.sessions).where(eq(schema.sessions.employeeId, employeeId));
    await audit(user.id, "security.totp_reset", "employee", employeeId);
    // Always email them, so a reset they didn't ask for doesn't go unnoticed.
    await notify(employeeId, "{name} reset your two-step sign-in. Set it up again from your account page.", { name: user.name }, "/account", {
      forceEmail: true,
    });
    revalidatePath(`/people/${employeeId}`);
    return { message: t("Two-step sign-in reset. They can sign in with their password and set it up again.") };
  });
}

/* ---------------- Calendar feed ---------------- */

export async function calendarLink(rotate = false) {
  return run<{ url: string }>(async () => {
    const user = await requireUser();
    const db = await getDb();
    let token = user.calendarToken;
    if (!token || rotate) {
      token = randomToken(20);
      await db.update(employees).set({ calendarToken: token }).where(eq(employees.id, user.id));
    }
    return { data: { url: `/api/calendar/${user.orgId}.${token}.ics` } };
  });
}

/* ---------------- My details ---------------- */

const DIRECT = ["phone", "personalEmail", "address", "emergencyName", "emergencyPhone"] as const;
const REVIEWED = ["bankName", "bankAccount", "bankCode", "statutoryIds"] as const;

const detailsSchema = z.object({
  phone: z.string().trim().max(30).optional(),
  personalEmail: z.email("Enter a valid personal email.").or(z.literal("")).optional(),
  address: z.string().trim().max(300).optional(),
  emergencyName: z.string().trim().max(80).optional(),
  emergencyPhone: z.string().trim().max(30).optional(),
  bankName: z.string().trim().max(80).optional(),
  bankAccount: z
    .string()
    .trim()
    .max(40)
    .regex(/^[A-Za-z0-9 -]*$/, "Use letters and numbers only.")
    .optional(),
  bankCode: z
    .string()
    .trim()
    .max(20)
    .regex(/^[A-Za-z0-9 -]*$/, "Use letters and numbers only.")
    .optional(),
  uan: z.string().trim().max(20).optional(),
  pan: z.string().trim().max(20).optional(),
  taxId: z.string().trim().max(30).optional(),
});

/**
 * Contact details change straight away. Bank and tax details go to the People
 * team for approval first, because they decide where pay goes.
 */
export async function saveMyDetails(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireUser();
    const v = detailsSchema.parse(formObject(fd));
    const db = await getDb();
    const me = (await db.query.employees.findFirst({ where: eq(employees.id, user.id) }))!;
    const direct: Partial<typeof employees.$inferInsert> = {};
    for (const k of DIRECT) if (v[k] !== undefined && (v[k] || null) !== me[k]) direct[k] = v[k] || null;
    if (Object.keys(direct).length) await db.update(employees).set(direct).where(eq(employees.id, user.id));

    const ids = { ...safeJson<Record<string, string>>(me.statutoryIds, {}) };
    for (const k of ["uan", "pan", "taxId"] as const) if (v[k] !== undefined) ids[k] = v[k]!;
    const proposed: Record<string, string | null> = {
      bankName: v.bankName ?? me.bankName,
      bankAccount: v.bankAccount ?? me.bankAccount,
      bankCode: v.bankCode ?? me.bankCode,
      statutoryIds: JSON.stringify(ids),
    };
    const changed = Object.fromEntries(
      REVIEWED.filter((k) => (proposed[k] || null) !== (me[k] || null) && !(k === "statutoryIds" && proposed[k] === "{}" && !me[k])).map((k) => [
        k,
        proposed[k] || null,
      ]),
    );
    if (Object.keys(changed).length) {
      await db
        .update(profileChanges)
        .set({ status: "rejected", decidedAt: new Date().toISOString() })
        .where(and(eq(profileChanges.employeeId, user.id), eq(profileChanges.status, "pending")));
      await db.insert(profileChanges).values({ id: newId("pc"), employeeId: user.id, changes: JSON.stringify(changed) });
      const team = await db
        .select({ id: employees.id })
        .from(employees)
        .where(and(eq(employees.role, "hr"), ne(employees.status, "exited")));
      const admins = team.length ? team : await db.select({ id: employees.id }).from(employees).where(eq(employees.role, "admin"));
      for (const p of admins)
        if (p.id !== user.id) await notify(p.id, "{name} updated their bank or tax details for review", { name: user.name }, "/approvals");
    }
    revalidatePath("/account");
    revalidatePath(`/people/${user.id}`);
    return {
      message: Object.keys(changed).length
        ? t("Saved. Bank and tax changes go to the People team for approval before they're used.")
        : t("Your details are saved."),
    };
  });
}

export async function decideProfileChange(id: string, decision: "approved" | "rejected") {
  return run(async (t) => {
    const user = await requireUser();
    assert(isPeopleTeam(user), t("Only the People team can approve this."));
    const db = await getDb();
    const r = await db.query.profileChanges.findFirst({ where: eq(profileChanges.id, id) });
    if (!r || r.status !== "pending") throw new UserError(t("This request was already handled."));
    assert(r.employeeId !== user.id, t("Someone else has to approve changes to your own bank details."));
    if (decision === "approved") await db.update(employees).set(JSON.parse(r.changes)).where(eq(employees.id, r.employeeId));
    await db.update(profileChanges).set({ status: decision, approverId: user.id, decidedAt: new Date().toISOString() }).where(eq(profileChanges.id, id));
    await notify(
      r.employeeId,
      decision === "approved" ? "Your new bank and tax details are approved" : "Your bank and tax detail change was declined; ask HR why",
      null,
      "/account",
    );
    await audit(user.id, `profile_change.${decision}`, "employee", r.employeeId);
    revalidatePath("/approvals");
    return { message: decision === "approved" ? t("Details updated.") : t("Change declined.") };
  });
}

/* ---------------- Push notifications ---------------- */

export async function pushPublicKey() {
  const { vapidKeys } = await import("@/lib/push");
  return (await vapidKeys()).publicKey;
}

const subSchema = z.object({ endpoint: z.string().url().max(1000), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }) });

export async function savePushSubscription(sub: unknown, userAgent: string) {
  return run(async (t) => {
    const user = await requireUser();
    const v = subSchema.parse(sub);
    if (!/^https:\/\//.test(v.endpoint)) throw new UserError(t("That push address isn't valid."));
    const db = await getDb();
    await db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.endpoint, v.endpoint));
    await db.insert(schema.pushSubscriptions).values({
      id: newId("push"),
      employeeId: user.id,
      endpoint: v.endpoint,
      p256dh: v.keys.p256dh,
      auth: v.keys.auth,
      userAgent: userAgent.slice(0, 200),
    });
    const { pushTo } = await import("@/lib/push");
    await pushTo(db, user.id, { title: "HR+", body: t("Notifications are on for this device."), url: "/account" });
    return { message: t("Notifications are on for this device.") };
  });
}

export async function removePushSubscription(endpoint: string) {
  return run(async (t) => {
    const user = await requireUser();
    const db = await getDb();
    await db.delete(schema.pushSubscriptions).where(and(eq(schema.pushSubscriptions.endpoint, endpoint), eq(schema.pushSubscriptions.employeeId, user.id)));
    return { message: t("Notifications are off for this device.") };
  });
}
