/**
 * Load stage: write classified works to the database.
 *
 * The database ends up saying what the classified file says. Fields Wikidata dropped are
 * cleared (v1 kept stale values through COALESCE), child rows are replaced, and a work that now
 * appears in the rejects file is removed. A failed batch fails the run (v1 swallowed them).
 */
import { inArray, sql } from "drizzle-orm";
import { getDb } from "~/db";
import { workExternalIds, workSearch, works, workTitles } from "~/db/schema";
import { searchTerms } from "~/features/works/works.search";
import type { ClassifiedWork } from "./classify";
import { paths, readJsonl, requireFile } from "./files";
import type { Counts, Reject, StageOptions } from "./stages";

const BATCH = 500;

export async function loadWorks(
  classified: ClassifiedWork[],
  rejectedIds: string[] = [],
): Promise<Counts> {
  const db = getDb();
  let upserted = 0;
  let titles = 0;
  let externalIds = 0;
  let removed = 0;
  let searchRowCount = 0;

  for (let i = 0; i < classified.length; i += BATCH) {
    const batch = classified.slice(i, i + BATCH);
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
      // Postgres caps a statement at 65,535 parameters; these rows have 3–4 columns each.
      for (let j = 0; j < titleRows.length; j += 5000) {
        await tx.insert(workTitles).values(titleRows.slice(j, j + 5000));
      }
      for (let j = 0; j < idRows.length; j += 5000) {
        await tx.insert(workExternalIds).values(idRows.slice(j, j + 5000));
      }
      for (let j = 0; j < searchRows.length; j += 5000) {
        await tx.insert(workSearch).values(searchRows.slice(j, j + 5000));
      }
      upserted += rows.length;
      searchRowCount += searchRows.length;
      titles += titleRows.length;
      externalIds += idRows.length;
    });
  }

  for (let i = 0; i < rejectedIds.length; i += BATCH) {
    const gone = await db
      .delete(works)
      .where(inArray(works.wikidataId, rejectedIds.slice(i, i + BATCH)))
      .returning({ id: works.id });
    removed += gone.length;
  }

  // Fresh statistics, or the planner keeps treating a just-filled table as empty.
  await db.execute(sql`analyze works, work_titles, work_external_ids, work_search`);

  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(works);
  return {
    upserted,
    titles,
    externalIds,
    searchTerms: searchRowCount,
    removed,
    worksInDatabase: total,
  };
}

export async function loadStage(options: StageOptions, source = paths.works): Promise<Counts> {
  requireFile(source, "classify");
  let classified = readJsonl<ClassifiedWork>(source);
  let rejected: string[] = [];
  if (source === paths.works) {
    requireFile(paths.rejects, "classify");
    rejected = readJsonl<Reject>(paths.rejects).map((r) => r.wikidataId);
  }
  if (options.only) {
    classified = classified.filter((w) => options.only?.includes(w.wikidataId));
    rejected = rejected.filter((id) => options.only?.includes(id));
  }
  options.log(`loading ${classified.length} works from ${source}`);
  return loadWorks(classified, rejected);
}
