"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, insertChunks, schema } from "@/db/client";
import { directoryAddMany } from "@/db/control";
import { assert, requireUser } from "@/lib/auth";
import { formObject, run, UserError } from "@/lib/action";
import { getOrg, purgeOrgConfig, todayFor } from "@/lib/org";
import { INDUSTRIES } from "@/lib/company-presets";
import { ONBOARDING_TASKS } from "@/lib/company-presets";
import { isLang } from "@/lib/i18n/core";
import { baseUrl } from "@/lib/invites";
import { addDays, newId, randomToken } from "@/lib/utils";
import { sendEmail } from "@/lib/email";
import { assertSeats } from "@/lib/billing";
import { ROLES } from "@/db/schema";
import { country as countryInfo } from "@/lib/countries";

async function admin() {
  const user = await requireUser();
  assert(user.role === "admin", "Only admins can set up the company.");
  return user;
}

export async function setStep(step: number) {
  await admin();
  const db = await getDb();
  await db.update(schema.orgSettings).set({ setupStep: step }).where(eq(schema.orgSettings.id, "org"));
  await purgeOrgConfig();
  redirect(`/setup?step=${step}`);
}

export async function saveBasics(_: unknown, fd: FormData) {
  return run(async (t) => {
    await admin();
    const v = z
      .object({
        name: z.string().trim().min(2).max(80),
        industry: z.string().refine((i) => i in INDUSTRIES),
        size: z.string().min(1),
        language: z.string().refine(isLang),
        shifts: z.enum(["on"]).optional(),
        documents: z.enum(["on"]).optional(),
      })
      .parse(formObject(fd));
    const db = await getDb();
    await db
      .update(schema.orgSettings)
      .set({
        name: v.name,
        industry: v.industry,
        size: v.size,
        language: v.language,
        features: JSON.stringify({ shifts: !!v.shifts, documents: !!v.documents }),
        setupStep: 2,
      })
      .where(eq(schema.orgSettings.id, "org"));
    await purgeOrgConfig();
    revalidatePath("/", "layout");
    return { message: t("Saved.") };
  });
}

export async function addTeams(_: unknown, fd: FormData) {
  return run(async (t) => {
    await admin();
    const names = String(fd.get("names") ?? "")
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2 && s.length <= 60);
    if (!names.length) throw new UserError(t("Type at least one team name."));
    const db = await getDb();
    const existing = new Set((await db.select({ name: schema.departments.name }).from(schema.departments)).map((d) => d.name.toLowerCase()));
    const fresh = [...new Set(names)].filter((n) => !existing.has(n.toLowerCase()));
    if (fresh.length)
      await db.batch(
        insertChunks(
          db,
          schema.departments,
          fresh.map((name) => ({ id: newId("dep"), name, hue: Math.floor(Math.random() * 360) })),
        ) as [never, ...never[]],
      );
    revalidatePath("/setup");
    return { message: t("Added {n} team(s).", { n: fresh.length }) };
  });
}

/* ---------------- People import ---------------- */

const row = z.object({
  name: z.string().trim().min(2, "name is missing"),
  email: z.email("email isn't valid"),
  title: z.string().trim().min(1, "title is missing"),
  team: z.string().trim().optional(),
  office: z.string().trim().optional(),
  manager_email: z.string().trim().optional(),
  joined_on: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "joined_on must be YYYY-MM-DD")
    .optional()
    .or(z.literal("")),
  annual_pay: z.string().trim().optional(),
  role: z.string().trim().optional(),
});

/** Splits CSV text into rows, handling quotes. */
function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let cur: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (q) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === "," || c === ";" || c === "\t") {
      cur.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      cur.push(cell);
      if (cur.some((x) => x.trim())) out.push(cur);
      cur = [];
      cell = "";
    } else cell += c;
  }
  cur.push(cell);
  if (cur.some((x) => x.trim())) out.push(cur);
  return out;
}

export type ImportResult = { added: { name: string; email: string; url: string }[]; skipped: { line: number; reason: string }[] };

