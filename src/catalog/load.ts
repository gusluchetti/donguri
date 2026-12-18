/**
 * Load stage: write classified works, the seasons of series, and the collections works belong
 * to, to the database.
 *
 * The database ends up saying what the classified file says. Fields Wikidata dropped are
 * cleared (v1 kept stale values through COALESCE), child rows are replaced, and a work that now
 * appears in the rejects file is removed. A failed batch fails the run (v1 swallowed them).
 *
 * A work whose classified content is the same as last time is skipped, so re-running a load,
 * or loading an update that touched a few hundred works, costs what changed and no more.
 * Works are read from the file a batch at a time: the catalog never has to fit in memory.
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { inArray, sql } from "drizzle-orm";
import { getDb } from "~/db";
import {
  collectionMembers,
  collections,
  entries,
  episodes,
  seasons,
  wikidataRedirects,
  workEntities,
  workExternalIds,
  workPopularity,
  workRelations,
  workSearch,
  workSummaries,
  works,
  workTitles,
} from "~/db/schema";
import { refreshSearchWords, searchTerms } from "~/features/works/works.search";
import { shortenedTitles, shorthandFor } from "~/features/works/works.shorthand";
import {
  type Classified,
  type ClassifiedCollection,
  type ClassifiedSeason,
  type ClassifiedWork,
  isCollection,
  isSeason,
  isWork,
} from "./classify";
import { inBatches, paths, readJsonl, requireFile, streamJsonl } from "./files";
import { rescore, searchRank } from "./popularity";
import type { Counts, Reject, StageOptions } from "./stages";

const BATCH = 500;

export interface Tally {
  upserted: number;
  unchanged: number;
  seasons: number;
  collections: number;
  relations: number;
  titles: number;
  externalIds: number;
  searchTerms: number;
  removed: number;
  redirects: number;
}
export const newTally = (): Tally => ({
  upserted: 0,
  unchanged: 0,
  seasons: 0,
  collections: 0,
  relations: 0,
  titles: 0,
  externalIds: 0,
  searchTerms: 0,
  removed: 0,
  redirects: 0,
});

/**
 * Raise when the importer starts writing something different for the same classified item
 * (2: search shorthand), so the next load rewrites every row instead of skipping it.
 */
const WRITES_VERSION = 2;

/** Changes whenever anything the importer would write for this item changes. */
const contentHash = (item: Classified) =>
  createHash("sha1")
    .update(`${WRITES_VERSION}:${JSON.stringify(item)}`)
    .digest("hex");

type Writer = Pick<ReturnType<typeof getDb>, "select" | "insert" | "delete">;
interface SearchedWork {
  id: string;
  wikidataId: string;
  title: string;
  kind: ClassifiedWork["kind"];
  isAnime: boolean;
  /** Its popularity score as search stores it (see `searchRank`). */
  rank: number;
}

/**
 * Replace the shorthand search rows of these works: their own abbreviations, and the names and
 * abbreviations of the collections they are in, read from the database as it stands now.
 */
async function writeShorthand(db: Writer, searched: SearchedWork[]): Promise<number> {
  if (searched.length === 0) return 0;
  const groupRows = await db
    .select({
      work: collectionMembers.workWikidataId,
      wikidataId: collections.wikidataId,
      title: collections.title,
      aliases: collections.aliases,
    })
    .from(collectionMembers)
    .innerJoin(
      collections,
      sql`${collections.wikidataId} = ${collectionMembers.collectionWikidataId}`,
    )
    .where(
      inArray(
        collectionMembers.workWikidataId,
        searched.map((w) => w.wikidataId),
      ),
    );
  const groups = new Map<string, { wikidataId: string; names: string[] }[]>();
  for (const row of groupRows) {
    const list = groups.get(row.work) ?? [];
    list.push({ wikidataId: row.wikidataId, names: [row.title, ...row.aliases] });
    groups.set(row.work, list);
  }
  const rows = searched.flatMap((w) =>
    shorthandFor(w, groups.get(w.wikidataId)).map((term) => ({
      workId: w.id,
      term,
      kind: w.kind,
      isAnime: w.isAnime,
      rank: w.rank,
      shorthand: true,
    })),
  );
  await db.delete(workSearch).where(
    sql`${workSearch.shorthand} and ${inArray(
      workSearch.workId,
      searched.map((w) => w.id),
    )}`,
  );
  // A real title that reads the same as an abbreviation keeps its row.
  for (let j = 0; j < rows.length; j += 5000) {
    await db
      .insert(workSearch)
      .values(rows.slice(j, j + 5000))
      .onConflictDoNothing();
  }
  return rows.length;
}

