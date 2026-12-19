import "server-only";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { getDb, schema, type Db } from "@/db/client";
import { randomToken } from "./utils";
import { sendEmail } from "./email";
import { isLang, loadDict, makeT } from "./i18n/core";

/**
 * Creates a one-time link for someone to set their password and emails it to
 * them. Valid 14 days for invites, 1 hour for password resets. Callers must
 * check the viewer may do this (People team, or the person themself for a reset).
 */
export async function issueAccessLink(orgId: string, employeeId: string, opts: { kind?: "invite" | "reset"; db?: Db; origin?: string } = {}) {
  const kind = opts.kind ?? "invite";
  const db = opts.db ?? (await getDb());
  const token = randomToken(20);
  const ttl = kind === "reset" ? 3_600_000 : 14 * 86_400_000;
  await db
    .update(schema.employees)
    .set({ inviteToken: token, inviteExpiresAt: new Date(Date.now() + ttl).toISOString() })
    .where(eq(schema.employees.id, employeeId));
  const url = `${opts.origin ?? (await baseUrl())}/invite/${orgId}.${token}`;

  const [emp, settings] = await Promise.all([db.query.employees.findFirst({ where: eq(schema.employees.id, employeeId) }), db.query.orgSettings.findFirst()]);
  if (emp && !settings?.isDemo) {
    const lang = isLang(emp.language) ? emp.language : isLang(settings?.language) ? settings.language : "en";
    const t = makeT(await loadDict(lang));
    const hi = t("Hi {name},", { name: emp.name.split(" ")[0]! });
    await sendEmail(
      db,
      kind === "reset"
        ? {
            to: emp.email,
            kind: "reset",
            subject: t("Reset your HR+ password"),
            text: `${hi}\n\n${t("Someone asked to reset the password for your HR+ account at {company}. The link works once and expires in an hour. If it wasn't you, ignore this email.", { company: settings?.name ?? "" })}`,
            action: { label: t("Set a new password"), url },
          }
        : {
            to: emp.email,
            kind: "invite",
            subject: t("You're invited to {company} on HR+", { company: settings?.name ?? "HR+" }),
            text: `${hi}\n\n${t("{company} uses HR+ for time off, pay, shifts and documents. Set your password to get started. The link expires in 14 days.", { company: settings?.name ?? "" })}`,
            action: { label: t("Set your password"), url },
          },
    );
  }
  return url;
}

/**
 * Origin for links in emails. Never trusts the Host header blindly: a forged
 * Host would put an attacker's domain in password-reset links.
 */
export async function baseUrl() {
  const host = (await headers()).get("host") ?? "";
  if (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return `http://${host}`;
  return "https://hr.praxel.space";
}
