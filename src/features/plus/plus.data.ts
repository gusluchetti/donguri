/** Who has Plus: reads and writes of `creem_purchases`. Server-side only. */
import { and, desc, eq, gt, inArray, isNull, lte, or, type SQL } from "drizzle-orm";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import type { getDb } from "~/db";
import { creemPurchases, users } from "~/db/schema";
import type { Change } from "./creem";
import type { Plan } from "./plus";

type Db = Pick<ReturnType<typeof getDb>, "insert" | "select" | "update">;

/** A payment that is late, or a message about it that is, does not take the extras at once. */
const GRACE_MS = 3 * 24 * 60 * 60 * 1000;

export interface Purchase {
  id: string;
  plan: Plan;
  customerId: string;
  /** Null for a plan paid once. */
  paidUntil: Date | null;
  /** Canceled, and over once what is paid for has passed. */
  ending: boolean;
}

/** The purchase that gives someone Plus now, or null. One paid once comes before any other. */
export async function currentPurchase(
  db: Db,
  userId: string,
  now: Date = new Date(),
): Promise<Purchase | null> {
  const { id, plan, customerId, paidUntil, ending, ended } = creemPurchases;
  const [row] = await db
    .select({ id, plan, customerId, paidUntil, ending })
    .from(creemPurchases)
    .where(
      and(
        eq(creemPurchases.userId, userId),
        eq(ended, false),
        or(isNull(paidUntil), gt(paidUntil, new Date(now.getTime() - GRACE_MS))),
      ),
    )
    // Postgres puts nulls first when it counts down.
    .orderBy(desc(paidUntil))
    .limit(1);
  return row ?? null;
}

/** The subscriptions that would still charge someone. */
export async function openSubscriptions(db: Db, userId: string): Promise<string[]> {
  const rows = await db
    .select({ id: creemPurchases.id, paidUntil: creemPurchases.paidUntil })
    .from(creemPurchases)
    .where(and(eq(creemPurchases.userId, userId), eq(creemPurchases.ended, false)));
  return rows.flatMap((row) => (row.paidUntil ? [row.id] : []));
}

/**
 * Writes down what a message from Creem says. Messages come more than once and out of order, so
 * one older than what a purchase already knows changes nothing. False when it is about a
 * purchase not heard of yet: Creem sends it again later.
 */
export async function applyChange(db: Db, change: Change): Promise<boolean> {
  const { eventAt } = creemPurchases;
  const newer = lte(eventAt, change.at);
  /** Changes the purchases `where` finds, unless they know better. False when it finds none. */
  const known = async (where: SQL | undefined, set: PgUpdateSetSource<typeof creemPurchases>) => {
    const rows = await db.select({ id: creemPurchases.id }).from(creemPurchases).where(where);
    await db
      .update(creemPurchases)
      .set({ ...set, eventAt: change.at })
      .where(and(where, newer));
    return rows.length > 0;
  };

  if (change.type === "paid") {
    const { id, userId, customerId, plan, until, at } = change;
    const values = { customerId, plan, paidUntil: until, ending: false, ended: false, eventAt: at };
    // Known already, it stays with whom it is with: an account folded into another took it along.
    if (await known(eq(creemPurchases.id, id), values)) return true;
    const [user] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId));
    // The account is gone. Nothing to give, and sending this again would not help.
    if (user) {
      await db
        .insert(creemPurchases)
        .values({ id, userId, ...values })
        // The same message twice at once.
        .onConflictDoNothing();
    }
    return true;
  }

  if (change.type === "ending") {
    return known(eq(creemPurchases.id, change.id), { ending: change.ending });
  }
  if (change.type === "ended") return known(eq(creemPurchases.id, change.id), { ended: true });
  if (change.ids.length && (await known(inArray(creemPurchases.id, change.ids), { ended: true }))) {
    return true;
  }
  if (!change.once) return false;
  return known(
    and(eq(creemPurchases.customerId, change.customerId), eq(creemPurchases.plan, "lifetime")),
    { ended: true },
  );
}
