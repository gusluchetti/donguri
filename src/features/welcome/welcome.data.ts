import { and, eq, isNull } from "drizzle-orm";
import type { getDb } from "~/db";
import { users } from "~/db/schema";
import { saveEntry, trackedStatuses, workFor } from "~/features/entries/entries.data";

type Db = ReturnType<typeof getDb>;

/**
 * Put a title picked in the welcome in the catalog, as done and finished. Null when it is there
 * already or is no title. When it was finished nobody said, so no day is made up: it was not
 * today, and it counts in no year.
 */
export async function addPick(db: Db, userId: string, wikidataId: string) {
  if (wikidataId in (await trackedStatuses(db, userId)) || !(await workFor(db, wikidataId))) {
    return null;
  }
  return saveEntry(db, userId, { wikidataId, status: "done", marks: ["finished"] }, new Date(), {
    completedAt: null,
    loggedAt: null,
  });
}

/** The welcome is over, by its end, by skipping it or by an import, and is not shown again. */
export async function endWelcome(db: Db, userId: string): Promise<void> {
  await db
    .update(users)
    .set({ welcomedAt: new Date() })
    .where(and(eq(users.id, userId), isNull(users.welcomedAt)));
}
