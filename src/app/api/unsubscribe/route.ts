import { getEnv } from "@/db/client";
import { emailForToken, ensureTables, optIn, optOut } from "@/lib/unsubscribe";

/**
 * Unsubscribe from HR+ tip emails. GET shows a confirm button, so link scanners
 * in mail systems can't unsubscribe anyone by opening the link. POST does it,
 * which is also what mail apps call for one-click unsubscribe (RFC 8058).
 */
const page = (title: string, body: string, status = 200) =>
  new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title} · HR+</title>
<style>body{font:16px/1.5 system-ui,sans-serif;margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f5f2;color:#1d1c1a}main{max-width:26rem;padding:2rem}h1{font-size:1.35rem;margin:0 0 .5rem}p{margin:.5rem 0;color:#55524c}button{font:inherit;padding:.6rem 1.1rem;border-radius:.6rem;border:0;background:#1d1c1a;color:#fff;cursor:pointer;min-height:44px}a{color:inherit}@media(prefers-color-scheme:dark){body{background:#151412;color:#eeeae3}p{color:#b3aea5}button{background:#eeeae3;color:#151412}}</style></head><body><main>${body}</main></body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "x-robots-tag": "noindex" } },
  );

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const bad = () => page("Link not valid", `<h1>This link isn't valid</h1><p>It may be incomplete. Copy the whole link from the email, or reply to the email and we'll stop them for you.</p>`, 404);

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("t") ?? "";
  const { DB } = await getEnv();
  await ensureTables(DB);
  const email = await emailForToken(DB, token);
  if (!email) return bad();
  return page(
    "Stop tip emails",
    `<h1>Stop HR+ tip emails?</h1><p>We'll stop sending tips like "bring your team in" and "try payroll" to <strong>${esc(email)}</strong>.</p><p>Sign-in, security and approval emails still arrive; turn those off in My profile.</p><form method="post"><input type="hidden" name="t" value="${esc(token)}"><button type="submit">Stop tip emails</button></form>`,
  );
}

export async function POST(req: Request) {
  const url = new URL(req.url);
  const form = await req.formData().catch(() => null);
  const token = String(form?.get("t") ?? url.searchParams.get("t") ?? "");
  const undo = form?.get("undo") === "1";
  const { DB } = await getEnv();
  await ensureTables(DB);
  const email = await emailForToken(DB, token);
  if (!email) return bad();
  if (undo) {
    await optIn(DB, email);
    return page("Tip emails on", `<h1>Tip emails are back on</h1><p>You'll get the occasional HR+ tip at ${esc(email)} again.</p>`);
  }
  await optOut(DB, email);
  return page(
    "Unsubscribed",
    `<h1>Done. No more tip emails.</h1><p>${esc(email)} won't get HR+ tips again.</p><form method="post"><input type="hidden" name="t" value="${esc(token)}"><input type="hidden" name="undo" value="1"><button type="submit">Undo</button></form><p><a href="https://hr.praxel.space">Back to HR+</a></p>`,
  );
}
