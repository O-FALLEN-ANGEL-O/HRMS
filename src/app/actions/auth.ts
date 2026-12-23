"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { DEMO_ORG_ID, orgDb, orgDbIfExists, orgStub, schema } from "@/db/client";
import { clearSignInFailures, orgsForEmail, recordSignInFailure, registerOrg, signInLockedFor, signupAllowed, slugTaken } from "@/db/control";
import { createSession, destroySession } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import { matchTotp } from "@/lib/totp";
import { humanCheck } from "@/lib/turnstile";
import { companyStatements } from "@/lib/company";
import { INDUSTRIES, type Industry } from "@/lib/company-presets";
import { COUNTRIES } from "@/lib/countries";
import { isLang, LANG_COOKIE } from "@/lib/i18n/core";
import { getLang } from "@/lib/i18n/server";
import { formObject } from "@/lib/action";
import { randomToken, slugify } from "@/lib/utils";
import { issueAccessLink, baseUrl } from "@/lib/invites";
import { sendEmail } from "@/lib/email";
import { loadDict, makeT } from "@/lib/i18n/core";

type FormResult = { ok: false; error: string; fieldErrors?: Record<string, string>; needCode?: boolean } | null;

async function rememberLanguage(lang: string | null | undefined) {
  if (isLang(lang)) (await cookies()).set(LANG_COOKIE, lang, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
}

/** Demo only: sign in as a person at Northwind Labs without a password. */
export async function signInAs(formData: FormData) {
  const code = String(formData.get("code") ?? "");
  const db = await orgDb(DEMO_ORG_ID);
  const emp = await db.query.employees.findFirst({ where: eq(schema.employees.code, code) });
  if (!emp || emp.status === "exited") redirect("/?error=unknown#try");
  await createSession(DEMO_ORG_ID, emp.id);
  redirect("/home");
}

const signInSchema = z.object({
  email: z.email("Enter your work email."),
  password: z.string().min(1, "Enter your password.").max(200),
  remember: z.string().optional(),
  code: z.string().optional(),
});

let dummy: Promise<string> | null = null;
const dummyHash = () => (dummy ??= hashPassword(crypto.randomUUID()));

export async function signIn(_: unknown, fd: FormData): Promise<FormResult> {
  const parsed = signInSchema.safeParse(formObject(fd));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  const email = parsed.data.email.toLowerCase();
  const ip = (await headers()).get("cf-connecting-ip") ?? "local";
  const locked = await signInLockedFor(email, ip);
  if (locked)
    return { ok: false, error: `Too many attempts. Try again in ${locked} minute${locked === 1 ? "" : "s"}, or ask your HR team for a new access link.` };
  const orgs = await orgsForEmail(email);
  let checked = false;
  for (const org of orgs) {
    const db = await orgDb(org.id);
    const emp = await db.query.employees.findFirst({ where: eq(schema.employees.email, email) });
    if (!emp || emp.status === "exited") continue;
    checked = true;
    if (await verifyPassword(parsed.data.password, emp.passwordHash)) {
      if (emp.totpEnabled && emp.totpSecret) {
        const code = parsed.data.code?.trim();
        if (!code) return { ok: false, error: "Enter the 6-digit code from your authenticator app.", needCode: true };
        const step = await matchTotp(emp.totpSecret, code, emp.totpLastStep ?? null);
        if (step === null) {
          await recordSignInFailure(email, ip);
          return { ok: false, error: "That code didn't match or was already used. Wait for the next one.", needCode: true };
        }
        await db.update(schema.employees).set({ totpLastStep: step }).where(eq(schema.employees.id, emp.id));
      }
      await clearSignInFailures(email);
      await createSession(org.id, emp.id, { remember: parsed.data.remember === "on" });
      const settings = await db.query.orgSettings.findFirst();
      await rememberLanguage(emp.language ?? settings?.language);
      redirect(settings && !settings.setupDone && emp.role === "admin" ? "/setup" : "/home");
    }
  }
  // Same message and timing whether the email exists or not: hash against a dummy
  // so an unknown email takes as long as a wrong password.
  if (!checked) await verifyPassword(parsed.data.password, await dummyHash());
  await recordSignInFailure(email, ip);
  await new Promise((r) => setTimeout(r, 300));
  return { ok: false, error: "That email and password don't match. Check them, or ask your HR team for a new invite link." };
}

const signUpSchema = z.object({
  company: z.string().trim().min(2, "Enter your company's name.").max(80),
  name: z.string().trim().min(2, "Enter your name.").max(80),
  email: z.email("Enter your work email.").max(120),
  password: z.string().min(10, "Use at least 10 characters.").max(200),
  country: z.string().refine((c) => COUNTRIES.some((x) => x.code === c), "Pick a country."),
  industry: z.string().refine((i) => i in INDUSTRIES, "Pick an industry."),
  size: z.string().min(1),
});

export async function signUp(_: unknown, fd: FormData): Promise<FormResult> {
  const parsed = signUpSchema.safeParse(formObject(fd));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { ok: false, error: Object.values(fieldErrors)[0]!, fieldErrors };
  }
  const v = parsed.data;
  const ip = (await headers()).get("cf-connecting-ip") ?? "local";
  if (!(await signupAllowed(ip))) return { ok: false, error: "Too many new companies from your network in the last hour. Try again later." };
  if (!(await humanCheck(fd.get("cf-turnstile-response"), ip))) return { ok: false, error: "Please complete the human check, then try again." };

  const orgId = randomToken(8)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "x");
  let slug = slugify(v.company);
  if (await slugTaken(slug)) slug = `${slug}-${orgId.slice(0, 4)}`;
  const lang = await getLang();
  const adminId = `emp_${randomToken(6).toLowerCase()}`;

  const stub = await orgStub(orgId);
  if (await stub.exists()) return { ok: false, error: "Something went wrong creating your company. Please try again." };
  const db = await orgDb(orgId, { creating: true });
  const statements = companyStatements(db, {
    orgId,
    name: v.company,
    country: v.country,
    industry: v.industry as Industry,
    size: v.size,
    language: lang,
    admin: { id: adminId, name: v.name, email: v.email, passwordHash: await hashPassword(v.password), title: "Administrator" },
  });
  await db.batch(statements as [(typeof statements)[number], ...typeof statements]);
  await registerOrg({ id: orgId, slug, name: v.company, country: v.country }, v.email);
  await createSession(orgId, adminId);
  await sendVerification(orgId, adminId);
  redirect("/setup");
}

