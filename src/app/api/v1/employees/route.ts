import { apiAuth, json } from "@/lib/api-auth";
import { schema } from "@/db/client";

/** Everyone in the company, without private details (no bank, tax, address or passwords). */
export async function GET(req: Request) {
  const auth = await apiAuth(req);
  if (auth instanceof Response) return auth;
  const e = schema.employees;
  const rows = await auth.db
    .select({
      id: e.id,
      code: e.code,
      name: e.name,
      email: e.email,
      title: e.title,
      role: e.role,
      departmentId: e.departmentId,
      managerId: e.managerId,
      officeId: e.officeId,
      employmentType: e.employmentType,
      status: e.status,
      joinedOn: e.joinedOn,
      exitOn: e.exitOn,
    })
    .from(e);
  return json(rows);
}
