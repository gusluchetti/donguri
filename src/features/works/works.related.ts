/**
 * What a work is connected to: the collections it belongs to (series, franchise, universe) and
 * its links to other works (expansions, what came before and after, what it is based on).
 * Server-side only. Everything is joined to `works`, so a link to a title we do not hold is
 * simply absent until that title arrives.
 */
import { asc, eq, sql } from "drizzle-orm";
import { getDb } from "~/db";
import { collectionMembers, collections, type Work, workRelations, works } from "~/db/schema";
import { around } from "~/features/works/works.format";
import { yearOf } from "~/lib/partial-date";

/** A work as a row in a list of related titles. */
export interface RelatedWork {
  wikidataId: string;
  title: string;
  kind: Work["kind"];
  format: string | null;
  type: Work["type"];
  year: number | null;
  /** The release date as stored, to sort by; pages word it with `year`. */
  released: string | null;
  /** The first two genres as stored, with a space between: what the poster reads. */
  genre: string | null;
  /** Position in the collection being listed, where Wikidata gives one. */
  ordinal: number | null;
  /**
   * Pornography listed beside a work that is not: a parody is "based on" the film it parodies,
   * and nobody opening that film asked for it. Pages leave these out until asked to show them.
   */
  hidden: boolean;
}

export interface RelatedCollection {
  wikidataId: string;
  type: (typeof collections.$inferSelect)["type"];
  title: string;
  /** How many catalog works are in it; `members` may be cut short. */
  total: number;
  members: RelatedWork[];
}

export interface Related {
  collections: RelatedCollection[];
  /** The game this expansion or DLC belongs to. */
  expansionOf: RelatedWork[];
  expansions: RelatedWork[];
  previous: RelatedWork[];
  next: RelatedWork[];
  basedOn: RelatedWork[];
  adaptations: RelatedWork[];
  spinOffOf: RelatedWork[];
  spinOffs: RelatedWork[];
}

/** Members sent to a title page, the current work among them; the collection's own page lists them all. */
export const STRIP_SIZE = 24;
const PAGE_SIZE = 500;
const MAX_COLLECTIONS = 3;
/** A work in more collections than this is in lists, not series; the rest are not looked at. */
const MAX_HELD = 8;
const TYPE_ORDER = { series: 0, franchise: 1, universe: 2 } as const;

const workColumns = {
  wikidataId: works.wikidataId,
  title: works.title,
  kind: works.kind,
  format: works.format,
  type: works.type,
  isAdult: works.isAdult,
  releaseDate: works.releaseDate,
  genres: works.genres,
};
type WorkColumns = {
  wikidataId: string;
  title: string;
  kind: Work["kind"];
  format: string | null;
  type: Work["type"];
  isAdult: boolean;
  releaseDate: string | null;
  genres: string[];
};

const asRelated = (row: WorkColumns, ordinal: number | null = null): RelatedWork => ({
  wikidataId: row.wikidataId,
  title: row.title,
  kind: row.kind,
  format: row.format,
  type: row.type,
  year: yearOf(row.releaseDate),
  released: row.releaseDate,
  genre: row.genres.slice(0, 2).join(" ") || null,
  ordinal,
  hidden: row.isAdult,
});

/** A collection's works in order: stated position first, then release date. */
async function membersOf(collectionId: string, limit: number): Promise<RelatedWork[]> {
  const rows = await getDb()
    .select({ ...workColumns, ordinal: collectionMembers.ordinal })
    .from(collectionMembers)
    .innerJoin(works, eq(works.wikidataId, collectionMembers.workWikidataId))
    .where(eq(collectionMembers.collectionWikidataId, collectionId))
    .orderBy(
      sql`${collectionMembers.ordinal} asc nulls last`,
      sql`${works.releaseDate} asc nulls last`,
      asc(works.title),
    )
    .limit(limit);
  return rows.map((row) => asRelated(row, row.ordinal));
}

/** Expansions and DLC are listed under their game, so they stay out of a series strip. */
const isAddOn = (work: RelatedWork) => work.format === "expansion" || work.format === "dlc";

