"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assert, requireUser } from "@/lib/auth";
import { run, UserError } from "@/lib/action";
import { audit } from "@/lib/queries";
import { throttle } from "@/lib/ratelimit";
import { planState } from "@/lib/billing";
import { saveBilling } from "@/db/control";
import { FREE_LIMIT } from "@/lib/plans";
import { billingConfigured, cancelSubscription, createSubscription, razorpayPlanId } from "@/lib/razorpay";
import { CONTACT } from "@/lib/site-facts";
import { isTimeout } from "@/lib/deadline";

/** Starts a Growth subscription on Razorpay's hosted page. Admins only. */
export async function startUpgrade(yearly: boolean) {
  return run<{ url: string }>(async (t) => {
    const user = await requireUser();
    assert(user.role === "admin", t("Only an admin can change the plan."));
    await throttle("slow", "startUpgrade", user.id);
    const s = await planState(user.orgId);
    if (s.plan === "growth" || s.plan === "enterprise")
      throw new UserError(t("You're already on {plan}.", { plan: s.plan === "growth" ? "Growth" : "Enterprise" }));
    const planId = await razorpayPlanId(s.currency, z.boolean().parse(yearly));
    if (!(await billingConfigured()) || !planId)
      throw new UserError(t("Online payment isn't switched on yet. Email {email} and we'll move you to Growth today.", { email: CONTACT.email }));
    const quantity = Math.max(FREE_LIMIT + 1, s.active);
    // Creating the subscription charges nothing (that happens on Razorpay's page), so a
    // timeout here is safe to retry; a late reply only leaves an unused subscription.
    const sub = await createSubscription(planId, quantity, user.orgId, yearly).catch((e) => {
      if (isTimeout(e)) throw new UserError(t("Razorpay didn't answer in time. Nothing was charged; try again in a minute."));
      throw e;
    });
    if (!sub.short_url) throw new UserError(t("Razorpay didn't return a payment page. Try again in a minute."));
    await saveBilling(user.orgId, {
      plan: "growth",
      status: "created",
      period: yearly ? "yearly" : "monthly",
      currency: s.currency,
      seats: quantity,
      provider_sub_id: sub.id,
    });
    await audit(user.id, "billing.checkout", "company", user.orgId, { yearly, quantity });
    return { data: { url: sub.short_url } };
  });
}

/** Cancels at the end of the paid period; the company drops to Free then. */
export async function cancelPlan() {
  return run(async (t) => {
    const user = await requireUser();
    assert(user.role === "admin", t("Only an admin can change the plan."));
    const s = await planState(user.orgId);
    if (!s.billing?.provider_sub_id || s.billing.status !== "active") throw new UserError(t("There's no paid plan to cancel."));
    await cancelSubscription(s.billing.provider_sub_id);
    await saveBilling(user.orgId, { cancel_at_period_end: 1 });
    await audit(user.id, "billing.cancel", "company", user.orgId);
    revalidatePath("/settings/billing");
    return { message: t("Cancelled. Growth stays on until the end of this billing period, then you move to Free.") };
  });
}
