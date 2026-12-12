/**
 * What a work is connected to: the collections it belongs to (series, franchise, universe) and
 * its links to other works (expansions, what came before and after, what it is based on).
 * Server-side only. Everything is joined to `works`, so a link to a title we do not hold is
 * simply absent until that title arrives.
 */
import { and, asc, eq, sql } from "drizzle-orm";
import { getDb } from "~/db";
import { collectionMembers, collections, type Work, workRelations, works } from "~/db/schema";

/** A work as a row in a list of related titles. */
export interface RelatedWork {
  wikidataId: string;
  title: string;
  kind: Work["kind"];
  subkind: string | null;
  isAnime: boolean;
  year: number | null;
  /** Position in the collection being listed, where Wikidata gives one. */
  ordinal: number | null;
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

/** Members shown on a title page; the collection's own page lists them all. */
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
  subkind: works.subkind,
  isAnime: works.isAnime,
  releaseDate: works.releaseDate,
};
type WorkColumns = {
  wikidataId: string;
  title: string;
  kind: Work["kind"];
  subkind: string | null;
  isAnime: boolean;
  releaseDate: string | null;
};

const asRelated = (row: WorkColumns, ordinal: number | null = null): RelatedWork => ({
  wikidataId: row.wikidataId,
  title: row.title,
  kind: row.kind,
  subkind: row.subkind,
  isAnime: row.isAnime,
  year: row.releaseDate ? Number.parseInt(row.releaseDate.slice(0, 4), 10) : null,
  ordinal,
});

/**
 * Pornography stays out of the titles listed beside a work, unless the work is itself adult:
 * a parody is "based on" the film it parodies, and nobody opening that film asked for it.
 */
const listedBeside = (work: Pick<Work, "isAdult">) =>
  work.isAdult ? undefined : eq(works.isAdult, false);

/** A collection's works in order: stated position first, then release date. */
async function membersOf(
  collectionId: string,
  limit: number,
  viewer: Pick<Work, "isAdult">,
): Promise<RelatedWork[]> {
  const rows = await getDb()
    .select({ ...workColumns, ordinal: collectionMembers.ordinal })
    .from(collectionMembers)
    .innerJoin(works, eq(works.wikidataId, collectionMembers.workWikidataId))
    .where(and(eq(collectionMembers.collectionWikidataId, collectionId), listedBeside(viewer)))
    .orderBy(
      sql`${collectionMembers.ordinal} asc nulls last`,
      sql`${works.releaseDate} asc nulls last`,
      asc(works.title),
    )
    .limit(limit);
  return rows.map((row) => asRelated(row, row.ordinal));
}

/** Expansions and DLC are listed under their game, so they stay out of a series strip. */
const isAddOn = (work: RelatedWork) => work.subkind === "expansion" || work.subkind === "dlc";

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
      all: (await membersOf(collection.wikidataId, PAGE_SIZE, work)).filter(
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
    if (all.length < 2) continue;
    const ids = new Set(all.map((member) => member.wikidataId));
    if (shown.some((earlier) => [...ids].every((id) => earlier.has(id)))) continue;
    shown.push(ids);
    out.push({ ...collection, total: all.length, members: around(all, work.wikidataId) });
  }
  return out;
}

/** At most STRIP_SIZE members, keeping the current work in view. */
function around(all: RelatedWork[], wikidataId: string): RelatedWork[] {
  if (all.length <= STRIP_SIZE) return all;
  const at = Math.max(
    0,
    all.findIndex((member) => member.wikidataId === wikidataId),
  );
  const start = Math.min(Math.max(0, at - Math.floor(STRIP_SIZE / 2)), all.length - STRIP_SIZE);
  return all.slice(start, start + STRIP_SIZE);
}

export async function relatedTo(work: Work): Promise<Related> {
  const db = getDb();
  const id = work.wikidataId;
  const [outgoing, incoming, inCollections] = await Promise.all([
    db
      .select({ ...workColumns, type: workRelations.type })
      .from(workRelations)
      .innerJoin(works, eq(works.wikidataId, workRelations.toWikidataId))
      .where(and(eq(workRelations.fromWikidataId, id), listedBeside(work))),
    db
      .select({ ...workColumns, type: workRelations.type })
      .from(workRelations)
      .innerJoin(works, eq(works.wikidataId, workRelations.fromWikidataId))
      .where(and(eq(workRelations.toWikidataId, id), listedBeside(work))),
    collectionsOf(work),
  ]);

  // Each link can be stated from either end: "A follows B" on A, or "B is followed by A" on B.
  const pick = (
    out: (typeof outgoing)[number]["type"],
    inn: (typeof outgoing)[number]["type"],
  ): RelatedWork[] => {
    const found = new Map<string, RelatedWork>();
    for (const row of outgoing) if (row.type === out) found.set(row.wikidataId, asRelated(row));
    for (const row of incoming) if (row.type === inn) found.set(row.wikidataId, asRelated(row));
    found.delete(id);
    return [...found.values()].sort(
      (a, b) => (a.year ?? 9999) - (b.year ?? 9999) || a.title.localeCompare(b.title),
    );
  };
  const only = (rows: typeof outgoing, type: (typeof outgoing)[number]["type"]) =>
    rows
      .filter((row) => row.type === type && row.wikidataId !== id)
      .map((row) => asRelated(row))
      .sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999) || a.title.localeCompare(b.title));

  return {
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
    members: await membersOf(row.wikidataId, PAGE_SIZE, { isAdult: false }),
  };
}