/** Works already stored take a collection's name and abbreviations when it arrives or changes. */
async function refreshMembers(collectionIds: string[], tally: Tally): Promise<void> {
  const db = getDb();
  const members = await db
    .selectDistinct({
      id: works.id,
      wikidataId: works.wikidataId,
      title: works.title,
      kind: works.kind,
      isAnime: works.isAnime,
      score: workPopularity.score,
    })
    .from(collectionMembers)
    .innerJoin(works, sql`${works.wikidataId} = ${collectionMembers.workWikidataId}`)
    .leftJoin(workPopularity, sql`${workPopularity.workId} = ${works.id}`)
    .where(inArray(collectionMembers.collectionWikidataId, collectionIds));
  const searched = members.map((work) => ({ ...work, rank: searchRank(work.score) }));
  for (let i = 0; i < searched.length; i += BATCH) {
    tally.searchTerms += await writeShorthand(db, searched.slice(i, i + BATCH));
  }
}

/** Write a batch of classified lines: works, seasons of series, and collections. */
export async function upsertBatch(items: Classified[], tally: Tally): Promise<void> {
  await upsertSeasons(items.filter(isSeason), tally);
  await upsertCollections(items.filter(isCollection), tally);
  await upsertWorks(items.filter(isWork), tally);
}

async function upsertCollections(all: ClassifiedCollection[], tally: Tally): Promise<void> {
  if (all.length === 0) return;
  const db = getDb();
  const hashes = new Map(all.map((c) => [c.wikidataId, contentHash(c)]));
  const stored = await db
    .select({ wikidataId: collections.wikidataId, importHash: collections.importHash })
    .from(collections)
    .where(inArray(collections.wikidataId, [...hashes.keys()]));
  const same = new Set(
    stored.filter((c) => c.importHash === hashes.get(c.wikidataId)).map((c) => c.wikidataId),
  );
  const batch = [...new Map(all.map((c) => [c.wikidataId, c])).values()].filter(
    (c) => !same.has(c.wikidataId),
  );
  tally.unchanged += same.size;
  if (batch.length === 0) return;
  await db
    .insert(collections)
    .values(
      batch.map((c) => ({
        wikidataId: c.wikidataId,
        type: c.type,
        title: c.title,
        description: c.description,
        aliases: c.aliases,
        sitelinks: c.sitelinks,
        importHash: hashes.get(c.wikidataId),
      })),
    )
    .onConflictDoUpdate({
      target: collections.wikidataId,
      set: {
        type: sql`excluded.type`,
        title: sql`excluded.title`,
        description: sql`excluded.description`,
        aliases: sql`excluded.aliases`,
        sitelinks: sql`excluded.sitelinks`,
        importHash: sql`excluded.import_hash`,
        updatedAt: sql`now()`,
      },
    });
  tally.collections += batch.length;
  await refreshMembers(
    batch.map((c) => c.wikidataId),
    tally,
  );
}

