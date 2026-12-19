"use server";

import { purgeOrgConfig } from "@/lib/org";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { assert, isPeopleTeam, requireUser } from "@/lib/auth";
import { formObject, run, UserError } from "@/lib/action";
import { audit } from "@/lib/queries";
import { sha256Hex } from "@/lib/password";
import { deliverWebhook, isSafeWebhookUrl } from "@/lib/webhooks";
import { newId, randomToken } from "@/lib/utils";

async function admin(t: (s: string) => string) {
  const user = await requireUser();
  assert(user.role === "admin", t("Only admins can change integrations."));
  return user;
}

/* ---------------- Approval rules ---------------- */

export async function saveApprovalRules(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireUser();
    assert(isPeopleTeam(user), t("Only the People team can change approval rules."));
    const step = z.object({ who: z.enum(["skip", "people", "admin"]), over: z.number().min(0).max(1e9).nullable().optional() });
    const flows = z.object({ leave: z.array(step).max(4), expense: z.array(step).max(4) });
    let raw: unknown;
    try {
      raw = JSON.parse(String(formObject(fd).flows ?? "{}"));
    } catch {
      throw new UserError(t("Couldn't read those steps. Reload and try again."));
    }
    const v = flows.parse(raw);
    const db = await getDb();
    await db.update(schema.orgSettings).set({ approvalRules: JSON.stringify(v) });
    await purgeOrgConfig();
    await audit(user.id, "company.approval_rules", "company", "org", v);
    revalidatePath("/settings/integrations");
    return { message: t("Approval rules saved.") };
  });
}

/* ---------------- Webhooks ---------------- */

export async function addWebhook(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await admin(t);
    const v = z.object({ kind: z.enum(["slack", "teams", "generic"]), url: z.string().url().max(500) }).parse(formObject(fd));
    if (!isSafeWebhookUrl(v.url)) throw new UserError(t("Use a public HTTPS address."));
    const db = await getDb();
    const id = newId("wh");
    await db.insert(schema.webhooks).values({ id, kind: v.kind, url: v.url, secret: randomToken(24) });
    await audit(user.id, "integration.webhook_add", "webhook", id, { kind: v.kind });
    revalidatePath("/settings/integrations");
    return { message: t("Connected. Send a test to check it.") };
  });
}

export async function testWebhook(id: string) {
  return run(async (t) => {
    await admin(t);
    const db = await getDb();
    const h = await db.query.webhooks.findFirst({ where: eq(schema.webhooks.id, id) });
    if (!h) throw new UserError(t("Not found."));
    let status = "error";
    try {
      status = String(await deliverWebhook(h, "test", "Test message: HR+ is connected", { test: true }));
    } catch (e) {
      status = e instanceof Error ? e.message.slice(0, 60) : "error";
    }
    await db
      .update(schema.webhooks)
      .set({ lastStatus: `${new Date().toISOString().slice(0, 16)} ${status}` })
      .where(eq(schema.webhooks.id, id));
    revalidatePath("/settings/integrations");
    if (!/^2\d\d$/.test(status)) throw new UserError(t("The endpoint answered {status}. Check the address.", { status } as never));
    return { message: t("Test sent.") };
  });
}

export async function deleteWebhook(id: string) {
  return run(async (t) => {
    const user = await admin(t);
    const db = await getDb();
    await db.delete(schema.webhooks).where(eq(schema.webhooks.id, id));
    await audit(user.id, "integration.webhook_delete", "webhook", id);
    revalidatePath("/settings/integrations");
    return { message: t("Disconnected.") };
  });
}

/* ---------------- API keys ---------------- */

export async function createApiKey(_: unknown, fd: FormData) {
  return run<{ key: string }>(async (t) => {
    const user = await admin(t);
    const v = z.object({ name: z.string().trim().min(2, "Name the key.").max(60) }).parse(formObject(fd));
    const db = await getDb();
    const secret = `hrp_${user.orgId}_${randomToken(28)}`;
    const id = newId("key");
    await db
      .insert(schema.apiKeys)
      .values({ id, name: v.name, prefix: secret.slice(0, 14), hash: await sha256Hex(new TextEncoder().encode(secret)), createdBy: user.id });
    await audit(user.id, "integration.api_key_create", "api_key", id, { name: v.name });
    revalidatePath("/settings/integrations");
    return { message: t("Key created. Copy it now; it won't be shown again."), data: { key: secret } };
  });
}

export async function revokeApiKey(id: string) {
  return run(async (t) => {
    const user = await admin(t);
    const db = await getDb();
    await db.update(schema.apiKeys).set({ revokedAt: new Date().toISOString() }).where(eq(schema.apiKeys.id, id));
    await audit(user.id, "integration.api_key_revoke", "api_key", id);
    revalidatePath("/settings/integrations");
    return { message: t("Key revoked.") };
  });
}
