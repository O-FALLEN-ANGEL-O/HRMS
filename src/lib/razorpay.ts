import "server-only";
import { getEnv } from "@/db/client";
import { callSignal } from "./deadline";

/**
 * Razorpay Subscriptions over its REST API (no SDK, no client script: people pay on Razorpay's
 * hosted page). Off until RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET and the
 * plan ids are set as Worker secrets; see DEPLOY.md → Billing.
 */
type Env = {
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
  RAZORPAY_PLAN_INR_MONTHLY?: string;
  RAZORPAY_PLAN_INR_YEARLY?: string;
  RAZORPAY_PLAN_USD_MONTHLY?: string;
  RAZORPAY_PLAN_USD_YEARLY?: string;
};

async function env() {
  return (await getEnv()) as unknown as Env;
}

export async function razorpayPlanId(currency: "INR" | "USD", yearly: boolean) {
  const e = await env();
  if (!e.RAZORPAY_KEY_ID || !e.RAZORPAY_KEY_SECRET) return null;
  return (
    (yearly
      ? currency === "INR"
        ? e.RAZORPAY_PLAN_INR_YEARLY
        : e.RAZORPAY_PLAN_USD_YEARLY
      : currency === "INR"
        ? e.RAZORPAY_PLAN_INR_MONTHLY
        : e.RAZORPAY_PLAN_USD_MONTHLY) ?? null
  );
}

export async function billingConfigured() {
  const e = await env();
  return !!(e.RAZORPAY_KEY_ID && e.RAZORPAY_KEY_SECRET && e.RAZORPAY_WEBHOOK_SECRET && (e.RAZORPAY_PLAN_INR_MONTHLY || e.RAZORPAY_PLAN_USD_MONTHLY));
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const e = await env();
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method,
    headers: { authorization: `Basic ${btoa(`${e.RAZORPAY_KEY_ID}:${e.RAZORPAY_KEY_SECRET}`)}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: callSignal(15_000),
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { description?: string } };
  if (!res.ok) throw new Error(`Razorpay ${res.status}: ${json.error?.description ?? "request failed"}`);
  return json;
}

export type RzSubscription = {
  id: string;
  status: string;
  short_url?: string;
  current_end?: number | null;
  quantity?: number;
  plan_id: string;
  notes?: Record<string, string>;
};

export function createSubscription(planId: string, quantity: number, orgId: string, yearly: boolean) {
  return call<RzSubscription>("POST", "/subscriptions", {
    plan_id: planId,
    quantity,
    total_count: yearly ? 10 : 120,
    customer_notify: 1,
    notes: { org_id: orgId },
  });
}

export const cancelSubscription = (id: string) => call<RzSubscription>("POST", `/subscriptions/${encodeURIComponent(id)}/cancel`, { cancel_at_cycle_end: 1 });

export const updateQuantity = (id: string, quantity: number) =>
  call<RzSubscription>("PATCH", `/subscriptions/${encodeURIComponent(id)}`, { quantity, schedule_change_at: "cycle_end" });

export type RzInvoice = { id: string; status: string; amount_paid: number; amount: number; currency: string; issued_at: number | null; short_url?: string };
export async function listInvoices(subscriptionId: string): Promise<RzInvoice[]> {
  const r = await call<{ items: RzInvoice[] }>("GET", `/invoices?subscription_id=${encodeURIComponent(subscriptionId)}&count=24`);
  return r.items ?? [];
}

/** Checks Razorpay's webhook signature: hex HMAC-SHA256 of the raw body, compared in constant time. */
export async function verifyWebhook(body: string, signature: string | null): Promise<boolean> {
  const secret = (await env()).RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)));
  const hex = [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (hex.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}