const inviteSchema = z.object({
  token: z.string().regex(/^[a-z0-9-]{3,40}\.[a-z0-9]{10,64}$/),
  password: z.string().min(10, "Use at least 10 characters.").max(200),
  confirm: z.string(),
});

/** Sets a password from an invite or reset link, then signs in. */
export async function acceptInvite(_: unknown, fd: FormData): Promise<FormResult> {
  const parsed = inviteSchema.safeParse(formObject(fd));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  if (parsed.data.password !== parsed.data.confirm) return { ok: false, error: "The two passwords don't match." };
  const [orgId, token] = parsed.data.token.split(".") as [string, string];
  const db = await orgDbIfExists(orgId);
  if (!db) return { ok: false, error: "This link has expired or was already used. Ask your HR team for a new one." };
  const emp = await db.query.employees.findFirst({
    where: and(eq(schema.employees.inviteToken, token), gt(schema.employees.inviteExpiresAt, new Date().toISOString())),
  });
  if (!emp || emp.status === "exited") return { ok: false, error: "This link has expired or was already used. Ask your HR team for a new one." };
  await db
    .update(schema.employees)
    .set({ passwordHash: await hashPassword(parsed.data.password), inviteToken: null, inviteExpiresAt: null })
    .where(eq(schema.employees.id, emp.id));
  // A new password signs out every other session.
  await db.delete(schema.sessions).where(eq(schema.sessions.employeeId, emp.id));
  await createSession(orgId, emp.id);
  const settings = await db.query.orgSettings.findFirst();
  await rememberLanguage(emp.language ?? settings?.language);
  redirect("/home");
}

export async function signOut() {
  await destroySession();
  redirect("/");
}

/* ---------------- Self-serve password reset and email verification ---------------- */

/** Emails a one-hour reset link if the address has an account. Same answer either way. */
export async function requestPasswordReset(_: unknown, fd: FormData): Promise<{ ok: boolean; message?: string; error?: string } | null> {
  const parsed = z.email().safeParse(
    String(fd.get("email") ?? "")
      .trim()
      .toLowerCase(),
  );
  if (!parsed.success) return { ok: false, error: "Enter your work email." };
  const email = parsed.data;
  const ip = (await headers()).get("cf-connecting-ip") ?? "local";
  const done = { ok: true, message: "If that email has an HR+ account, a reset link is on its way. It expires in an hour." };
  // Shares the sign-in throttle so it can't be used to flood an inbox.
  if (await signInLockedFor(`reset:${email}`, ip)) return done;
  await recordSignInFailure(`reset:${email}`, ip);
  const origin = await baseUrl();
  for (const org of await orgsForEmail(email)) {
    const db = await orgDb(org.id);
    const emp = await db.query.employees.findFirst({ where: eq(schema.employees.email, email) });
    if (!emp || emp.status === "exited") continue;
    await issueAccessLink(org.id, emp.id, { kind: "reset", db, origin });
  }
  return done;
}

/** Confirms an email address from the link in the verification email. */
export async function verifyEmail(token: string): Promise<boolean> {
  const [orgId, t] = token.split(".");
  if (!orgId || !t || !/^[a-z0-9-]{3,40}$/.test(orgId) || t.length < 10) return false;
  const db = await orgDbIfExists(orgId);
  if (!db) return false;
  const emp = await db.query.employees.findFirst({ where: eq(schema.employees.emailToken, t) });
  if (!emp) return false;
  await db.update(schema.employees).set({ emailVerifiedAt: new Date().toISOString(), emailToken: null }).where(eq(schema.employees.id, emp.id));
  return true;
}

/** (Re)sends the verification email to the signed-in person. */
// Not exported: server actions are public endpoints, and this takes ids from the caller.
async function sendVerification(orgId: string, employeeId: string) {
  const db = await orgDb(orgId);
  const emp = await db.query.employees.findFirst({ where: eq(schema.employees.id, employeeId) });
  if (!emp || emp.emailVerifiedAt) return;
  const token = randomToken(20);
  await db.update(schema.employees).set({ emailToken: token }).where(eq(schema.employees.id, emp.id));
  const t = makeT(await loadDict(await getLang()));
  await sendEmail(db, {
    to: emp.email,
    kind: "verify",
    subject: t("Confirm your email for HR+"),
    text: `${t("Hi {name},", { name: emp.name.split(" ")[0]! })}\n\n${t("Confirm this is your email so HR+ can send you password resets and alerts.")}`,
    action: { label: t("Confirm email"), url: `${await baseUrl()}/verify/${orgId}.${token}` },
  });
}

export async function resendVerification() {
  const jar = await cookies();
  const [orgId] = (jar.get("hrp_session")?.value ?? "").split(".");
  const { getCurrentUser } = await import("@/lib/auth");
  const user = await getCurrentUser();
  if (!user || !orgId) return { ok: false };
  await sendVerification(orgId, user.id);
  return { ok: true };
}
