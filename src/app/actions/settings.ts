"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { DEMO_ORG_ID, forgetOrg, getDb, orgStub, schema } from "@/db/client";
import { renameOrg, unregisterOrg } from "@/db/control";
import { assert, destroySession, isPeopleTeam, requireUser } from "@/lib/auth";
import { dateStr, formObject, run, UserError } from "@/lib/action";
import { conflict, versionField } from "@/lib/versioned";
import { audit } from "@/lib/queries";
import { getOrg, purgeOrgConfig } from "@/lib/org";
import { officeStatements } from "@/lib/company";
import { COUNTRIES } from "@/lib/countries";
import { isLang } from "@/lib/i18n/core";
import { newId, todayIn } from "@/lib/utils";
import { stash } from "@/lib/trash";

const { orgSettings, offices, holidays, leaveTypes, departments, employees, policies } = schema;

async function refreshSettings() {
  await purgeOrgConfig();
  revalidatePath("/settings", "layout");
  revalidatePath("/", "layout");
}

async function requireAdmin(message = "Only admins can change company settings.") {
  const user = await requireUser();
  assert(user.role === "admin", message);
  return user;
}

async function requirePeopleTeam(message = "Only the People team can change this.") {
  const user = await requireUser();
  assert(isPeopleTeam(user), message);
  return user;
}

export async function resetDemo() {
  const user = await requireUser();
  assert(user.role === "admin", "Only admins can reset the demo.");
  const org = await getOrg();
  assert(org.isDemo && user.orgId === DEMO_ORG_ID, "Only the demo company can be reset.");
  const stub = await orgStub(DEMO_ORG_ID);
  await stub.resetDemo(DEMO_ORG_ID, todayIn("Asia/Kolkata"));
  revalidatePath("/", "layout");
  // Sessions were wiped with everything else.
  redirect("/?reset=1#try");
}

/** Permanently deletes the company and everything in it. The admin types the company name to confirm. */
export async function deleteCompany(_: unknown, fd: FormData) {
  const user = await requireUser();
  assert(user.role === "admin", "Only admins can delete the company.");
  const org = await getOrg();
  if (org.isDemo) return { ok: false as const, error: "The demo company can't be deleted. Reset it instead." };
  if (String(fd.get("confirm") ?? "").trim() !== org.name) return { ok: false as const, error: "Type the company name exactly to confirm." };
  const stub = await orgStub(user.orgId);
  await stub.destroy();
  await unregisterOrg(user.orgId);
  forgetOrg(user.orgId);
  await destroySession().catch(() => {});
  redirect("/?deleted=1");
}

/* ---------------- Company ---------------- */

const companySchema = z.object({
  name: z.string().trim().min(2, "Enter the company name.").max(80),
  currency: z.string().regex(/^[A-Z]{3}$/),
  timezone: z.string().min(2).max(60),
  locale: z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/, "Pick a number format."),
  language: z.string().refine(isLang, "Pick a language."),
  weekStart: z.coerce.number().int().min(0).max(6),
  shifts: z.enum(["on"]).optional(),
  documents: z.enum(["on"]).optional(),
  timesheets: z.enum(["on"]).optional(),
  learning: z.enum(["on"]).optional(),
  version: versionField,
});

const safeFeatures = (raw: string | null): Record<string, boolean> => {
  try {
    return JSON.parse(raw ?? "{}") ?? {};
  } catch {
    return {};
  }
};

export async function updateCompany(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireAdmin(t("Only admins can change company settings."));
    const v = companySchema.parse(formObject(fd));
    try {
      new Intl.DateTimeFormat("en", { timeZone: v.timezone });
    } catch {
      throw new UserError(t("That time zone isn't recognised."));
    }
    const db = await getDb();
    const saved = await db
      .update(orgSettings)
      .set({
        name: v.name,
        currency: v.currency,
        timezone: v.timezone,
        locale: v.locale,
        language: v.language,
        weekStart: v.weekStart,
        features: JSON.stringify({ shifts: !!v.shifts, documents: !!v.documents, timesheets: !!v.timesheets, learning: !!v.learning }),
        version: sql`${orgSettings.version} + 1`,
      })
      .where(v.version ? and(eq(orgSettings.id, "org"), eq(orgSettings.version, v.version)) : eq(orgSettings.id, "org"))
      .returning({ id: orgSettings.id });
    if (!saved.length) {
      const now = (await db.query.orgSettings.findFirst({ where: eq(orgSettings.id, "org") }))!;
      const f = safeFeatures(now.features);
      throw conflict(
        t("Another admin saved company settings while you had this open. Your choices are still in the form; check theirs below, then save again to keep yours."),
        { ...now, shifts: f.shifts, documents: f.documents, timesheets: f.timesheets, learning: f.learning },
        ["name", "currency", "timezone", "locale", "language", "weekStart", "shifts", "documents", "timesheets", "learning"],
      );
    }
    await renameOrg(user.orgId, v.name);
    await audit(user.id, "company.update", "org", "org");
    await refreshSettings();
    return { message: t("Company settings saved.") };
  });
}