async function upsertSeasons(all: ClassifiedSeason[], tally: Tally): Promise<void> {
  if (all.length === 0) return;
  const db = getDb();
  const hashes = new Map(all.map((s) => [s.wikidataId, contentHash(s)]));
  const stored = await db
    .select({ wikidataId: seasons.wikidataId, importHash: seasons.importHash })
    .from(seasons)
    .where(inArray(seasons.wikidataId, [...hashes.keys()]));
  const same = new Set(
    stored.filter((s) => s.importHash === hashes.get(s.wikidataId)).map((s) => s.wikidataId),
  );
  const batch = [...new Map(all.map((s) => [s.wikidataId, s])).values()].filter(
    (s) => !same.has(s.wikidataId),
  );
  tally.unchanged += same.size;
  if (batch.length === 0) return;
  await db
    .insert(seasons)
    .values(
      batch.map((s) => ({
        wikidataId: s.wikidataId,
        seriesWikidataId: s.seriesWikidataId,
        number: s.number,
        title: s.title,
        episodeCount: s.episodeCount,
        startDate: s.startDate,
        startPrecision: s.startPrecision ?? null,
        importHash: hashes.get(s.wikidataId),
      })),
    )
    .onConflictDoUpdate({
      target: seasons.wikidataId,
      set: {
        seriesWikidataId: sql`excluded.series_wikidata_id`,
        number: sql`excluded.number`,
        title: sql`excluded.title`,
        episodeCount: sql`excluded.episode_count`,
        startDate: sql`excluded.start_date`,
        startPrecision: sql`excluded.start_precision`,
        importHash: sql`excluded.import_hash`,
        updatedAt: sql`now()`,
      },
    });
  tally.seasons += batch.length;
}

