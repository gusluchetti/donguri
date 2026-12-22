import { and, desc, eq, inArray, notExists, sql } from "drizzle-orm";
import { genreRows } from "~/catalog/genre-names";
import type { getDb } from "~/db";
import { entries, userIdentities, users, works } from "~/db/schema";
import { doneIn, kindCounts, ratingCounts } from "~/features/entries/entries.stats";
import { mediaTypeOf } from "~/features/works/works.view";
import { type SharedCard, shareNameFrom } from "./share";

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
  throw new Error("No free name for this card.");
}

/** Takes the card down. Its address answers 404 from now on, and the name is free again. */
export async function stopSharing(db: Db, userId: string): Promise<void> {
  await db.update(users).set({ shareName: null }).where(eq(users.id, userId));
}

/** The genre most of the titles have. Of two as common, the first by name. */
function topGenre(genres: readonly string[][]): string | null {
  const counts = new Map<string, number>();
  for (const slug of genres.flat()) counts.set(slug, (counts.get(slug) ?? 0) + 1);
  const [top] = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return top ? (genreRows([top[0]])[0]?.name ?? null) : null;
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
      title: works.title,
      kind: works.kind,
      isAnime: works.isAnime,
      genres: works.genres,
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
    topGenre: topGenre(rows.map((row) => row.genres)),
    latest: rows.find((row) => row.status === "done" && row.completedAt)?.title ?? null,
    thisYear: doneIn(rows, year).length,
    year,
    kinds: kindCounts(
      rows.map((row) => ({
        mediaType: mediaTypeOf(row.kind),
        animationOrigin: row.isAnime ? "anime" : null,
      })),
    ),
    ratings: ratingCounts(rows),
  };
}
