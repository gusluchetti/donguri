import { and, arrayContains, desc, eq, inArray, notExists, sql } from "drizzle-orm";
import type { getDb } from "~/db";
import { entries, userIdentities, users, works } from "~/db/schema";
import { activeDays } from "~/features/activity/activity.data";
import { catalogOf } from "~/features/entries/entries.catalog";
import { doneIn, genreFigures, ratingCounts, typeCounts } from "~/features/entries/entries.stats";
import { reviewOf } from "~/features/stats/stats";
import { m } from "~/paraglide/messages";
import { type SharedCard, type SharedYear, shareNameFrom } from "./share";

type Db = ReturnType<typeof getDb>;

/** How many people may want the same name before sharing gives up. */
const NAME_TRIES = 50;

/**
 * The handle a card may show: the one at Bluesky, else the one at GitHub. A Google handle is
 * the start of an email address, so someone with no other sign-in has none to show. Read from
 * the sign-ins, because the handle on the account is that of whichever was used last.
 */
async function publicHandle(db: Db, userId: string): Promise<string | null> {
  const signIns = await db
    .select({ provider: userIdentities.provider, handle: userIdentities.handle })
    .from(userIdentities)
    .where(
      and(
        eq(userIdentities.userId, userId),
        inArray(userIdentities.provider, ["atproto", "github"]),
      ),
    )
    .orderBy(userIdentities.provider, userIdentities.createdAt);
  return signIns.find((signIn) => signIn.handle)?.handle ?? null;
}

/** A name that says nothing of its owner, for a card with no handle to show. */
const plainName = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => (n % 36).toString(36)).join("");

/**
 * Makes a person's card public and says the name in its address. The name is their handle; when
 * someone else's card has it already (the same handle at another service), it gets a number.
 * Sharing again keeps the name they have.
 */
export async function startSharing(db: Db, userId: string): Promise<string> {
  const [user] = await db
    .select({ shareName: users.shareName })
    .from(users)
    .where(eq(users.id, userId));
  if (!user) throw new Error("No such account.");
  if (user.shareName) return user.shareName;

  const handle = await publicHandle(db, userId);
  for (let n = 1; n <= NAME_TRIES; n++) {
    const base = handle ? shareNameFrom(handle) : plainName();
    const name = n === 1 || !handle ? base : `${base}-${n}`;
    const taken = db.select({ one: sql`1` }).from(users).where(eq(users.shareName, name));
    const [set] = await db
      .update(users)
      .set({ shareName: name })
      .where(and(eq(users.id, userId), notExists(taken)))
      .returning({ shareName: users.shareName });
    if (set) return name;
  }
  throw new Error(m.no_free_name_for_this_card());
}

/**
 * Takes the card down, and every shared year with it. Their addresses answer 404 from now on,
 * and the name is free again.
 */
export async function stopSharing(db: Db, userId: string): Promise<void> {
  await db.update(users).set({ shareName: null, sharedYears: [] }).where(eq(users.id, userId));
}

/**
 * Makes one year in review public, under the card's name: the card is shared too, if it was not.
 * Says the name.
 */
export async function startSharingYear(db: Db, userId: string, year: number): Promise<string> {
  const name = await startSharing(db, userId);
  await db
    .update(users)
    .set({ sharedYears: sql`array_append(array_remove(${users.sharedYears}, ${year}), ${year})` })
    .where(eq(users.id, userId));
  return name;
}

/** Takes one year down. The card stays: it is stopped where it is shared, on the profile. */
export async function stopSharingYear(db: Db, userId: string, year: number): Promise<void> {
  await db
    .update(users)
    .set({ sharedYears: sql`array_remove(${users.sharedYears}, ${year})` })
    .where(eq(users.id, userId));
}

/**
 * The year in review at a name, or null when its owner does not share it. The figures are those
 * of their own page. Of a title, only what a poster and its rating need goes out: never a note.
 */
export async function sharedYear(
  db: Db,
  name: string,
  year: number,
  now: Date = new Date(),
): Promise<SharedYear | null> {
  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.shareName, name), arrayContains(users.sharedYears, [year])));
  if (!user) return null;
  const [entries, days, handle] = await Promise.all([
    catalogOf(db, user.id, { news: false, seasons: false }),
    activeDays(db, user.id),
    publicHandle(db, user.id),
  ]);
  const { best, ...figures } = reviewOf(entries, days, now.toISOString().slice(0, 10), year);
  return {
    name,
    handle,
    year,
    ...figures,
    best: best.map((entry) => ({
      wikidataId: entry.workWikidataId,
      title: entry.workTitle ?? entry.workWikidataId,
      type: entry.type,
      year: entry.startYear,
      genre: entry.genre,
      posterUrl: entry.posterUrl,
      rating: entry.rating,
    })),
  };
}

/**
 * The card at a name, or null when nobody shares under it. Counted the way the profile counts:
 * entries whose title is in the catalog, by the same functions.
 */
export async function sharedCard(
  db: Db,
  name: string,
  now: Date = new Date(),
): Promise<SharedCard | null> {
  const [user] = await db
    .select({ id: users.id, since: sql<number | null>`extract(year from ${users.createdAt})::int` })
    .from(users)
    .where(eq(users.shareName, name));
  if (!user) return null;

  const rows = await db
    .select({
      status: entries.status,
      rating: entries.rating,
      completedAt: entries.completedAt,
      times: entries.times,
      title: works.title,
      type: works.type,
      genreIds: works.genres,
    })
    .from(entries)
    .innerJoin(works, eq(works.wikidataId, entries.wikidataId))
    .where(eq(entries.userId, user.id))
    .orderBy(desc(entries.completedAt), desc(entries.updatedAt));
  const year = now.getUTCFullYear();
  return {
    name,
    handle: await publicHandle(db, user.id),
    since: user.since,
    topGenre: genreFigures(rows)[0]?.name ?? null,
    latest: rows.find((row) => row.status === "done" && row.completedAt)?.title ?? null,
    thisYear: doneIn(rows, year).length,
    year,
    types: typeCounts(rows),
    ratings: ratingCounts(rows),
  };
}
