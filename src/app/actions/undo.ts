"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db/client";
import { requireUser } from "@/lib/auth";
import { run, UserError } from "@/lib/action";
import { audit } from "@/lib/queries";
import { purgeOrgConfig } from "@/lib/org";
import { unstash, UNDO_MINUTES } from "@/lib/trash";

/** Undo a delete: puts back what this person deleted in the last few minutes. */
export async function undoDelete(trashId: string) {
  return run(async (t) => {
    const user = await requireUser();
    const id = z.string().regex(/^trash_[A-Za-z0-9_-]{6,40}$/).parse(trashId);
    const db = await getDb();
    const restored = await unstash(db, user.id, id);
    if (!restored) throw new UserError(t("Too late to undo: that was more than {n} minutes ago.", { n: UNDO_MINUTES }));
    await audit(user.id, "undo.delete", restored.join(","), id);
    if (restored.some((r) => ["policies", "holidays", "departments", "offices", "leave_types"].includes(r))) await purgeOrgConfig();
    revalidatePath("/", "layout");
    return { message: t("Restored.") };
  });
}
