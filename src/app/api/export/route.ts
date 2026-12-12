import { orgStub } from "@/db/client";
import { getCurrentUser } from "@/lib/auth";
import { audit } from "@/lib/queries";

/** Admins download everything their company has stored in HR+, as JSON. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first.", { status: 401 });
  if (user.role !== "admin") return new Response("Only admins can export company data.", { status: 403 });
  const stub = await orgStub(user.orgId);
  const data = await stub.exportAll();
  await audit(user.id, "company.export", "company", user.orgId);
  const name = `hrplus-${user.orgId}-${new Date().toISOString().slice(0, 10)}.json`;
  return new Response(JSON.stringify({ exportedAt: new Date().toISOString(), format: "hrplus-export/1", tables: data }, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "private, no-store",
    },
  });
}
