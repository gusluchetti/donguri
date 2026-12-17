import { and, eq, notExists, sql } from "drizzle-orm";
import type { getDb } from "~/db";
import { entries, users, works } from "~/db/schema";
import { averageRating, doneIn } from "~/features/entries/entries.stats";
import { type SharedCard, shareNameFrom } from "./share";

type Db = ReturnType<typeof getDb>;

/** How many people may want the same name before sharing gives up. */
const NAME_TRIES = 50;

/**
 * Makes a person's card public and says the name in its address. The name is their handle; when
 * someone else's card has it already (the same handle at another service), it gets a number.
 * Sharing again keeps the name they have.
 */
export async function startSharing(db: Db, userId: string): Promise<string> {
  const [user] = await db
    .select({ handle: users.handle, shareName: users.shareName })
    .from(users)
    .where(eq(users.id, userId));
  if (!user) throw new Error("No such account.");
  if (user.shareName) return user.shareName;

  const base = shareNameFrom(user.handle);
  for (let n = 1; n <= NAME_TRIES; n++) {
    const name = n === 1 ? base : `${base}-${n}`;
    const taken = db.select({ one: sql`1` }).from(users).where(eq(users.shareName, name));
    const [set] = await db
      .update(users)
      .set({ shareName: name })
      .where(and(eq(users.id, userId), notExists(taken)))
      .returning({ shareName: users.shareName });
    if (set) return name;
  }
  throw new Error("No free name for this card.");
}

/** Takes the card down. Its address answers 404 from now on, and the name is free again. */
export async function stopSharing(db: Db, userId: string): Promise<void> {
  await db.update(users).set({ shareName: null }).where(eq(users.id, userId));
}

/**
 * The card at a name, or null when nobody shares under it. The figures are counted the way the
 * profile counts them: entries whose title is in the catalog, by the same functions.
 */
export async function sharedCard(
  db: Db,
  name: string,
  now: Date = new Date(),
): Promise<SharedCard | null> {
  const [user] = await db
    .select({
      id: users.id,
      handle: users.handle,
      since: sql<number | null>`extract(year from ${users.createdAt})::int`,
    })
    .from(users)
    .where(eq(users.shareName, name));
  if (!user) return null;

  const rows = await db
    .select({ status: entries.status, rating: entries.rating, completedAt: entries.completedAt })
    .from(entries)
    .innerJoin(works, eq(works.wikidataId, entries.wikidataId))
    .where(eq(entries.userId, user.id));
  const year = now.getUTCFullYear();
  return {
    name,
    handle: user.handle,
    since: user.since,
    titles: rows.length,
    done: rows.filter((row) => row.status === "done").length,
    average: averageRating(rows),
    thisYear: doneIn(rows, year).length,
    year,
  };
}