export async function importPeople(csv: string, dryRun: boolean) {
  return run<ImportResult>(async (t) => {
    const user = await admin();
    const rows = parseCsv(csv.slice(0, 500_000));
    if (rows.length < 2) throw new UserError(t("Paste a header row and at least one person."));
    const header = rows[0]!.map((h) =>
      h
        .trim()
        .toLowerCase()
        .replace(/[\s-]+/g, "_"),
    );
    if (!header.includes("name") || !header.includes("email")) throw new UserError(t("The first row must name the columns, including name and email."));
    if (rows.length > 1001) throw new UserError(t("Import up to 1,000 people at a time."));

    const db = await getDb();
    const org = await getOrg();
    const [departments, people] = await Promise.all([
      db.select().from(schema.departments),
      db.select({ id: schema.employees.id, email: schema.employees.email }).from(schema.employees),
    ]);
    const today = await todayFor(user);
    const hq = org.offices.find((o) => o.isHq) ?? org.offices[0]!;
    const officeByName = (s?: string) =>
      s ? org.offices.find((o) => [o.name, o.city, o.country, countryInfo(o.country).name].some((x) => x.toLowerCase() === s.toLowerCase())) : undefined;
    const emailToId = new Map(people.map((p) => [p.email.toLowerCase(), p.id]));
    const newDepts = new Map<string, string>();
    const deptId = (name?: string) => {
      if (!name) return null;
      const found = departments.find((d) => d.name.toLowerCase() === name.toLowerCase());
      if (found) return found.id;
      const key = name.toLowerCase();
      if (!newDepts.has(key)) newDepts.set(key, newId("dep"));
      return newDepts.get(key)!;
    };

    const skipped: ImportResult["skipped"] = [];
    const valid: (z.infer<typeof row> & { line: number; id: string })[] = [];
    rows.slice(1).forEach((cells, i) => {
      const obj = Object.fromEntries(header.map((h, j) => [h, (cells[j] ?? "").trim()]));
      const p = row.safeParse(obj);
      if (!p.success) return skipped.push({ line: i + 2, reason: p.error.issues[0]!.message });
      const email = p.data.email.toLowerCase();
      if (emailToId.has(email) || valid.some((v) => v.email.toLowerCase() === email))
        return skipped.push({ line: i + 2, reason: t("{email} is already in the company", { email }) });
      if (p.data.office && !officeByName(p.data.office))
        return skipped.push({ line: i + 2, reason: t("no office called {office}", { office: p.data.office }) });
      valid.push({ ...p.data, line: i + 2, id: newId("emp") });
    });
    for (const v of valid) emailToId.set(v.email.toLowerCase(), v.id);
    if (dryRun) return { data: { added: valid.map((v) => ({ name: v.name, email: v.email, url: "" })), skipped } };
    if (!valid.length) throw new UserError(t("No rows could be imported. Fix the problems listed and try again."));
    await assertSeats(user.orgId, valid.length, t);

    const count = await db.$count(schema.employees);
    const tokens = valid.map(() => randomToken(20));
    const expires = new Date(Date.now() + 14 * 86_400_000).toISOString();
    const statements = [
      ...insertChunks(
        db,
        schema.departments,
        [...newDepts.entries()].map(([name, id]) => ({ id, name: name.replace(/\b\w/g, (c) => c.toUpperCase()), hue: Math.floor(Math.random() * 360) })),
      ),
      ...insertChunks(
        db,
        schema.employees,
        valid.map((v, i) => {
          const office = officeByName(v.office) ?? hq;
          const role = (ROLES as readonly string[]).includes((v.role ?? "").toLowerCase())
            ? ((v.role ?? "").toLowerCase() as (typeof ROLES)[number])
            : "employee";
          return {
            id: v.id,
            code: `E${String(count + i + 1).padStart(3, "0")}`,
            name: v.name,
            email: v.email.toLowerCase(),
            title: v.title,
            role,
            departmentId: deptId(v.team),
            managerId: v.manager_email ? (emailToId.get(v.manager_email.toLowerCase()) ?? null) : null,
            officeId: office.id,
            location: office.city,
            status: (v.joined_on && v.joined_on > today ? "onboarding" : "active") as "onboarding" | "active",
            joinedOn: v.joined_on || today,
            hue: Math.floor(Math.random() * 360),
            inviteToken: tokens[i]!,
            inviteExpiresAt: expires,
          };
        }),
      ),
      ...insertChunks(
        db,
        schema.salaryStructures,
        valid
          .filter((v) => Number(v.annual_pay) > 0)
          .map((v) => {
            const office = officeByName(v.office) ?? hq;
            return { employeeId: v.id, annualPay: Number(v.annual_pay), currency: office.currency, effectiveFrom: v.joined_on || today };
          }),
      ),
      ...insertChunks(
        db,
        schema.lifecycleTasks,
        valid
          .filter((v) => v.joined_on && v.joined_on > today)
          .flatMap((v) =>
            ONBOARDING_TASKS.map(([title, ownerRole, off], i) => ({
              id: newId("lct"),
              employeeId: v.id,
              kind: "onboarding" as const,
              title,
              ownerRole,
              dueOn: addDays(v.joined_on!, off),
              sort: i,
            })),
          ),
      ),
    ];
    await db.batch(statements as [never, ...never[]]);
    await directoryAddMany(
      user.orgId,
      valid.map((v) => v.email),
    );
    const base = await baseUrl();
    const company = await db.query.orgSettings.findFirst();
    for (const [i, v] of valid.entries())
      await sendEmail(db, {
        to: v.email,
        kind: "invite",
        subject: t("You're invited to {company} on HR+", { company: company?.name ?? "HR+" }),
        text: `${t("Hi {name},", { name: v.name.split(" ")[0]! })}\n\n${t("{company} uses HR+ for time off, pay, shifts and documents. Set your password to get started. The link expires in 14 days.", { company: company?.name ?? "" })}`,
        action: { label: t("Set your password"), url: `${base}/invite/${user.orgId}.${tokens[i]}` },
      });
    revalidatePath("/people");
    return {
      message: t("Imported {n} people and emailed their invites.", { n: valid.length }),
      data: { added: valid.map((v, i) => ({ name: v.name, email: v.email.toLowerCase(), url: `${base}/invite/${user.orgId}.${tokens[i]}` })), skipped },
    };
  });
}

export async function finishSetup() {
  await admin();
  const db = await getDb();
  await db.update(schema.orgSettings).set({ setupDone: true, setupStep: 99 }).where(eq(schema.orgSettings.id, "org"));
  await purgeOrgConfig();
  revalidatePath("/", "layout");
  redirect("/home");
}
