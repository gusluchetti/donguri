import { createServerFn } from "@tanstack/react-start";
import { and, desc, eq, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "~/db";
import { WORK_KINDS, workExternalIds, works, workTitles } from "~/db/schema";

const listColumns = {
  wikidataId: works.wikidataId,
  kind: works.kind,
  subkind: works.subkind,
  isAnime: works.isAnime,
  title: works.title,
  originalTitle: works.originalTitle,
  releaseDate: works.releaseDate,
  runtimeMinutes: works.runtimeMinutes,
  countries: works.countries,
};

const ListWorksInput = z.object({
  kind: z.enum(WORK_KINDS).default("movie"),
  /** "<sitelinks>:<id>" of the last row of the previous page. */
  cursor: z
    .string()
    .regex(/^\d+:[0-9A-Z]{26}$/)
    .optional(),
  limit: z.number().int().min(1).max(100).default(60),
});

/** Keyset-paged list, best known first. Stays on idx_works_kind_sitelinks at any depth. */
export const listWorks = createServerFn({ method: "GET" })
  .inputValidator(ListWorksInput)
  .handler(async ({ data }) => {
    const db = getDb();
    let after = sql`true`;
    if (data.cursor) {
      const [sitelinks, id] = data.cursor.split(":");
      const n = Number.parseInt(sitelinks, 10);
      after = or(
        lt(works.sitelinks, n),
        and(eq(works.sitelinks, n), sql`${works.id} > ${id}`),
      ) as typeof after;
    }
    const rows = await db
      .select({ ...listColumns, id: works.id, sitelinks: works.sitelinks })
      .from(works)
      .where(and(eq(works.kind, data.kind), after))
      .orderBy(desc(works.sitelinks), works.id)
      .limit(data.limit + 1);

    const page = rows.slice(0, data.limit);
    const last = page.at(-1);
    return {
      items: page.map(({ id: _id, sitelinks: _sitelinks, ...item }) => item),
      nextCursor: rows.length > data.limit && last ? `${last.sitelinks}:${last.id}` : null,
    };
  });

export const getWork = createServerFn({ method: "GET" })
  .inputValidator(z.object({ wikidataId: z.string().regex(/^Q\d+$/) }))
  .handler(async ({ data }) => {
    const db = getDb();
    const [work] = await db.select().from(works).where(eq(works.wikidataId, data.wikidataId));
    if (!work) return null;
    const [titles, externalIds] = await Promise.all([
      db
        .select({
          language: workTitles.language,
          title: workTitles.title,
          isAlias: workTitles.isAlias,
        })
        .from(workTitles)
        .where(eq(workTitles.workId, work.id))
        .orderBy(workTitles.isAlias, workTitles.language),
      db
        .select({ source: workExternalIds.source, value: workExternalIds.value })
        .from(workExternalIds)
        .where(eq(workExternalIds.workId, work.id))
        .orderBy(workExternalIds.source),
    ]);
    return { ...work, titles, externalIds };
  });

export const countWorks = createServerFn({ method: "GET" }).handler(async () => {
  const [row] = await getDb().select({ total: sql<number>`count(*)::int` }).from(works);
  return row.total;
});

export type WorkListItem = Awaited<ReturnType<typeof listWorks>>["items"][number];
export type WorkDetail = NonNullable<Awaited<ReturnType<typeof getWork>>>;
