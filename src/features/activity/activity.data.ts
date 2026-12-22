/** The table of active days: reads and writes of `activity_days`. Server-side only. */
import { asc, eq, sql } from "drizzle-orm";
import type { getDb } from "~/db";
import { activityDays } from "~/db/schema";
import type { ActiveDay } from "./activity";

type Db = Pick<ReturnType<typeof getDb>, "insert" | "select">;

/** One more change to someone's catalog on a day. */
export async function addActivity(db: Db, userId: string, day: string): Promise<void> {
  await db
    .insert(activityDays)
    .values({ userId, day })
    .onConflictDoUpdate({
      target: [activityDays.userId, activityDays.day],
      set: { changes: sql`${activityDays.changes} + 1` },
    });
}

/** Every day someone changed their catalog, oldest first. */
export async function activeDays(db: Db, userId: string): Promise<ActiveDay[]> {
  const rows = await db
    .select({ day: activityDays.day, changes: activityDays.changes })
    .from(activityDays)
    .where(eq(activityDays.userId, userId))
    .orderBy(asc(activityDays.day));
  return rows.map(({ day, changes }) => [day, changes]);
}