async function collectionsOf(work: Work): Promise<RelatedCollection[]> {
  const held = await getDb()
    .select({
      wikidataId: collections.wikidataId,
      type: collections.type,
      title: collections.title,
    })
    .from(collectionMembers)
    .innerJoin(collections, eq(collections.wikidataId, collectionMembers.collectionWikidataId))
    .where(eq(collectionMembers.workWikidataId, work.wikidataId));
  const filled = await Promise.all(
    held.slice(0, MAX_HELD).map(async (collection) => ({
      collection,
      all: (await membersOf(collection.wikidataId, PAGE_SIZE)).filter(
        (member) => !isAddOn(member) || member.wikidataId === work.wikidataId,
      ),
    })),
  );
  // Series before franchise before universe; within a type the larger first, so a trilogy
  // inside a longer series is the one dropped as a repeat, whatever the two are called.
  filled.sort(
    (a, b) =>
      TYPE_ORDER[a.collection.type] - TYPE_ORDER[b.collection.type] ||
      b.all.length - a.all.length ||
      a.collection.title.localeCompare(b.collection.title),
  );

  const out: RelatedCollection[] = [];
  const shown: Set<string>[] = [];
  for (const { collection, all } of filled) {
    if (out.length >= MAX_COLLECTIONS) break;
    // Alone in a collection, or a collection that only repeats one already shown (a game
    // series and its same-named franchise), adds nothing to the page.
    const visible = work.isAdult ? all : all.filter((member) => !member.hidden);
    if (visible.length < 2) continue;
    const ids = new Set(all.map((member) => member.wikidataId));
    if (shown.some((earlier) => [...ids].every((id) => earlier.has(id)))) continue;
    shown.push(ids);
    out.push({
      ...collection,
      total: visible.length,
      members: around(
        all,
        all.findIndex((member) => member.wikidataId === work.wikidataId),
        STRIP_SIZE,
      ),
    });
  }
  return out;
}

export async function relatedTo(work: Work): Promise<Related> {
  const db = getDb();
  const id = work.wikidataId;
  const [outgoing, incoming, inCollections] = await Promise.all([
    db
      .select({ ...workColumns, relation: workRelations.type })
      .from(workRelations)
      .innerJoin(works, eq(works.wikidataId, workRelations.toWikidataId))
      .where(eq(workRelations.fromWikidataId, id)),
    db
      .select({ ...workColumns, relation: workRelations.type })
      .from(workRelations)
      .innerJoin(works, eq(works.wikidataId, workRelations.fromWikidataId))
      .where(eq(workRelations.toWikidataId, id)),
    collectionsOf(work),
  ]);

  // Each link can be stated from either end: "A follows B" on A, or "B is followed by A" on B.
  const pick = (
    out: (typeof outgoing)[number]["relation"],
    inn: (typeof outgoing)[number]["relation"],
  ): RelatedWork[] => {
    const found = new Map<string, RelatedWork>();
    for (const row of outgoing) if (row.relation === out) found.set(row.wikidataId, asRelated(row));
    for (const row of incoming) if (row.relation === inn) found.set(row.wikidataId, asRelated(row));
    found.delete(id);
    return [...found.values()].sort(
      (a, b) => (a.year ?? 9999) - (b.year ?? 9999) || a.title.localeCompare(b.title),
    );
  };
  const only = (rows: typeof outgoing, type: (typeof outgoing)[number]["relation"]) =>
    rows
      .filter((row) => row.relation === type && row.wikidataId !== id)
      .map((row) => asRelated(row))
      .sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999) || a.title.localeCompare(b.title));

  const related: Related = {
    collections: inCollections,
    expansionOf: only(outgoing, "expansion_of"),
    expansions: only(incoming, "expansion_of"),
    previous: pick("follows", "followed_by"),
    next: pick("followed_by", "follows"),
    basedOn: pick("based_on", "adapted_as"),
    adaptations: pick("adapted_as", "based_on"),
    spinOffOf: only(incoming, "spin_off"),
    spinOffs: only(outgoing, "spin_off"),
  };
  if (!work.isAdult) return related;
  // On an adult work's own page nothing beside it is a surprise.
  const reveal = (list: RelatedWork[]) => list.map((item) => ({ ...item, hidden: false }));
  const { collections: held, ...lists } = related;
  return {
    ...(Object.fromEntries(Object.entries(lists).map(([key, list]) => [key, reveal(list)])) as Omit<
      Related,
      "collections"
    >),
    collections: held.map((collection) => ({ ...collection, members: reveal(collection.members) })),
  };
}

export interface CollectionDetail {
  wikidataId: string;
  type: RelatedCollection["type"];
  title: string;
  description: string | null;
  members: RelatedWork[];
}

export async function getCollection(wikidataId: string): Promise<CollectionDetail | null> {
  const [row] = await getDb()
    .select()
    .from(collections)
    .where(eq(collections.wikidataId, wikidataId))
    .limit(1);
  if (!row) return null;
  return {
    wikidataId: row.wikidataId,
    type: row.type,
    title: row.title,
    description: row.description,
    members: await membersOf(row.wikidataId, PAGE_SIZE),
  };
}
