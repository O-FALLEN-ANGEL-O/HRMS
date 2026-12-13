"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Loader2, Play, CheckCheck, Trash2, Printer, HandCoins } from "lucide-react";
import { addSettlementToPayroll, discardDraft, finalizePayroll, runPayroll } from "@/app/actions/payroll";
import { Button } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { SlowBusy } from "@/components/busy";

export function RunPayroll({ month, country, rerun }: { month: string; country: string; rerun: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const t = useT();
  return (
    <>
      <SlowBusy
        pending={pending}
        after={600}
        label={t("Running payroll")}
        steps={["Loading salaries and leave", "Working out tax and contributions", "Building payslips", "Almost there"]}
      />
      <Button
        variant={rerun ? "outline" : "accent"}
        size="sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await runPayroll(month, country);
            if (r.ok) {
              toast.success(r.message);
              if (r.data?.runId) router.push(`/payroll/${r.data.runId}`);
            } else toast.error(r.error);
          })
        }
      >
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Play aria-hidden />}
        {pending ? t("Calculating…") : rerun ? t("Recalculate") : t("Run payroll")}
      </Button>
    </>
  );
}

export function RunActions({
  runId,
  month,
  country,
  status,
  hasErrors,
}: {
  runId: string;
  month: string;
  country: string;
  status: "draft" | "finalized";
  hasErrors: boolean;
}) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const t = useT();
  if (status === "finalized")
    return (
      <Button variant="outline" onClick={() => window.print()} className="no-print">
        <Printer aria-hidden /> {t("Print register")}
      </Button>
    );
  return (
    <div className="no-print flex flex-wrap gap-2">
      <SlowBusy
        pending={pending}
        after={600}
        label={t("Updating payroll")}
        steps={["Checking every payslip", "Locking the numbers", "Notifying people", "Almost there"]}
      />
      <Button
        variant="ghost"
        disabled={pending}
        onClick={() =>
          confirm(t("Discard this draft? You can run it again any time.")) &&
          start(async () => {
            const r = await discardDraft(runId);
            if (r.ok) {
              toast.success(r.message);
              router.push("/payroll");
            } else toast.error(r.error);
          })
        }
      >
        <Trash2 aria-hidden /> {t("Discard")}
      </Button>
      <RunPayroll month={month} country={country} rerun />
      <Button
        variant="approve"
        disabled={pending || hasErrors}
        title={hasErrors ? t("Fix the errors flagged below first") : undefined}
        onClick={() =>
          confirm(t("Finalize and publish payslips to everyone? This can't be undone.")) &&
          start(async () => {
            const r = await finalizePayroll(runId);
            r.ok ? toast.success(r.message) : toast.error(r.error);
          })
        }
      >
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : <CheckCheck aria-hidden />} {t("Finalize and publish")}
      </Button>
    </div>
  );
}

export function PrintButton() {
  const t = useT();
  return (
    <Button variant="outline" onClick={() => window.print()} className="no-print">
      <Printer aria-hidden /> {t("Print or save as PDF")}
    </Button>
  );
}

export function SettleButton({ employeeId, done }: { employeeId: string; done: boolean }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      disabled={pending || done}
      onClick={() =>
        start(async () => {
          const r = await addSettlementToPayroll(employeeId);
          if (!r.ok) toast.error(r.error);
          else {
            toast.success(r.message);
            router.refresh();
          }
        })
      }
      className="no-print"
    >
      {pending ? <Loader2 className="animate-spin" aria-hidden /> : <HandCoins aria-hidden />} {done ? t("Added to final payroll") : t("Add to final payroll")}
    </Button>
  );
}
