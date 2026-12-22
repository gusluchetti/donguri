import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "~/db";
import { users } from "~/db/schema";
import { mergeUsers, signInWithIdentity } from "~/features/auth/auth.store";
import type { Change } from "./creem";
import { applyChange, currentPurchase, openSubscriptions } from "./plus.data";

const db = getDb();
const made: string[] = [];
const person = async () => {
  const { userId } = await signInWithIdentity(db, {
    provider: "google",
    subject: `plus-test-${crypto.randomUUID()}`,
    handle: "plus",
  });
  made.push(userId);
  return userId;
};
afterAll(() => db.delete(users).where(inArray(users.id, made)));

const day = (text: string) => new Date(`${text}T00:00:00Z`);
let ann: string;
const paid = (
  at: string,
  until: string | null,
  over: Partial<{ id: string; userId: string }> = {},
) =>
  ({
    type: "paid",
    at: day(at),
    id: `sub_${ann}`,
    userId: ann,
    customerId: `cust_${ann}`,
    plan: until ? "monthly" : "lifetime",
    until: until && day(until),
    ...over,
  }) as Change;
const has = async (on: string, userId = ann) =>
  (await currentPurchase(db, userId, day(on))) !== null;

describe("purchases", () => {
  beforeAll(async () => {
    ann = await person();
  });

  it("last as long as they are paid for, and a few days more", async () => {
    expect(await has("2026-01-02")).toBe(false);
    expect(await applyChange(db, paid("2026-01-01", "2026-02-01"))).toBe(true);
    expect(await has("2026-02-03")).toBe(true);
    expect(await has("2026-02-05")).toBe(false);
  });

  it("take a message twice, or late, as said once and in order", async () => {
    await applyChange(db, paid("2026-02-01", "2026-03-01"));
    await applyChange(db, paid("2026-02-01", "2026-03-01"));
    await applyChange(db, paid("2026-01-01", "2026-02-01"));
    expect(await has("2026-02-20")).toBe(true);
  });

  it("say when they are ending, and go on when that is taken back", async () => {
    const id = `sub_${ann}`;
    await applyChange(db, { type: "ending", at: day("2026-02-05"), id, ending: true });
    expect(await currentPurchase(db, ann, day("2026-02-06"))).toMatchObject({ ending: true });
    await applyChange(db, { type: "ending", at: day("2026-02-06"), id, ending: false });
    expect(await currentPurchase(db, ann, day("2026-02-06"))).toMatchObject({ ending: false });
  });

  it("follow a person into another account, renewals too", async () => {
    const into = await person();
    await mergeUsers(db, ann, into);
    // Creem still names the account that is gone.
    await applyChange(db, paid("2026-03-01", "2026-04-01"));
    expect(await has("2026-03-20", into)).toBe(true);
    expect(await openSubscriptions(db, into)).toEqual([`sub_${ann}`]);
    await applyChange(db, { type: "ended", at: day("2026-03-02"), id: `sub_${ann}` });
    expect(await has("2026-03-20", into)).toBe(false);
    expect(await openSubscriptions(db, into)).toEqual([]);
  });

  it("bought once last until the money goes back, found by the customer if need be", async () => {
    const bob = await person();
    const customerId = `cust_${ann}`;
    await applyChange(db, paid("2026-01-01", null, { id: `ch_${bob}`, userId: bob }));
    expect(await has("2099-01-01", bob)).toBe(true);
    expect(await openSubscriptions(db, bob)).toEqual([]);
    const refund = { type: "refunded", at: day("2026-01-05"), ids: ["ch_unknown"], customerId };
    expect(await applyChange(db, { ...refund, once: false } as Change)).toBe(false);
    expect(await applyChange(db, { ...refund, once: true } as Change)).toBe(true);
    expect(await has("2026-01-06", bob)).toBe(false);
  });

  it("for an account that is gone are let go of", async () => {
    expect(
      await applyChange(db, paid("2026-01-01", "2026-02-01", { id: "sub_x", userId: "gone" })),
    ).toBe(true);
  });
});