export async function updateFxRates(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireAdmin(t("Only admins can change company settings."));
    const raw = formObject(fd);
    const rates: Record<string, number> = {};
    for (const [k, val] of Object.entries(raw)) {
      const m = k.match(/^fx_([A-Z]{3})$/);
      if (!m) continue;
      const n = Number(val);
      if (!Number.isFinite(n) || n <= 0) throw new UserError(t("Exchange rates must be positive numbers."));
      rates[m[1]!] = n;
    }
    const db = await getDb();
    await db
      .update(orgSettings)
      .set({ fxRates: JSON.stringify(rates) })
      .where(eq(orgSettings.id, "org"));
    await audit(user.id, "company.fx", "org", "org", rates);
    await refreshSettings();
    return { message: t("Exchange rates saved.") };
  });
}

/* ---------------- Offices ---------------- */

const officeSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, "Name the office.").max(60),
  city: z.string().trim().min(2, "Enter the city.").max(60),
  country: z.string().refine((c) => COUNTRIES.some((x) => x.code === c), "Pick a country."),
  timezone: z.string().min(2).max(60),
  currency: z.string().regex(/^[A-Z]{3}$/),
  weekend: z.array(z.coerce.number().int().min(0).max(6)).max(3),
  isHq: z.enum(["on"]).optional(),
  lat: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().min(-90).max(90).nullable()).optional(),
  lng: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().min(-180).max(180).nullable()).optional(),
  radiusM: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(25).max(20_000).nullable()).optional(),
  requireSelfie: z.enum(["on"]).optional(),
});

export async function saveOffice(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireAdmin(t("Only admins can change offices."));
    const v = officeSchema.parse({ ...formObject(fd), weekend: fd.getAll("weekend") });
    try {
      new Intl.DateTimeFormat("en", { timeZone: v.timezone });
    } catch {
      throw new UserError(t("That time zone isn't recognised."));
    }
    const db = await getDb();
    const org = await getOrg();
    if (v.isHq) await db.update(offices).set({ isHq: false });
    if (v.id) {
      const existing = org.officeById.get(v.id);
      if (!existing) throw new UserError(t("Office not found."));
      await db.batch([
        db
          .update(offices)
          .set({
            name: v.name,
            city: v.city,
            country: v.country,
            timezone: v.timezone,
            currency: v.currency,
            weekend: v.weekend.join(","),
            isHq: !!v.isHq || existing.isHq,
            lat: v.lat ?? null,
            lng: v.lng ?? null,
            radiusM: v.lat != null && v.lng != null ? (v.radiusM ?? null) : null,
            requireSelfie: !!v.requireSelfie,
          })
          .where(eq(offices.id, v.id)),
        db.update(employees).set({ location: v.city }).where(eq(employees.officeId, v.id)),
      ]);
      await audit(user.id, "office.update", "office", v.id);
      await refreshSettings();
      return { message: t("Office saved.") };
    }
    const newCountry = !org.offices.some((o) => o.country === v.country);
    const { id, statements } = officeStatements(db, { ...v, isHq: !!v.isHq }, { newCountry });
    await db.batch(statements as [(typeof statements)[number], ...typeof statements]);
    await audit(user.id, "office.create", "office", id);
    await refreshSettings();
    return {
      message: newCountry ? t("Office added with this country's leave types, public holidays and payroll rules.") : t("Office added."),
    };
  });
}

