import "server-only";
import { eq } from "drizzle-orm";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getEnv, schema, type Db } from "@/db/client";
import { OPERATOR } from "./legal";
import { newId } from "./utils";
import { callSignal } from "./deadline";

/**
 * Email. Every message goes into the company's outbox first; if a provider
 * (Resend) is configured it's delivered in the background, otherwise it stays
 * in the outbox marked "logged" so an admin can see what would have gone out.
 */

export type Email = { to: string; subject: string; text: string; kind: string; action?: { label: string; url: string } };

export const appUrl = (path = "") => `${OPERATOR.appUrl}${path}`;

function html(e: Email) {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const paras = e.text
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px;line-height:1.55">${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
  const button = e.action
    ? `<p style="margin:22px 0"><a href="${esc(e.action.url)}" style="background:#18203a;color:#fff;text-decoration:none;padding:11px 18px;border-radius:8px;font-weight:600;display:inline-block">${esc(e.action.label)}</a></p><p style="font-size:12px;color:#7c859c">Or paste this link: ${esc(e.action.url)}</p>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#f5f6f9;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#18203a"><div style="max-width:520px;margin:0 auto;padding:28px 20px"><p style="font-weight:800;font-size:18px;margin:0 0 18px">HR+</p><div style="background:#fff;border:1px solid #e1e4eb;border-radius:14px;padding:24px">${paras}${button}</div><p style="font-size:12px;color:#7c859c;margin-top:16px">You get this because your company uses HR+. Manage email alerts in HR+ under My profile.</p></div></body></html>`;
}

async function deliver(db: Db, id: string, e: Email) {
  const env = await getEnv();
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    await db.update(schema.emailOutbox).set({ status: "logged" }).where(eq(schema.emailOutbox.id, id));
    return;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        reply_to: OPERATOR.email,
        to: [e.to],
        subject: e.subject,
        text: e.text + (e.action ? `\n\n${e.action.label}: ${e.action.url}` : ""),
        html: html(e),
      }),
    });
    if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`);
    await db.update(schema.emailOutbox).set({ status: "sent", sentAt: new Date().toISOString() }).where(eq(schema.emailOutbox.id, id));
  } catch (err) {
    await db
      .update(schema.emailOutbox)
      .set({ status: "failed", error: err instanceof Error ? err.message : String(err) })
      .where(eq(schema.emailOutbox.id, id));
  }
}

/** Queues an email and sends it after the response, so pages never wait on the provider. */
export async function sendEmail(db: Db, e: Email) {
  const id = newId("em");
  const body = e.text + (e.action ? `\n\n${e.action.label}: ${e.action.url}` : "");
  await db.insert(schema.emailOutbox).values({ id, to: e.to.toLowerCase(), subject: e.subject.slice(0, 200), body, kind: e.kind });
  const work = deliver(db, id, e);
  try {
    (await getCloudflareContext({ async: true })).ctx.waitUntil(work);
  } catch {
    await work;
  }
}

export async function emailConfigured() {
  const env = await getEnv();
  return !!(env.RESEND_API_KEY && env.EMAIL_FROM);
}

/** Sends one email straight through Resend, without a company outbox (public contact form). False if email isn't set up. */
export async function sendDirect(e: { to: string; subject: string; text: string; replyTo?: string }): Promise<boolean> {
  const env = await getEnv();
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) return false;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [e.to], reply_to: e.replyTo ?? OPERATOR.email, subject: e.subject.slice(0, 200), text: e.text }),
    signal: callSignal(10_000),
  }).catch(() => null);
  return !!res?.ok;
}
