/**
 * Load stage: write classified works to the database.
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
  entries,
  wikidataRedirects,
  workExternalIds,
  workSearch,
  works,
  workTitles,
} from "~/db/schema";
import { searchTerms } from "~/features/works/works.search";
import type { ClassifiedWork } from "./classify";
import { inBatches, paths, readJsonl, requireFile, streamJsonl } from "./files";
import type { Counts, Reject, StageOptions } from "./stages";

const BATCH = 500;

export interface Tally {
  upserted: number;
  unchanged: number;
  titles: number;
  externalIds: number;
  searchTerms: number;
  removed: number;
  redirects: number;
}
export const newTally = (): Tally => ({
  upserted: 0,
  unchanged: 0,
  titles: 0,
  externalIds: 0,
  searchTerms: 0,
  removed: 0,
  redirects: 0,
});

/** Changes whenever anything the importer would write for this work changes. */
const contentHash = (work: ClassifiedWork) =>
  createHash("sha1").update(JSON.stringify(work)).digest("hex");

export async function upsertBatch(all: ClassifiedWork[], tally: Tally): Promise<void> {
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
          title: w.title,
          originalTitle: w.originalTitle,
          originalLanguage: w.originalLanguage,
          description: w.description,
          releaseDate: w.releaseDate,
          releasePrecision: w.releasePrecision,
          runtimeMinutes: w.runtimeMinutes,
          countries: w.countries,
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
          title: sql`excluded.title`,
          originalTitle: sql`excluded.original_title`,
          originalLanguage: sql`excluded.original_language`,
          description: sql`excluded.description`,
          releaseDate: sql`excluded.release_date`,
          releasePrecision: sql`excluded.release_precision`,
          runtimeMinutes: sql`excluded.runtime_minutes`,
          countries: sql`excluded.countries`,
          sitelinks: sql`excluded.sitelinks`,
          wikidataRevision: sql`excluded.wikidata_revision`,
          importHash: sql`excluded.import_hash`,
          updatedAt: sql`now()`,
        },
      })
      .returning({ id: works.id, wikidataId: works.wikidataId });

    const idByQid = new Map(rows.map((r) => [r.wikidataId, r.id]));
    const workIds = rows.map((r) => r.id);
    await tx.delete(workTitles).where(inArray(workTitles.workId, workIds));
    await tx.delete(workExternalIds).where(inArray(workExternalIds.workId, workIds));
    await tx.delete(workSearch).where(inArray(workSearch.workId, workIds));

    const titleRows = batch.flatMap((w) =>
      w.titles.map((t) => ({ workId: idByQid.get(w.wikidataId) as string, ...t })),
    );
    const idRows = batch.flatMap((w) =>
      w.externalIds.map((e) => ({ workId: idByQid.get(w.wikidataId) as string, ...e })),
    );
    const searchRows = batch.flatMap((w) =>
      searchTerms([w.title, w.originalTitle, ...w.titles.map((t) => t.title)]).map((term) => ({
        workId: idByQid.get(w.wikidataId) as string,
        term,
        kind: w.kind,
        isAnime: w.isAnime,
        rank: w.sitelinks,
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
    tally.upserted += rows.length;
    tally.searchTerms += searchRows.length;
    tally.titles += titleRows.length;
    tally.externalIds += idRows.length;
  });
}

export async function removeWorks(wikidataIds: string[], tally: Tally): Promise<void> {
  if (wikidataIds.length === 0) return;
  const gone = await getDb()
    .delete(works)
    .where(inArray(works.wikidataId, wikidataIds))
    .returning({ id: works.id });
  tally.removed += gone.length;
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
      tally.removed += gone.length;
    });
    tally.redirects += batch.length;
  }
  return tally;
}

export async function finish(tally: Tally): Promise<Counts> {
  const db = getDb();
  // Fresh statistics, or the planner keeps treating a just-filled table as empty.
  await db.execute(sql`analyze works, work_titles, work_external_ids, work_search`);
  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(works);
  return { ...tally, worksInDatabase: total };
}

/** Load works held in memory: the seed catalog, fixtures, tests. */
export async function loadWorks(
  classified: ClassifiedWork[],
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
    const classified = readJsonl<ClassifiedWork>(source).filter((w) => wanted(w.wikidataId));
    options.log(`loading ${classified.length} works from ${source}`);
    return loadWorks(classified);
  }

  requireFile(paths.rejects, "classify");
  options.log(`loading works from ${source}`);
  const tally = newTally();
  let seen = 0;
  let nextReport = 50_000;
  for await (const batch of inBatches(streamJsonl<ClassifiedWork>(source), BATCH)) {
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
