import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cancelNow, isSelling, isSigned, openCheckout, plansOnSale, readEvent } from "./creem";

beforeEach(() => {
  vi.stubEnv("CREEM_API_KEY", "creem_test_key");
  vi.stubEnv("CREEM_WEBHOOK_SECRET", "whsec");
  vi.stubEnv("CREEM_PRODUCT_YEARLY", "prod_year");
  vi.stubEnv("CREEM_PRODUCT_MONTHLY", "");
  vi.stubEnv("CREEM_PRODUCT_LIFETIME", "prod_life");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const AT = 1_728_734_327_355;
const at = new Date(AT);
const event = (eventType: string, object: object) =>
  JSON.stringify({ id: "evt_1", eventType, created_at: AT, object });
// Shaped as the samples on docs.creem.io/code/webhooks.
const subscription = {
  id: "sub_1",
  object: "subscription",
  product: { id: "prod_year", name: "Plus" },
  customer: { id: "cust_1", email: "someone@example.com" },
  status: "active",
  current_period_end_date: "2027-12-22T00:00:00.000Z",
  metadata: { userId: "u1" },
};
const checkout = {
  id: "ch_1",
  object: "checkout",
  product: { id: "prod_life" },
  customer: { id: "cust_1" },
  metadata: { userId: "u1" },
};

describe("what is on sale", () => {
  it("is each plan with a product, once both keys are there", () => {
    expect(plansOnSale()).toEqual(["yearly", "lifetime"]);
    vi.stubEnv("CREEM_WEBHOOK_SECRET", "");
    expect(isSelling()).toBe(false);
  });
});

describe("isSigned", () => {
  const body = event("subscription.paid", subscription);
  const sign = (secret: string) => createHmac("sha256", secret).update(body).digest("hex");
  it("takes Creem's signature and no other", () => {
    expect(isSigned(body, sign("whsec"))).toBe(true);
    expect(isSigned(`${body} `, sign("whsec"))).toBe(false);
    expect(isSigned(body, sign("other"))).toBe(false);
    expect(isSigned(body, "not hex")).toBe(false);
    expect(isSigned(body, null)).toBe(false);
  });
  it("takes none while there is no secret", () => {
    vi.stubEnv("CREEM_WEBHOOK_SECRET", "");
    expect(isSigned(body, sign(""))).toBe(false);
  });
});

describe("readEvent", () => {
  it("reads a paid subscription, with whose it is and until when", () => {
    expect(readEvent(event("subscription.paid", subscription))).toEqual({
      type: "paid",
      at,
      id: "sub_1",
      userId: "u1",
      customerId: "cust_1",
      plan: "yearly",
      until: new Date("2027-12-22"),
    });
  });

  it("gives nothing for a subscription that is only active, or for another product", () => {
    expect(readEvent(event("subscription.active", subscription))).toBeNull();
    const other = { ...subscription, product: { id: "prod_other" } };
    expect(readEvent(event("subscription.paid", other))).toBeNull();
    expect(readEvent(event("subscription.paid", { ...subscription, metadata: null }))).toBeNull();
  });

  it("reads a lifetime from its checkout, and leaves a subscription's checkout to its payment", () => {
    expect(readEvent(event("checkout.completed", checkout))).toMatchObject({
      type: "paid",
      id: "ch_1",
      plan: "lifetime",
      until: null,
    });
    const yearly = { ...checkout, product: { id: "prod_year" } };
    expect(readEvent(event("checkout.completed", yearly))).toBeNull();
  });

  it("reads a cancel that waits, one taken back, and one that is final", () => {
    const read = (type: string, object: object = subscription) => readEvent(event(type, object));
    expect(read("subscription.scheduled_cancel")).toMatchObject({ type: "ending", ending: true });
    expect(read("subscription.update")).toMatchObject({ type: "ending", ending: false });
    expect(read("subscription.update", { ...subscription, status: "past_due" })).toBeNull();
    expect(read("subscription.canceled")).toMatchObject({ type: "ended", id: "sub_1" });
    expect(read("subscription.past_due")).toBeNull();
    expect(read("subscription.expired")).toBeNull();
  });

  it("ends a plan when all of the money goes back, not some of it", () => {
    const back = (refund_amount: number) =>
      readEvent(
        event("refund.created", {
          refund_amount,
          transaction: { amount_paid: 3000 },
          subscription: { id: "sub_1", product: "prod_year", customer: "cust_1" },
          checkout: { id: "ch_9" },
          customer: { id: "cust_1" },
        }),
      );
    expect(back(3000)).toMatchObject({ type: "refunded", ids: ["sub_1", "ch_9"], once: false });
    expect(back(500)).toBeNull();
    const dispute = { amount: 1, checkout: { id: "ch_1" }, customer: { id: "cust_1" } };
    expect(readEvent(event("dispute.created", dispute))).toMatchObject({
      ids: ["ch_1"],
      once: true,
    });
  });
});

describe("asking Creem", () => {
  it("uses the address the key is for, and names the buyer only by our id", async () => {
    const fetched = vi.fn(async () => Response.json({ checkout_url: "https://creem.io/c/1" }));
    vi.stubGlobal("fetch", fetched);
    expect(await openCheckout("yearly", "u1", "https://x.test/plus")).toBe("https://creem.io/c/1");
    const [url, init] = fetched.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://test-api.creem.io/v1/checkouts");
    expect(JSON.parse(String(init.body))).toEqual({
      product_id: "prod_year",
      success_url: "https://x.test/plus",
      metadata: { userId: "u1" },
    });
    vi.stubEnv("CREEM_API_KEY", "creem_live");
    await openCheckout("yearly", "u1", "https://x.test/plus");
    expect((fetched.mock.calls[1] as unknown as [string])[0]).toBe(
      "https://api.creem.io/v1/checkouts",
    );
  });

  it("throws when a subscription could not be canceled", async () => {
    vi.stubGlobal("fetch", async () => new Response("no", { status: 500 }));
    await expect(cancelNow("sub_1")).rejects.toThrow("500");
  });
});