async function upsertWorks(all: ClassifiedWork[], tally: Tally): Promise<void> {
  if (all.length === 0) return;
  const db = getDb();
  const hashes = new Map(all.map((w) => [w.wikidataId, contentHash(w)]));
  const stored = await db
    .select({ wikidataId: works.wikidataId, importHash: works.importHash })
    .from(works)
    .where(inArray(works.wikidataId, [...hashes.keys()]));
  const same = new Set(
    stored.filter((s) => s.importHash === hashes.get(s.wikidataId)).map((s) => s.wikidataId),
  );
  // The last occurrence wins if a file lists a work twice.
  const batch = [...new Map(all.map((w) => [w.wikidataId, w])).values()].filter(
    (w) => !same.has(w.wikidataId),
  );
  tally.unchanged += same.size;
  if (batch.length === 0) return;

  await db.transaction(async (tx) => {
    const rows = await tx
      .insert(works)
      .values(
        batch.map((w) => ({
          wikidataId: w.wikidataId,
          kind: w.kind,
          subkind: w.subkind,
          isAnime: w.isAnime,
          isAdult: w.isAdult,
          title: w.title,
          originalTitle: w.originalTitle,
          originalLanguage: w.originalLanguage,
          description: w.description,
          releaseDate: w.releaseDate,
          releasePrecision: w.releasePrecision,
          runtimeMinutes: w.runtimeMinutes,
          endDate: w.endDate ?? null,
          endPrecision: w.endPrecision ?? null,
          episodeCount: w.episodeCount ?? null,
          seasonCount: w.seasonCount ?? null,
          volumeCount: w.volumeCount ?? null,
          countries: w.countries,
          platforms: w.platforms ?? [],
          genres: w.genres ?? [],
          tags: w.tags ?? [],
          ageRatings: w.ageRatings ?? [],
          logo: w.logo ?? null,
          sitelinks: w.sitelinks,
          wikidataRevision: w.wikidataRevision,
          importHash: hashes.get(w.wikidataId),
        })),
      )
      .onConflictDoUpdate({
        target: works.wikidataId,
        set: {
          kind: sql`excluded.kind`,
          subkind: sql`excluded.subkind`,
          isAnime: sql`excluded.is_anime`,
          isAdult: sql`excluded.is_adult`,
          title: sql`excluded.title`,
          originalTitle: sql`excluded.original_title`,
          originalLanguage: sql`excluded.original_language`,
          description: sql`excluded.description`,
          releaseDate: sql`excluded.release_date`,
          releasePrecision: sql`excluded.release_precision`,
          runtimeMinutes: sql`excluded.runtime_minutes`,
          endDate: sql`excluded.end_date`,
          endPrecision: sql`excluded.end_precision`,
          episodeCount: sql`excluded.episode_count`,
          seasonCount: sql`excluded.season_count`,
          volumeCount: sql`excluded.volume_count`,
          countries: sql`excluded.countries`,
          platforms: sql`excluded.platforms`,
          genres: sql`excluded.genres`,
          tags: sql`excluded.tags`,
          ageRatings: sql`excluded.age_ratings`,
          logo: sql`excluded.logo`,
          sitelinks: sql`excluded.sitelinks`,
          wikidataRevision: sql`excluded.wikidata_revision`,
          importHash: sql`excluded.import_hash`,
          updatedAt: sql`now()`,
        },
      })
      .returning({
        id: works.id,
        wikidataId: works.wikidataId,
        kind: works.kind,
        isAnime: works.isAnime,
      });

    const idByQid = new Map(rows.map((r) => [r.wikidataId, r.id]));
    const workIds = rows.map((r) => r.id);
    await tx.delete(workTitles).where(inArray(workTitles.workId, workIds));
    await tx.delete(workExternalIds).where(inArray(workExternalIds.workId, workIds));
    await tx.delete(workSearch).where(inArray(workSearch.workId, workIds));
    // A work keeps its place in search while its rows are rewritten; a new one is last until
    // `finish` scores it, and has its row here from the start so the browse lists show it.
    await tx
      .insert(workPopularity)
      .values(rows.map((row) => ({ workId: row.id, kind: row.kind, isAnime: row.isAnime })))
      .onConflictDoUpdate({
        target: workPopularity.workId,
        set: { kind: sql`excluded.kind`, isAnime: sql`excluded.is_anime` },
      });
    const scores = await tx
      .select({ workId: workPopularity.workId, score: workPopularity.score })
      .from(workPopularity)
      .where(inArray(workPopularity.workId, workIds));
    const rankById = new Map(scores.map((row) => [row.workId, searchRank(row.score)]));
    const rankOf = (wikidataId: string) => rankById.get(idByQid.get(wikidataId) as string) ?? 0;

    const titleRows = batch.flatMap((w) =>
      w.titles.map((t) => ({ workId: idByQid.get(w.wikidataId) as string, ...t })),
    );
    const idRows = batch.flatMap((w) =>
      w.externalIds.map((e) => ({ workId: idByQid.get(w.wikidataId) as string, ...e })),
    );
    const searchRows = batch.flatMap((w) =>
      searchTerms([
        w.title,
        w.originalTitle,
        ...w.titles.map((t) => t.title),
        ...shortenedTitles(w.title),
      ]).map((term) => ({
        workId: idByQid.get(w.wikidataId) as string,
        term,
        kind: w.kind,
        isAnime: w.isAnime,
        rank: rankOf(w.wikidataId),
      })),
    );
    // Postgres caps a statement at 65,535 parameters; these rows have 3–5 columns each.
    for (let j = 0; j < titleRows.length; j += 5000) {
      await tx.insert(workTitles).values(titleRows.slice(j, j + 5000));
    }
    for (let j = 0; j < idRows.length; j += 5000) {
      await tx.insert(workExternalIds).values(idRows.slice(j, j + 5000));
    }
    for (let j = 0; j < searchRows.length; j += 5000) {
      await tx.insert(workSearch).values(searchRows.slice(j, j + 5000));
    }

    // Links to collections and to other works are keyed by Wikidata id, not by row.
    const qids = batch.map((w) => w.wikidataId);
    await tx.delete(collectionMembers).where(inArray(collectionMembers.workWikidataId, qids));
    await tx.delete(workRelations).where(inArray(workRelations.fromWikidataId, qids));
    await tx.delete(workEntities).where(inArray(workEntities.workWikidataId, qids));
    const memberRows = batch.flatMap((w) =>
      (w.collections ?? []).map((c) => ({
        workWikidataId: w.wikidataId,
        collectionWikidataId: c.id,
        ordinal: c.ordinal,
      })),
    );
    const relationRows = batch.flatMap((w) =>
      (w.relations ?? []).map((r) => ({
        fromWikidataId: w.wikidataId,
        type: r.type,
        toWikidataId: r.to,
      })),
    );
    for (let j = 0; j < memberRows.length; j += 5000) {
      await tx.insert(collectionMembers).values(memberRows.slice(j, j + 5000));
    }
    for (let j = 0; j < relationRows.length; j += 5000) {
      await tx.insert(workRelations).values(relationRows.slice(j, j + 5000));
    }
    // A work can name the same item twice in one role; the first mention keeps its place.
    const entityRows = batch.flatMap((w) =>
      [...new Map((w.entities ?? []).map((e) => [`${e.role}:${e.to}`, e])).values()].map(
        (e, ordinal) => ({
          workWikidataId: w.wikidataId,
          role: e.role,
          entityWikidataId: e.to,
          ordinal,
        }),
      ),
    );
    for (let j = 0; j < entityRows.length; j += 5000) {
      await tx.insert(workEntities).values(entityRows.slice(j, j + 5000));
    }
    // After the search rows and the links to people: the word rows are made from both.
    await refreshSearchWords(tx, workIds);
    // After the memberships, which decide what a work inherits from its collections.
    const shorthand = await writeShorthand(
      tx,
      batch.map((w) => ({
        ...w,
        id: idByQid.get(w.wikidataId) as string,
        rank: rankOf(w.wikidataId),
      })),
    );
    tally.relations += memberRows.length + relationRows.length + entityRows.length;
    tally.upserted += rows.length;
    tally.searchTerms += searchRows.length + shorthand;
    tally.titles += titleRows.length;
    tally.externalIds += idRows.length;
  });
}

