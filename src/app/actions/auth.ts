"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { DEMO_ORG_ID, orgDb, orgStub, schema } from "@/db/client";
import { clearSignInFailures, orgsForEmail, recordSignInFailure, registerOrg, signInLockedFor, signupAllowed, slugTaken } from "@/db/control";
import { createSession, destroySession } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import { companyStatements } from "@/lib/company";
import { INDUSTRIES, type Industry } from "@/lib/company-presets";
import { COUNTRIES } from "@/lib/countries";
import { isLang, LANG_COOKIE } from "@/lib/i18n/core";
import { getLang } from "@/lib/i18n/server";
import { formObject } from "@/lib/action";
import { randomToken, slugify } from "@/lib/utils";

type FormResult = { ok: false; error: string; fieldErrors?: Record<string, string> } | null;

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
  password: z.string().min(1, "Enter your password."),
  remember: z.string().optional(),
});

export async function signIn(_: unknown, fd: FormData): Promise<FormResult> {
  const parsed = signInSchema.safeParse(formObject(fd));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  const email = parsed.data.email.toLowerCase();
  const ip = (await headers()).get("cf-connecting-ip") ?? "local";
  const locked = await signInLockedFor(email, ip);
  if (locked)
    return { ok: false, error: `Too many attempts. Try again in ${locked} minute${locked === 1 ? "" : "s"}, or ask your HR team for a new access link.` };
  const orgs = await orgsForEmail(email);
  for (const org of orgs) {
    const db = await orgDb(org.id);
    const emp = await db.query.employees.findFirst({ where: eq(schema.employees.email, email) });
    if (!emp || emp.status === "exited") continue;
    if (await verifyPassword(parsed.data.password, emp.passwordHash)) {
      await clearSignInFailures(email);
      await createSession(org.id, emp.id, { remember: parsed.data.remember === "on" });
      const settings = await db.query.orgSettings.findFirst();
      await rememberLanguage(emp.language ?? settings?.language);
      redirect(settings && !settings.setupDone && emp.role === "admin" ? "/setup" : "/home");
    }
  }
  // Same message and timing whether the email exists or not.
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

  const orgId = randomToken(8)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "x");
  let slug = slugify(v.company);
  if (await slugTaken(slug)) slug = `${slug}-${orgId.slice(0, 4)}`;
  const lang = await getLang();
  const adminId = `emp_${randomToken(6).toLowerCase()}`;

  const stub = await orgStub(orgId);
  if (await stub.exists()) return { ok: false, error: "Something went wrong creating your company. Please try again." };
  const db = await orgDb(orgId);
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
  const db = await orgDb(orgId);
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
