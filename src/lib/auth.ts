import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, gt, inArray, sql } from "drizzle-orm";
import { currentOrgId, orgDb, schema, SESSION_COOKIE } from "@/db/client";
import type { Role } from "@/db/schema";
import { parseWeekend } from "./countries";
import { sessionKey, sessionKeys } from "./session-key";

const SESSION_DAYS = 14;

export type CurrentUser = typeof schema.employees.$inferSelect & {
  orgId: string;
  departmentName: string | null;
  reportCount: number;
  office: { id: string; name: string; city: string; country: string; timezone: string; currency: string; weekend: number[] } | null;
};

/** `remember: false` keeps the session for a day and only until the browser closes. */
export async function createSession(orgId: string, employeeId: string, opts: { remember?: boolean } = {}) {
  const remember = opts.remember ?? true;
  const db = await orgDb(orgId);
  const id = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
  const expiresAt = new Date(Date.now() + (remember ? SESSION_DAYS : 1) * 86_400_000).toISOString();
  await db.batch([
    db.insert(schema.sessions).values({ id: await sessionKey(id), employeeId, expiresAt }),
    db.update(schema.employees).set({ lastSeenAt: new Date().toISOString() }).where(eq(schema.employees.id, employeeId)),
  ]);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, `${orgId}.${id}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    ...(remember ? { expires: new Date(expiresAt) } : {}),
  });
}

export async function destroySession() {
  const jar = await cookies();
  const [orgId, id] = (jar.get(SESSION_COOKIE)?.value ?? "").split(".");
  const keys = id ? await sessionKeys(id) : [];
  if (orgId && keys.length) {
    try {
      const db = await orgDb(orgId);
      await db.delete(schema.sessions).where(inArray(schema.sessions.id, keys));
    } catch {
      // The company may no longer exist; clearing the cookie is enough.
    }
  }
  jar.delete(SESSION_COOKIE);
}

/** The signed-in employee, or null. Cached per request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const orgId = await currentOrgId();
  if (!orgId) return null;
  const id = (await cookies()).get(SESSION_COOKIE)?.value.split(".")[1];
  const keys = id ? await sessionKeys(id) : [];
  if (!keys.length) return null;
  const db = await orgDb(orgId);
  // One round trip: session, employee, team, office and how many people report to them.
  const rows = await db
    .select({
      e: schema.employees,
      departmentName: schema.departments.name,
      office: schema.offices,
      reportCount: sql<number>`(select count(*) from employees r where r.manager_id = ${schema.employees.id} and r.status != 'exited')`,
    })
    .from(schema.sessions)
    .innerJoin(schema.employees, eq(schema.sessions.employeeId, schema.employees.id))
    .leftJoin(schema.departments, eq(schema.employees.departmentId, schema.departments.id))
    .leftJoin(schema.offices, eq(schema.employees.officeId, schema.offices.id))
    .where(and(inArray(schema.sessions.id, keys), gt(schema.sessions.expiresAt, new Date().toISOString())))
    .limit(1);
  const row = rows[0];
  if (!row || row.e.status === "exited") return null;
  const o = row.office;
  return {
    ...row.e,
    orgId,
    departmentName: row.departmentName,
    reportCount: Number(row.reportCount),
    office: o
      ? { id: o.id, name: o.name, city: o.city, country: o.country, timezone: o.timezone, currency: o.currency, weekend: parseWeekend(o.weekend) }
      : null,
  };
});

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export class ForbiddenError extends Error {
  constructor(message = "You don't have access to do that.") {
    super(message);
  }
}

/* -------- Permissions -------- */

export const isPeopleTeam = (u: { role: Role }) => u.role === "admin" || u.role === "hr";
export const canManagePeople = isPeopleTeam;
/** HR with compensation access, or an admin: can see and change pay company-wide. */
export const hasCompAccess = (u: { role: Role; compAccess: boolean }) => u.role === "admin" || (u.role === "hr" && u.compAccess);
/** Running payroll shows everyone's pay, so it needs compensation access. */
export const canRunPayroll = hasCompAccess;
export const canManageAssets = isPeopleTeam;
export const canRecruit = (u: { role: Role }) => u.role === "recruiter" || isPeopleTeam(u);
export const canPostAnnouncements = (u: { role: Role }) => isPeopleTeam(u) || u.role === "manager";
export const hasReports = (u: CurrentUser) => u.reportCount > 0;
export const canSeeAnalytics = (u: CurrentUser) => isPeopleTeam(u) || u.role === "manager";
export const canManageRoster = (u: CurrentUser) => isPeopleTeam(u) || u.reportCount > 0;

/** Can `user` approve requests (leave, expenses, attendance, swaps) raised by `employee`? */
export function canApproveFor(user: CurrentUser, employee: { id: string; managerId: string | null }) {
  if (employee.id === user.id) return false;
  return employee.managerId === user.id || isPeopleTeam(user);
}

export async function requireRole(check: (u: CurrentUser) => boolean): Promise<CurrentUser> {
  const user = await requireUser();
  if (!check(user)) redirect("/home?denied=1");
  return user;
}

export function assert(condition: unknown, message?: string): asserts condition {
  if (!condition) throw new ForbiddenError(message);
}