/** The links a work stated go with it; links other works make to it stay, and stop showing. */
async function removeLinks(
  db: Pick<ReturnType<typeof getDb>, "delete">,
  wikidataIds: string[],
): Promise<void> {
  await db.delete(collectionMembers).where(inArray(collectionMembers.workWikidataId, wikidataIds));
  await db.delete(workRelations).where(inArray(workRelations.fromWikidataId, wikidataIds));
  await db.delete(workEntities).where(inArray(workEntities.workWikidataId, wikidataIds));
  await db.delete(workSummaries).where(inArray(workSummaries.wikidataId, wikidataIds));
  // Episodes go with their season.
  await db.delete(episodes).where(inArray(episodes.seasonWikidataId, wikidataIds));
}

/** Remove works, seasons or collections that are gone from Wikidata or no longer qualify. */
export async function removeWorks(wikidataIds: string[], tally: Tally): Promise<void> {
  if (wikidataIds.length === 0) return;
  const db = getDb();
  const gone = await db
    .delete(works)
    .where(inArray(works.wikidataId, wikidataIds))
    .returning({ id: works.id });
  const goneSeasons = await db
    .delete(seasons)
    .where(inArray(seasons.wikidataId, wikidataIds))
    .returning({ id: seasons.wikidataId });
  const goneCollections = await db
    .delete(collections)
    .where(inArray(collections.wikidataId, wikidataIds))
    .returning({ id: collections.wikidataId });
  await removeLinks(db, wikidataIds);
  tally.removed += gone.length + goneSeasons.length + goneCollections.length;
}

/**
 * Record merges and make everything follow them: the old work goes, and library entries move
 * to the surviving id. Where a user already has the surviving title, that entry is kept and
 * the one under the old id is dropped.
 */
