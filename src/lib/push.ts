import "server-only";
import { eq } from "drizzle-orm";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { schema, type Db } from "@/db/client";
import { appSecret } from "@/db/control";
import { generateVapidKeys, sendPush, type VapidKeys } from "./webpush";

let keys: Promise<VapidKeys> | null = null;

/** The app's VAPID key pair, generated once and kept in the control database. */
export function vapidKeys() {
  keys ??= appSecret("vapid", async () => JSON.stringify(await generateVapidKeys()))
    .then((v) => JSON.parse(v) as VapidKeys)
    .catch((e) => {
      keys = null;
      throw e;
    });
  return keys;
}

/** Pushes a notification to every device this person has turned push on for. Runs after the response. */
export async function pushTo(db: Db, employeeId: string, message: { title: string; body?: string; url?: string; tag?: string }) {
  const work = (async () => {
    const subs = await db.select().from(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.employeeId, employeeId));
    if (!subs.length) return;
    const k = await vapidKeys();
    for (const s of subs) {
      try {
        const status = await sendPush(s, message, k);
        // Gone: the browser unsubscribed or the app was removed.
        if (status === 404 || status === 410) await db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.id, s.id));
      } catch (err) {
        console.warn("[push] failed", err instanceof Error ? err.message : err);
      }
    }
  })();
  try {
    (await getCloudflareContext({ async: true })).ctx.waitUntil(work);
  } catch {
    await work;
  }
}
