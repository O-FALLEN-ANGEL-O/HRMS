import { and, gte, lte } from "drizzle-orm";
import { apiAuth, dateParam, json } from "@/lib/api-auth";
import { schema } from "@/db/client";

/** Leave requests overlapping ?from=YYYY-MM-DD&to=YYYY-MM-DD (default: this month). */
export async function GET(req: Request) {
  const auth = await apiAuth(req);
  if (auth instanceof Response) return auth;
  const q = new URL(req.url).searchParams;
  const today = new Date().toISOString().slice(0, 10);
  const from = dateParam(q.get("from")) ?? `${today.slice(0, 7)}-01`;
  const to = dateParam(q.get("to")) ?? `${today.slice(0, 7)}-31`;
  const l = schema.leaveRequests;
  const rows = await auth.db
    .select({ id: l.id, employeeId: l.employeeId, leaveTypeId: l.leaveTypeId, startDate: l.startDate, endDate: l.endDate, days: l.days, status: l.status })
    .from(l)
    .where(and(lte(l.startDate, to), gte(l.endDate, from)));
  return json(rows);
}