export async function applyRedirects(
  redirects: { from: string; to: string }[],
  tally: Tally = newTally(),
): Promise<Tally> {
  const db = getDb();
  for (let i = 0; i < redirects.length; i += BATCH) {
    const batch = redirects.slice(i, i + BATCH).filter((r) => r.from !== r.to);
    if (batch.length === 0) continue;
    const from = batch.map((r) => r.from);
    await db.transaction(async (tx) => {
      await tx
        .insert(wikidataRedirects)
        .values(batch.map((r) => ({ fromId: r.from, toId: r.to })))
        .onConflictDoUpdate({
          target: wikidataRedirects.fromId,
          set: { toId: sql`excluded.to_id` },
        });
      await tx.execute(sql`
        delete from ${entries} old
        using ${wikidataRedirects} r
        where old.wikidata_id = r.from_id
          and r.from_id in ${from}
          and exists (
            select 1 from ${entries} kept
            where kept.user_id = old.user_id and kept.wikidata_id = r.to_id
          )`);
      await tx.execute(sql`
        update ${entries} e
        set wikidata_id = r.to_id
        from ${wikidataRedirects} r
        where e.wikidata_id = r.from_id and r.from_id in ${from}`);
      const gone = await tx
        .delete(works)
        .where(inArray(works.wikidataId, from))
        .returning({ id: works.id });
      await tx.delete(seasons).where(inArray(seasons.wikidataId, from));
      await tx.delete(collections).where(inArray(collections.wikidataId, from));
      await removeLinks(tx, from);
      tally.removed += gone.length;
    });
    tally.redirects += batch.length;
  }
  return tally;
}

export async function finish(tally: Tally): Promise<Counts> {
  const db = getDb();
  // New works get their score, and works whose sitelinks changed a new one.
  const { scoresMoved } = await rescore();
  // Fresh statistics, or the planner keeps treating a just-filled table as empty.
  await db.execute(
    sql`analyze works, work_titles, work_external_ids, work_search, work_search_words, work_popularity, seasons, episodes, collections, collection_members, work_relations, work_entities`,
  );
  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(works);
  return { ...tally, scoresMoved, worksInDatabase: total };
}

/** Load works held in memory: the seed catalog, fixtures, tests. */
export async function loadWorks(
  classified: Classified[],
  rejectedIds: string[] = [],
): Promise<Counts> {
  const tally = newTally();
  for (let i = 0; i < classified.length; i += BATCH) {
    await upsertBatch(classified.slice(i, i + BATCH), tally);
  }
  for (let i = 0; i < rejectedIds.length; i += BATCH) {
    await removeWorks(rejectedIds.slice(i, i + BATCH), tally);
  }
  return finish(tally);
}

export async function loadStage(options: StageOptions, source = paths.works): Promise<Counts> {
  requireFile(source, "classify");
  const wanted = (id: string) => !options.only || options.only.includes(id);

  // The seed catalog is a small compressed file with nothing to remove.
  if (source !== paths.works) {
    const classified = readJsonl<Classified>(source).filter((w) => wanted(w.wikidataId));
    options.log(`loading ${classified.length} works from ${source}`);
    return loadWorks(classified);
  }

  requireFile(paths.rejects, "classify");
  options.log(`loading works from ${source}`);
  const tally = newTally();
  let seen = 0;
  let nextReport = 50_000;
  for await (const batch of inBatches(streamJsonl<Classified>(source), BATCH)) {
    await upsertBatch(
      batch.filter((w) => wanted(w.wikidataId)),
      tally,
    );
    seen += batch.length;
    if (seen >= nextReport) {
      options.log(`  ${seen} read, ${tally.upserted} written, ${tally.unchanged} unchanged`);
      nextReport += 50_000;
    }
  }
  for await (const batch of inBatches(streamJsonl<Reject>(paths.rejects), 5000)) {
    await removeWorks(batch.map((r) => r.wikidataId).filter(wanted), tally);
  }
  if (existsSync(paths.redirects)) {
    for await (const batch of inBatches(
      streamJsonl<{ from: string; to: string }>(paths.redirects),
      BATCH,
    )) {
      await applyRedirects(
        batch.filter((r) => wanted(r.from)),
        tally,
      );
    }
  }
  return finish(tally);
}
