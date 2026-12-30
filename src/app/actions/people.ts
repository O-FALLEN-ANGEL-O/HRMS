"use server";

import { throttle } from "@/lib/ratelimit";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { directoryAdd, directoryRemove } from "@/db/control";
import { assert, canManagePeople, canPostAnnouncements, hasCompAccess, isPeopleTeam, requireUser } from "@/lib/auth";
import { dateStr, formObject, run, UserError } from "@/lib/action";
import { conflict, versionField } from "@/lib/versioned";
import { audit, notify } from "@/lib/queries";
import { getFmt, getOrg, todayFor } from "@/lib/org";
import { OFFBOARDING_TASKS, ONBOARDING_TASKS } from "@/lib/company-presets";
import { addDays, newId } from "@/lib/utils";
import { issueAccessLink } from "@/lib/invites";
import { assertSeats } from "@/lib/billing";
import { ROLES, KUDOS_VALUES } from "@/db/schema";

const { employees, lifecycleTasks, salaryStructures, announcements, kudos, assets } = schema;
const first = (name: string) => name.split(" ")[0]!;

export async function accessLink(employeeId: string) {
  return run<{ url: string }>(async (t) => {
    const user = await requireUser();
    await throttle("slow", "accessLink", user.id);
    assert(canManagePeople(user), t("Only the People team can send access links."));
    const db = await getDb();
    const emp = await db.query.employees.findFirst({ where: eq(employees.id, employeeId) });
    if (!emp || emp.status === "exited") throw new UserError(t("Employee not found."));
    const url = await issueAccessLink(user.orgId, employeeId);
    await audit(user.id, "employee.access_link", "employee", employeeId);
    return { message: t("Link emailed to {name}. You can also copy it.", { name: first(emp.name) }), data: { url } };
  });
}

const newHire = z.object({
  name: z.string().min(2, "Enter their full name.").max(80),
  email: z.email("Enter a valid work email."),
  title: z.string().min(2, "Enter a job title.").max(80),
  departmentId: z.string().min(1, "Choose a department."),
  managerId: z.string().optional(),
  officeId: z.string().min(1, "Choose an office."),
  role: z.enum(ROLES),
  employmentType: z.enum(["full_time", "part_time", "contract", "intern"]),
  joinedOn: dateStr,
  annualPay: z.preprocess((x) => (x === "" || x == null ? undefined : x), z.coerce.number().positive("Enter their annual pay.").max(1_000_000_000).optional()),
});

export async function addEmployee(_: unknown, fd: FormData) {
  return run<{ url: string }>(async (t) => {
    const user = await requireUser();
    assert(canManagePeople(user), t("Only the People team can add employees."));
    const v = newHire.parse(formObject(fd));
    const db = await getDb();
    const org = await getOrg();
    const office = org.officeById.get(v.officeId);
    if (!office) throw new UserError(t("Choose an office."));
    const email = v.email.toLowerCase();
    const dupe = await db.query.employees.findFirst({ where: eq(employees.email, email) });
    if (dupe) throw new UserError(t("{name} already uses that email.", { name: dupe.name }));
    await assertSeats(user.orgId, 1, t);
    const count = await db.$count(employees);
    const id = newId("emp");
    const code = `E${String(count + 1).padStart(3, "0")}`;
    const { annualPay, managerId, ...profile } = v;
    if (profile.role === "admin" && user.role !== "admin") throw new UserError(t("Only admins can add another admin."));
    // Pay is set by people with compensation access; others leave it for them.
    const setPay = annualPay !== undefined && hasCompAccess(user);
    await db.batch([
      db.insert(employees).values({
        id,
        code,
        ...profile,
        email,
        managerId: managerId || null,
        location: office.city,
        status: "onboarding",
        hue: Math.floor(Math.random() * 360),
      }),
      ...(setPay ? [db.insert(salaryStructures).values({ employeeId: id, annualPay: annualPay!, currency: office.currency, effectiveFrom: v.joinedOn })] : []),
      // Onboarding checklist, due dates relative to the joining date.
      db.insert(lifecycleTasks).values(
        ONBOARDING_TASKS.map(([title, ownerRole, off], i) => ({
          id: newId("lct"),
          employeeId: id,
          kind: "onboarding" as const,
          title,
          ownerRole,
          dueOn: addDays(v.joinedOn, off),
          sort: i,
        })),
      ),
    ]);
    await directoryAdd(user.orgId, email);
    const fmt = await getFmt();
    if (managerId)
      await notify(managerId, "{name} joins your team on {date}. Onboarding checklist created.", { name: v.name, date: fmt.date(v.joinedOn) }, "/lifecycle");
    await audit(user.id, "employee.create", "employee", id, { code });
    const url = await issueAccessLink(user.orgId, id);
    revalidatePath("/people");
    revalidatePath("/lifecycle");
    return { message: t("Added {name} ({code}) with an onboarding checklist.", { name: v.name, code }), data: { url } };
  });
}

