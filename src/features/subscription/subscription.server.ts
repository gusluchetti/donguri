import { eq } from "drizzle-orm";
import { getDb } from "~/db";
import { subscriptions } from "~/db/schema";

export async function getUserSubscription(userId: string) {
  const db = getDb();
  const [row] = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.userId, userId))
    .limit(1);
  return row ?? null;
}