export async function deleteOffice(id: string) {
  return run(async (t) => {
    const user = await requireAdmin(t("Only admins can change offices."));
    const db = await getDb();
    const people = await db.$count(employees, eq(employees.officeId, id));
    if (people) throw new UserError(t("Move the {n} people in this office first.", { n: people }));
    const org = await getOrg();
    if (org.offices.length <= 1) throw new UserError(t("A company needs at least one office."));
    const undo = await stash(db, user.id, [
      { table: "offices", rows: await db.select().from(offices).where(eq(offices.id, id)) },
      { table: "holidays", rows: await db.select().from(holidays).where(eq(holidays.officeId, id)) },
    ]);
    await db.batch([db.delete(holidays).where(eq(holidays.officeId, id)), db.delete(offices).where(eq(offices.id, id))]);
    await audit(user.id, "office.delete", "office", id);
    await refreshSettings();
    return { message: t("Office removed."), data: { undo } };
  });
}

/* ---------------- Holidays ---------------- */

export async function addHoliday(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requirePeopleTeam(t("Only the People team can change holidays."));
    const v = z
      .object({ date: dateStr, name: z.string().trim().min(2, "Name the holiday.").max(80), scope: z.string().min(1), optional: z.enum(["on"]).optional() })
      .parse(formObject(fd));
    // scope is "country:XX" for a whole country or "office:<id>" for one office.
    const [kind, ref] = v.scope.split(":") as [string, string];
    const org = await getOrg();
    let country: string | null = null;
    let officeId: string | null = null;
    if (kind === "country" && org.countries.includes(ref)) country = ref;
    else if (kind === "office" && org.officeById.has(ref)) {
      officeId = ref;
      country = org.officeById.get(ref)!.country;
    } else if (kind !== "all") throw new UserError(t("Pick where this holiday applies."));
    const db = await getDb();
    await db.insert(holidays).values({ id: newId("hol"), date: v.date, name: v.name, optional: !!v.optional, country, officeId });
    await audit(user.id, "holiday.add", "holiday", v.date);
    await refreshSettings();
    revalidatePath("/time-off");
    return { message: t("Holiday added.") };
  });
}

export async function deleteHoliday(id: string) {
  return run(async (t) => {
    const user = await requirePeopleTeam(t("Only the People team can change holidays."));
    const db = await getDb();
    const undo = await stash(db, user.id, [{ table: "holidays", rows: await db.select().from(holidays).where(eq(holidays.id, id)) }]);
    await db.delete(holidays).where(eq(holidays.id, id));
    await audit(user.id, "holiday.delete", "holiday", id);
    await refreshSettings();
    revalidatePath("/time-off");
    return { message: t("Holiday removed."), data: { undo } };
  });
}

/* ---------------- Leave types ---------------- */

const leaveTypeSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, "Name the leave type.").max(60),
  code: z
    .string()
    .trim()
    .min(1)
    .max(6)
    .transform((s) => s.toUpperCase()),
  annualQuota: z.coerce.number().min(0).max(365),
  paid: z.enum(["on"]).optional(),
  country: z.string().optional(),
  accrual: z.enum(["annual", "monthly"]).default("annual"),
  carryForwardMax: z.coerce.number().min(0).max(365).default(0),
  noticeDays: z.coerce.number().int().min(0).max(90).default(0),
  duringProbation: z.enum(["on"]).optional(),
  countNonWorking: z.enum(["on"]).optional(),
  encashable: z.enum(["on"]).optional(),
  creditOnly: z.enum(["on"]).optional(),
});

export async function saveLeaveType(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requirePeopleTeam(t("Only the People team can change leave types."));
    const v = leaveTypeSchema.parse(formObject(fd));
    const db = await getDb();
    const values = {
      name: v.name,
      code: v.code,
      annualQuota: v.creditOnly ? 0 : v.annualQuota,
      paid: !!v.paid,
      country: v.country || null,
      accrual: v.accrual,
      carryForwardMax: v.carryForwardMax,
      noticeDays: v.noticeDays,
      duringProbation: !!v.duringProbation,
      countNonWorking: !!v.countNonWorking,
      encashable: !!v.encashable,
      creditOnly: !!v.creditOnly,
    };
    if (v.id) await db.update(leaveTypes).set(values).where(eq(leaveTypes.id, v.id));
    else await db.insert(leaveTypes).values({ id: newId("lt"), ...values, hue: Math.floor(Math.random() * 360) });
    await audit(user.id, v.id ? "leave_type.update" : "leave_type.create", "leave_type", v.id ?? v.code);
    await refreshSettings();
    revalidatePath("/time-off");
    return { message: t("Leave type saved.") };
  });
}