const editSchema = z.object({
  id: z.string(),
  title: z.string().min(2).max(80).optional(),
  email: z.email().optional(),
  departmentId: z.string().optional(),
  managerId: z.string().optional(),
  officeId: z.string().optional(),
  role: z.enum(ROLES).optional(),
  employmentType: z.enum(["full_time", "part_time", "contract", "intern"]).optional(),
  phone: z.string().max(30).optional(),
  bio: z.string().max(400).optional(),
  skills: z.string().max(200).optional(),
  privacy: z.literal("1").optional(),
  compAccess: z.literal("on").optional(),
  payConfidential: z.literal("on").optional(),
  version: versionField,
});

const EDIT_FIELDS = ["title", "email", "departmentId", "managerId", "officeId", "role", "employmentType", "phone", "bio", "skills", "compAccess", "payConfidential"];

export async function updateEmployee(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireUser();
    const v = editSchema.parse(formObject(fd));
    const self = v.id === user.id;
    assert(self || isPeopleTeam(user), t("You can only edit your own profile."));
    const db = await getDb();
    const emp = await db.query.employees.findFirst({ where: eq(employees.id, v.id) });
    if (!emp) throw new UserError(t("Employee not found."));
    const patch: Partial<typeof employees.$inferInsert> = {};
    // Everyone can edit their own contact details and bio; only HR changes job details.
    if (v.phone !== undefined) patch.phone = v.phone || null;
    if (v.bio !== undefined) patch.bio = v.bio || null;
    if (v.skills !== undefined) patch.skills = v.skills || null;
    if (isPeopleTeam(user)) {
      if (v.title) patch.title = v.title;
      if (v.departmentId) patch.departmentId = v.departmentId;
      if (v.employmentType) patch.employmentType = v.employmentType;
      // Only admins make admins, or change an admin's access.
      if (v.role && !(self && v.role !== user.role) && (user.role === "admin" || (v.role !== "admin" && emp.role !== "admin"))) patch.role = v.role;
      if (v.privacy && user.role === "admin") {
        patch.compAccess = !!v.compAccess;
        patch.payConfidential = !!v.payConfidential;
      }
      if (v.email && v.email.toLowerCase() !== emp.email) {
        const email = v.email.toLowerCase();
        const dupe = await db.query.employees.findFirst({ where: eq(employees.email, email) });
        if (dupe) throw new UserError(t("{name} already uses that email.", { name: dupe.name }));
        patch.email = email;
      }
      if (v.officeId && v.officeId !== emp.officeId) {
        const office = (await getOrg()).officeById.get(v.officeId);
        if (!office) throw new UserError(t("Choose an office."));
        patch.officeId = office.id;
        patch.location = office.city;
      }
      if (v.managerId !== undefined) {
        if (v.managerId === v.id) throw new UserError(t("Someone can't report to themselves."));
        patch.managerId = v.managerId || null;
      }
    }
    // Only lands if nobody else saved this person since the form was opened.
    const saved = await db
      .update(employees)
      .set({ ...patch, version: sql`${employees.version} + 1` })
      .where(v.version ? and(eq(employees.id, v.id), eq(employees.version, v.version)) : eq(employees.id, v.id))
      .returning({ id: employees.id });
    if (!saved.length) {
      const now = await db.query.employees.findFirst({ where: eq(employees.id, v.id) });
      if (!now) throw new UserError(t("Employee not found."));
      throw conflict(t("Someone else saved this profile while you had it open. Your changes are still in the form; check theirs below, then save again to keep yours."), now, EDIT_FIELDS);
    }
    if (patch.email) {
      await directoryRemove(user.orgId, emp.email);
      await directoryAdd(user.orgId, patch.email);
    }
    await audit(user.id, "employee.update", "employee", v.id, Object.keys(patch));
    revalidatePath(`/people/${v.id}`);
    revalidatePath("/people");
    return { message: self ? t("Profile updated.") : t("Employee updated.") };
  });
}

