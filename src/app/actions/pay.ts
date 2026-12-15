"use server";

import { requireUser } from "@/lib/auth";
import { payAccess } from "@/lib/pay-access";
import { audit } from "@/lib/queries";

/** Records that someone opened another person's pay. Admins see these in Activity → Pay. */
export async function logPayView(employeeId: string, what: string) {
  const user = await requireUser();
  if (employeeId === user.id) return;
  const access = await payAccess(user);
  if (!access.canSee(employeeId)) return;
  await audit(user.id, "pay.view", "employee", employeeId, { what: String(what).slice(0, 40) });
}
