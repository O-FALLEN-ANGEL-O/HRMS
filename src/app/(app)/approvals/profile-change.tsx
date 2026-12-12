"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { decideProfileChange } from "@/app/actions/account";
import { Button } from "@/components/ui";
import { useT } from "@/lib/i18n/client";

export function ProfileChangeButtons({ id }: { id: string }) {
  const t = useT();
  const [pending, start] = useTransition();
  const go = (d: "approved" | "rejected") =>
    start(async () => {
      const r = await decideProfileChange(id, d);
      if (r.ok) toast.success(r.message);
      else toast.error(r.error);
    });
  return (
    <span className="flex gap-2">
      <Button size="sm" variant="approve" disabled={pending} onClick={() => go("approved")}>
        {t("Approve")}
      </Button>
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => go("rejected")}>
        {t("Decline")}
      </Button>
    </span>
  );
}