export async function startOffboarding(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireUser();
    assert(canManagePeople(user), t("Only the People team can start an exit."));
    const v = z.object({ id: z.string(), exitOn: dateStr, reason: z.string().max(200).optional() }).parse(formObject(fd));
    const today = await todayFor(user);
    if (v.exitOn < today) throw new UserError(t("Pick a last working day from today onwards."));
    const db = await getDb();
    const emp = await db.query.employees.findFirst({ where: eq(employees.id, v.id) });
    if (!emp) throw new UserError(t("Employee not found."));
    if (emp.status === "offboarding") throw new UserError(t("{name} is already leaving.", { name: emp.name }));
    await db.batch([
      db.update(employees).set({ status: "offboarding", exitOn: v.exitOn }).where(eq(employees.id, v.id)),
      db.insert(lifecycleTasks).values(
        OFFBOARDING_TASKS.map(([title, ownerRole, off], i) => ({
          id: newId("lct"),
          employeeId: v.id,
          kind: "offboarding" as const,
          title,
          ownerRole,
          dueOn: addDays(v.exitOn, off) < today ? today : addDays(v.exitOn, off),
          sort: i,
        })),
      ),
    ]);
    const fmt = await getFmt();
    if (emp.managerId)
      await notify(emp.managerId, "{name}'s last day is {date}. Exit checklist created.", { name: emp.name, date: fmt.date(v.exitOn) }, "/lifecycle");
    await audit(user.id, "employee.offboard", "employee", v.id, { exitOn: v.exitOn, reason: v.reason });
    revalidatePath(`/people/${v.id}`);
    revalidatePath("/lifecycle");
    return { message: t("Exit started for {name}. {n} tasks created.", { name: emp.name, n: OFFBOARDING_TASKS.length }) };
  });
}

export async function toggleTask(id: string) {
  return run(async (t) => {
    const user = await requireUser();
    const db = await getDb();
    const task = await db.query.lifecycleTasks.findFirst({ where: eq(lifecycleTasks.id, id) });
    if (!task) throw new UserError(t("Task not found."));
    const emp = await db.query.employees.findFirst({ where: eq(employees.id, task.employeeId) });
    const allowed =
      isPeopleTeam(user) || (task.ownerRole === "manager" && emp?.managerId === user.id) || (task.ownerRole === "employee" && task.employeeId === user.id);
    assert(allowed, t("This task belongs to someone else."));
    const done = !task.doneAt;
    await db
      .update(lifecycleTasks)
      .set({ doneAt: done ? new Date().toISOString() : null })
      .where(eq(lifecycleTasks.id, id));

    // When everything is done, move the person to their next status.
    if (done && emp) {
      const open = await db.$count(
        lifecycleTasks,
        and(eq(lifecycleTasks.employeeId, emp.id), eq(lifecycleTasks.kind, task.kind), isNull(lifecycleTasks.doneAt)),
      );
      if (open === 0) {
        if (task.kind === "onboarding" && emp.status === "onboarding" && emp.joinedOn <= (await todayFor(user))) {
          await db.update(employees).set({ status: "active" }).where(eq(employees.id, emp.id));
        }
        if (task.kind === "offboarding" && emp.status === "offboarding") {
          await db.batch([
            db.update(employees).set({ status: "exited", inviteToken: null }).where(eq(employees.id, emp.id)),
            db.update(assets).set({ status: "available", assignedTo: null, assignedOn: null }).where(eq(assets.assignedTo, emp.id)),
            db.delete(schema.sessions).where(eq(schema.sessions.employeeId, emp.id)),
          ]);
          await directoryRemove(user.orgId, emp.email);
        }
      }
    }
    revalidatePath("/lifecycle");
    revalidatePath("/home");
    return { message: done ? t("Done.") : t("Reopened.") };
  });
}

export async function giveKudos(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireUser();
    await throttle("fast", "giveKudos", user.id);
    const v = z
      .object({ toId: z.string().min(1, "Choose someone."), value: z.enum(KUDOS_VALUES), message: z.string().min(8, "Say what they did.").max(280) })
      .parse(formObject(fd));
    if (v.toId === user.id) throw new UserError(t("Kudos are for other people."));
    const db = await getDb();
    const to = await db.query.employees.findFirst({ where: eq(employees.id, v.toId) });
    if (!to) throw new UserError(t("That person doesn't exist."));
    await db.insert(kudos).values({ id: newId("kd"), fromId: user.id, ...v });
    await notify(v.toId, "{name} gave you kudos for {value}", { name: first(user.name), value: v.value }, "/feed");
    revalidatePath("/feed");
    revalidatePath("/home");
    return { message: t("Kudos sent to {name}.", { name: first(to.name) }) };
  });
}

export async function goToProfile(id: string) {
  redirect(`/people/${id}`);
}
