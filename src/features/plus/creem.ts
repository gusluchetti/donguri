/**
 * Creem (creem.io), which sells donguri Plus: it is the seller on the receipt, takes the card
 * and pays the sales tax. This file is all that knows of it: its addresses, its field names and
 * its signature. Without its keys nothing is for sale. How to take it out is in
 * docs/outside-services.md.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import * as z from "zod/mini";
import { cleanEnv } from "~/lib/env";
import { PLANS, type Plan } from "./plus";

const env = (name: string) => cleanEnv(process.env[name]);

const PRODUCT_KEYS: Record<Plan, string> = {
  yearly: "CREEM_PRODUCT_YEARLY",
  monthly: "CREEM_PRODUCT_MONTHLY",
  lifetime: "CREEM_PRODUCT_LIFETIME",
};
const productOf = (plan: Plan) => env(PRODUCT_KEYS[plan]);
const planOf = (product: string) => PLANS.find((plan) => productOf(plan) === product) ?? null;

/** The plans on sale: those with a product, once both keys are set. */
export const plansOnSale = (): Plan[] =>
  env("CREEM_API_KEY") && env("CREEM_WEBHOOK_SECRET") ? PLANS.filter(productOf) : [];
export const isSelling = () => plansOnSale().length > 0;

async function call<T>(
  schema: z.ZodMiniType<T>,
  method: "GET" | "POST",
  path: string,
  body?: object,
): Promise<T> {
  const key = env("CREEM_API_KEY");
  // A test key only works at the test address, where cards are not charged.
  const host = key.startsWith("creem_test_") ? "https://test-api.creem.io" : "https://api.creem.io";
  const response = await fetch(`${host}/v1/${path}`, {
    method,
    headers: { "x-api-key": key, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Creem answered ${response.status} to ${method} ${path}`);
  return schema.parse(await response.json());
}

export interface Offer {
  plan: Plan;
  /** In the currency's smallest unit, tax not included. */
  price: number;
  currency: string;
}

const PRICE_MS = 10 * 60 * 1000;
let offers: { at: number; list: Offer[] } | null = null;

/** The plans on sale with Creem's own prices, so the page never names another. */
export async function offersNow(): Promise<Offer[]> {
  if (offers && Date.now() - offers.at < PRICE_MS) return offers.list;
  const schema = z.object({ price: z.number(), currency: z.string() });
  const list = await Promise.all(
    plansOnSale().map(async (plan) => ({
      plan,
      ...(await call(schema, "GET", `products/${productOf(plan)}`)),
    })),
  );
  offers = { at: Date.now(), list };
  return list;
}

/** Opens a checkout for someone and answers the address to send them to. */
export async function openCheckout(plan: Plan, userId: string, backTo: string): Promise<string> {
  const { checkout_url } = await call(z.object({ checkout_url: z.url() }), "POST", "checkouts", {
    product_id: productOf(plan),
    success_url: backTo,
    metadata: { userId },
  });
  return checkout_url;
}

/** The page at Creem where a customer sees their receipts, changes the card and cancels. */
export async function openPortal(customerId: string): Promise<string> {
  const { customer_portal_link } = await call(
    z.object({ customer_portal_link: z.url() }),
    "POST",
    "customers/billing",
    { customer_id: customerId },
  );
  return customer_portal_link;
}

/** Ends a subscription now: nothing more is charged. */
export async function cancelNow(subscriptionId: string): Promise<void> {
  await call(z.unknown(), "POST", `subscriptions/${subscriptionId}/cancel`, { mode: "immediate" });
}

/** Whether a message is Creem's: it signs the body, as it is sent, with the webhook's secret. */
export function isSigned(body: string, signature: string | null): boolean {
  const secret = env("CREEM_WEBHOOK_SECRET");
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(body).digest();
  const given = Buffer.from(signature, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** What a message from Creem changes, in our own words. */
export type Change = { at: Date } & (
  | {
      type: "paid";
      /** Creem's id of the subscription, or of the checkout for a plan paid once. */
      id: string;
      userId: string;
      customerId: string;
      plan: Plan;
      /** Null for a plan paid once. */
      until: Date | null;
    }
  /** Paid until its date, then over: or (`ending` false) going on after all. */
  | { type: "ending"; id: string; ending: boolean }
  | { type: "ended"; id: string }
  /** The money went back. A plan paid once may only be known by its customer. */
  | { type: "refunded"; ids: string[]; customerId: string; once: boolean }
);

const holder = z.object({ id: z.string() });
const meta = z.optional(z.nullable(z.object({ userId: z.optional(z.string()) })));
const envelope = z.object({ eventType: z.string(), created_at: z.number(), object: z.unknown() });
const subscription = z.object({
  id: z.string(),
  status: z.optional(z.string()),
  product: holder,
  customer: holder,
  metadata: meta,
  current_period_end_date: z.string(),
});
const checkout = z.object({ id: z.string(), product: holder, customer: holder, metadata: meta });
const refund = z.object({
  refund_amount: z.optional(z.number()),
  transaction: z.optional(z.nullable(z.object({ amount_paid: z.optional(z.number()) }))),
  subscription: z.optional(z.nullable(holder)),
  checkout: z.optional(z.nullable(holder)),
  customer: holder,
});

/** Reads a message. Null for one that changes nothing here, such as another product's sale. */
export function readEvent(body: string): Change | null {
  const { eventType, created_at, object } = envelope.parse(JSON.parse(body));
  const at = new Date(created_at);
  switch (eventType) {
    case "subscription.paid": {
      const paid = subscription.parse(object);
      const plan = planOf(paid.product.id);
      const userId = paid.metadata?.userId;
      if (!plan || !userId) return null;
      const until = new Date(paid.current_period_end_date);
      return { type: "paid", at, id: paid.id, userId, customerId: paid.customer.id, plan, until };
    }
    case "checkout.completed": {
      // A subscription's checkout says nothing its first "paid" does not.
      const bought = checkout.parse(object);
      const userId = bought.metadata?.userId;
      if (planOf(bought.product.id) !== "lifetime" || !userId) return null;
      const customerId = bought.customer.id;
      return { type: "paid", at, id: bought.id, userId, customerId, plan: "lifetime", until: null };
    }
    case "subscription.scheduled_cancel":
      return { type: "ending", at, id: holder.parse(object).id, ending: true };
    case "subscription.update": {
      const { id, status } = subscription.parse(object);
      return status === "active" ? { type: "ending", at, id, ending: false } : null;
    }
    case "subscription.canceled":
      return { type: "ended", at, id: holder.parse(object).id };
    case "refund.created":
    case "dispute.created": {
      const back = refund.parse(object);
      // Some of the money back is a kindness, not the end of the plan.
      const paid = back.transaction?.amount_paid;
      if (back.refund_amount !== undefined && paid && back.refund_amount < paid) return null;
      const ids = [back.subscription?.id, back.checkout?.id].filter((id) => id !== undefined);
      return { type: "refunded", at, ids, customerId: back.customer.id, once: !back.subscription };
    }
    default:
      return null;
  }
}