export async function deleteLeaveType(id: string) {
  return run(async (t) => {
    const user = await requirePeopleTeam(t("Only the People team can change leave types."));
    const db = await getDb();
    const used = await db.$count(schema.leaveRequests, eq(schema.leaveRequests.leaveTypeId, id));
    if (used) throw new UserError(t("This leave type has requests on record, so it can't be deleted. Set its quota to 0 instead."));
    const undo = await stash(db, user.id, [{ table: "leave_types", rows: await db.select().from(leaveTypes).where(eq(leaveTypes.id, id)) }]);
    await db.delete(leaveTypes).where(eq(leaveTypes.id, id));
    await audit(user.id, "leave_type.delete", "leave_type", id);
    await refreshSettings();
    return { message: t("Leave type removed."), data: { undo } };
  });
}

/* ---------------- Departments ---------------- */

export async function saveDepartment(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requirePeopleTeam();
    const v = z.object({ id: z.string().optional(), name: z.string().trim().min(2, "Name the team.").max(60) }).parse(formObject(fd));
    const db = await getDb();
    if (v.id) await db.update(departments).set({ name: v.name }).where(eq(departments.id, v.id));
    else await db.insert(departments).values({ id: newId("dep"), name: v.name, hue: Math.floor(Math.random() * 360) });
    await audit(user.id, "department.save", "department", v.id ?? v.name);
    await refreshSettings();
    revalidatePath("/people");
    return { message: t("Team saved.") };
  });
}

export async function deleteDepartment(id: string) {
  return run(async (t) => {
    const user = await requirePeopleTeam();
    const db = await getDb();
    const people = await db.$count(employees, and(eq(employees.departmentId, id)));
    if (people) throw new UserError(t("Move the {n} people in this team first.", { n: people }));
    const undo = await stash(db, user.id, [{ table: "departments", rows: await db.select().from(departments).where(eq(departments.id, id)) }]);
    await db.delete(departments).where(eq(departments.id, id));
    await audit(user.id, "department.delete", "department", id);
    await refreshSettings();
    return { message: t("Team removed."), data: { undo } };
  });
}

/* ---------------- Policies ---------------- */

export async function updatePolicy(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requirePeopleTeam(t("Only the People team can edit policies."));
    const v = z
      .object({
        id: z.string().optional(),
        title: z.string().min(3).max(80),
        body: z.string().min(40, "Policies need a bit more detail.").max(6000),
        version: versionField,
      })
      .parse(formObject(fd));
    const db = await getDb();
    if (v.id) {
      const saved = await db
        .update(policies)
        .set({ title: v.title, body: v.body, version: sql`${policies.version} + 1` })
        .where(v.version ? and(eq(policies.id, v.id), eq(policies.version, v.version)) : eq(policies.id, v.id))
        .returning({ id: policies.id });
      if (!saved.length) {
        const now = await db.query.policies.findFirst({ where: eq(policies.id, v.id) });
        if (!now) throw new UserError(t("That policy was deleted."));
        throw conflict(t("Someone else saved this policy while you had it open. Your text is still in the form; check theirs below, then save again to keep yours."), now, ["title", "body"]);
      }
    }
    else await db.insert(policies).values({ id: newId("pol"), title: v.title, body: v.body });
    await audit(user.id, "policy.update", "policy", v.id ?? v.title);
    await refreshSettings();
    return { message: t("Policy saved. The HR assistant uses the new text from now on.") };
  });
}

export async function deletePolicy(id: string) {
  return run(async (t) => {
    const user = await requirePeopleTeam(t("Only the People team can edit policies."));
    const db = await getDb();
    const undo = await stash(db, user.id, [{ table: "policies", rows: await db.select().from(policies).where(eq(policies.id, id)) }]);
    await db.delete(policies).where(eq(policies.id, id));
    await audit(user.id, "policy.delete", "policy", id);
    await refreshSettings();
    return { message: t("Policy removed."), data: { undo } };
  });
}

const payPrivacySchema = z.object({ managerPayView: z.enum(["none", "direct", "chain"]) });

/** Which managers can see their people's pay. Admin only. */
export async function savePayPrivacy(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireAdmin(t("Only admins can change who sees pay."));
    const v = payPrivacySchema.parse(formObject(fd));
    const db = await getDb();
    await db.update(orgSettings).set({ managerPayView: v.managerPayView }).where(eq(orgSettings.id, "org"));
    await audit(user.id, "pay.visibility", "org", "org", v);
    await refreshSettings();
    return { message: t("Pay privacy saved.") };
  });
}
