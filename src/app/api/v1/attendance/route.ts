import { and, gte, lte } from "drizzle-orm";
import { apiAuth, dateParam, json } from "@/lib/api-auth";
import { schema } from "@/db/client";

/** Clock-ins between ?from and ?to (default: today), at most 31 days. */
export async function GET(req: Request) {
  const auth = await apiAuth(req);
  if (auth instanceof Response) return auth;
  const q = new URL(req.url).searchParams;
  const today = new Date().toISOString().slice(0, 10);
  const from = dateParam(q.get("from")) ?? today;
  let to = dateParam(q.get("to")) ?? from;
  if (Date.parse(to) - Date.parse(from) > 31 * 86_400_000) to = new Date(Date.parse(from) + 31 * 86_400_000).toISOString().slice(0, 10);
  const a = schema.attendance;
  const rows = await auth.db
    .select({ employeeId: a.employeeId, date: a.date, checkIn: a.checkIn, checkOut: a.checkOut, mode: a.mode })
    .from(a)
    .where(and(gte(a.date, from), lte(a.date, to)));
  return json(rows);
}
