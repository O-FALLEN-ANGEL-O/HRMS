import { billingBySubscription, getBilling, orgExists, saveBilling, type BillingRow } from "@/db/control";
import { verifyWebhook } from "@/lib/razorpay";

/**
 * Razorpay subscription webhook. Signed with RAZORPAY_WEBHOOK_SECRET; anything unsigned or
 * unknown is refused. Each event sets the company's plan from Razorpay's own status, so events
 * arriving twice or out of order end in the same place.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 200_000) return new Response("Too large", { status: 413 });
  if (!(await verifyWebhook(raw, req.headers.get("x-razorpay-signature")))) return new Response("Bad signature", { status: 401 });
  let event: { event?: string; payload?: { subscription?: { entity?: Record<string, unknown> } } };
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  const sub = event.payload?.subscription?.entity as
    { id?: string; status?: string; current_end?: number | null; quantity?: number; notes?: Record<string, string> } | undefined;
  if (!sub?.id) return Response.json({ ignored: event.event ?? "unknown" });

  const known = await billingBySubscription(sub.id);
  const orgId = known?.org_id ?? sub.notes?.org_id;
  if (!orgId || !(await orgExists(orgId))) return Response.json({ ignored: "unknown company" });
  const current = known ?? (await getBilling(orgId));
  // Only the subscription this company started may change its plan.
  if (current?.provider_sub_id && current.provider_sub_id !== sub.id) return Response.json({ ignored: "other subscription" });

  const map: Record<string, Pick<BillingRow, "plan" | "status">> = {
    created: { plan: "growth", status: "created" },
    authenticated: { plan: "growth", status: "active" },
    active: { plan: "growth", status: "active" },
    pending: { plan: "growth", status: "past_due" },
    halted: { plan: "free", status: "cancelled" },
    cancelled: { plan: "free", status: "cancelled" },
    completed: { plan: "free", status: "cancelled" },
    expired: { plan: "free", status: "cancelled" },
  };
  const next = map[sub.status ?? ""];
  if (!next) return Response.json({ ignored: sub.status });
  await saveBilling(orgId, {
    ...next,
    provider_sub_id: sub.id,
    seats: sub.quantity ?? current?.seats ?? 0,
    current_period_end: sub.current_end ? new Date(sub.current_end * 1000).toISOString() : (current?.current_period_end ?? null),
    ...(next.status === "cancelled" ? { cancel_at_period_end: 0 } : {}),
  });
  return Response.json({ ok: true });
}
