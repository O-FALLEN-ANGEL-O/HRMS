import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { getCurrentUser, isPeopleTeam } from "@/lib/auth";

/** A clock-in selfie. Only the person, their manager and the People team can see it. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first.", { status: 401 });
  const { id } = await params;
  const db = await getDb();
  const row = await db
    .select({ selfie: schema.attendance.selfie, employeeId: schema.attendance.employeeId, managerId: schema.employees.managerId })
    .from(schema.attendance)
    .innerJoin(schema.employees, eq(schema.attendance.employeeId, schema.employees.id))
    .where(eq(schema.attendance.id, id))
    .limit(1);
  const r = row[0];
  if (!r?.selfie || !(r.employeeId === user.id || r.managerId === user.id || isPeopleTeam(user))) return new Response("Not found", { status: 404 });
  const m = /^data:image\/jpeg;base64,(.+)$/.exec(r.selfie);
  if (!m) return new Response("Not found", { status: 404 });
  return new Response(
    Uint8Array.from(atob(m[1]!), (c) => c.charCodeAt(0)),
    {
      headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" },
    },
  );
}
