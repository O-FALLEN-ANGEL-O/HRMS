import "server-only";
import { eq } from "drizzle-orm";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { schema, type Db } from "@/db/client";
import { safeJson } from "./utils";
import { callSignal } from "./deadline";

/**
 * Company events sent to Slack, Microsoft Teams or any HTTPS endpoint. Generic
 * endpoints get JSON signed with HMAC-SHA256 in the X-HRPlus-Signature header
 * (hex of `${timestamp}.${body}`), plus X-HRPlus-Timestamp.
 */

/** Audit actions worth announcing, with the line chat apps show. */
export const EVENTS: Record<string, string> = {
  "employee.create": "New joiner added",
  "employee.offboard": "Someone is leaving",
  "leave.apply": "Leave requested",
  "leave.approved": "Leave approved",
  "leave.rejected": "Leave declined",
  "expense.approved": "Expense approved",
  "expense.rejected": "Expense declined",
  "payroll.run": "Payroll draft created",
  "payroll.finalize": "Payroll finalised",
  "document.sign": "Document signed",
  "roster.publish": "Roster published",
  "candidate.move": "Candidate moved",
};

async function hmac(secret: string, text: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function isSafeWebhookUrl(url: string) {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.username || u.password) return false;
    const h = u.hostname.toLowerCase();
    // No private, local or numeric-trick targets (SSRF): only real public host names or public IPv4.
    if (/^\[|:/.test(h)) return false; // IPv6 literals
    if (/^\d+$|^0x/i.test(h)) return false; // 2130706433, 0x7f000001
    if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|0\.)/.test(h)) return false;
    if (/(^|\.)(local|internal|localhost|lan|home|corp)$/.test(h) || !h.includes(".")) return false;
    return true;
  } catch {
    return false;
  }
}

export async function deliverWebhook(hook: typeof schema.webhooks.$inferSelect, event: string, text: string, data: unknown) {
  const at = Math.floor(Date.now() / 1000).toString();
  let body: string;
  const headers: Record<string, string> = { "content-type": "application/json", "user-agent": "HRPlus-Webhooks/1" };
  if (hook.kind === "slack") body = JSON.stringify({ text: `*HR+* · ${text}` });
  else if (hook.kind === "teams") body = JSON.stringify({ text: `**HR+** · ${text}` });
  else {
    body = JSON.stringify({ event, text, data, at: Number(at) });
    headers["x-hrplus-timestamp"] = at;
    headers["x-hrplus-signature"] = await hmac(hook.secret, `${at}.${body}`);
  }
  // No redirects: a public URL must not bounce the request somewhere private.
  const res = await fetch(hook.url, { method: "POST", headers, body, redirect: "manual", signal: callSignal(8000) });
  return res.status;
}

/** Sends an event to every matching webhook, after the response. Never throws. */
export async function emitEvent(db: Db, event: string, text: string, data: unknown) {
  if (!EVENTS[event]) return;
  const work = (async () => {
    const hooks = await db.select().from(schema.webhooks).where(eq(schema.webhooks.active, true));
    for (const h of hooks) {
      const events = safeJson<string[]>(h.events, []);
      if (events.length && !events.includes(event)) continue;
      let status: string;
      try {
        status = String(await deliverWebhook(h, event, text, data));
      } catch (e) {
        status = e instanceof Error ? e.message.slice(0, 60) : "error";
      }
      await db
        .update(schema.webhooks)
        .set({ lastStatus: `${new Date().toISOString().slice(0, 16)} ${status}` })
        .where(eq(schema.webhooks.id, h.id));
    }
  })().catch(() => {});
  try {
    (await getCloudflareContext({ async: true })).ctx.waitUntil(work);
  } catch {
    await work;
  }
}
