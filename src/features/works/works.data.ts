/** Read queries over the catalog v2 tables. Server-side only. */
import { and, desc, eq, inArray, lt, or, type SQL, sql } from "drizzle-orm";
import { getDb } from "~/db";
import { type Work, type WorkKind, wikidataRedirects, workExternalIds, works } from "~/db/schema";
import { searchWorkIds } from "./works.search";

export interface WorkFilter {
  kind?: WorkKind;
  anime?: boolean;
}

export interface WorkPage {
  items: Work[];
  nextCursor: string | null;
}

const CURSOR = /^(\d+):([0-9A-Z]{26})$/;

/** Keyset-paged list, best known first. The cursor is "<sitelinks>:<id>" of the last row. */
export async function listWorkRows(
  filter: WorkFilter,
  { cursor, limit }: { cursor?: string; limit: number },
): Promise<WorkPage> {
  const conditions: (SQL | undefined)[] = [];
  if (filter.kind) conditions.push(eq(works.kind, filter.kind));
  if (filter.anime !== undefined) conditions.push(eq(works.isAnime, filter.anime));
  const match = cursor?.match(CURSOR);
  if (match) {
    const sitelinks = Number.parseInt(match[1], 10);
    conditions.push(
      or(
        lt(works.sitelinks, sitelinks),
        and(eq(works.sitelinks, sitelinks), sql`${works.id} > ${match[2]}`),
      ),
    );
  }

  const rows = await getDb()
    .select()
    .from(works)
    .where(and(...conditions))
    .orderBy(desc(works.sitelinks), works.id)
    .limit(limit + 1);
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return {
    items,
    nextCursor: rows.length > limit && last ? `${last.sitelinks}:${last.id}` : null,
  };
}

/** Search results, best match first. One page only: search is capped, not paged. */
export async function searchWorkRows(
  query: string,
  filter: WorkFilter,
  limit: number,
): Promise<WorkPage> {
  const db = getDb();
  const ids = await searchWorkIds(db, query, { ...filter, limit });
  if (ids.length === 0) return { items: [], nextCursor: null };
  const rows = await db.select().from(works).where(inArray(works.id, ids));
  const byId = new Map(rows.map((row) => [row.id, row]));
  return {
    items: ids.map((id) => byId.get(id)).filter((row) => row !== undefined),
    nextCursor: null,
  };
}

export async function getWorkWithIds(
  wikidataId: string,
): Promise<{ work: Work; externalIds: { source: string; value: string }[] } | null> {
  const db = getDb();
  let [work] = await db.select().from(works).where(eq(works.wikidataId, wikidataId)).limit(1);
  if (!work) {
    // Wikidata may have merged this item into another: answer with the survivor, whose id
    // tells the caller to redirect.
    const [merged] = await db
      .select({ toId: wikidataRedirects.toId })
      .from(wikidataRedirects)
      .where(eq(wikidataRedirects.fromId, wikidataId))
      .limit(1);
    if (!merged) return null;
    [work] = await db.select().from(works).where(eq(works.wikidataId, merged.toId)).limit(1);
    if (!work) return null;
  }
  const externalIds = await db
    .select({ source: workExternalIds.source, value: workExternalIds.value })
    .from(workExternalIds)
    .where(eq(workExternalIds.workId, work.id));
  return { work, externalIds };
}

/** A random work's QID. A full shuffle is fine for a button pressed now and then. */
export async function randomWorkId(): Promise<string | null> {
  const [row] = await getDb()
    .select({ wikidataId: works.wikidataId })
    .from(works)
    .orderBy(sql`random()`)
    .limit(1);
  return row?.wikidataId ?? null;
}
