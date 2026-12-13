/**
 * Summaries stage: the opening of each work's English Wikipedia article.
 *
 * Two questions per work, best-known works first. Wikidata says which English article is
 * about the work, if any; Wikipedia gives that article's introduction, of which the first few
 * sentences are kept. Both answers are stored, an empty one included, so a work is not asked
 * about twice in a row. After a month a work with no article is asked about again, in case one
 * was written, and a stored text is read again: articles grow, and vandalism caught in a
 * summary should not stay.
 * The text is Wikipedia's, under CC BY-SA: wherever it is shown, the article is linked.
 */
import { and, desc, eq, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { getDb } from "~/db";
import { workSummaries, works } from "~/db/schema";
import { BATCH_SIZE, getEntities, INTROS_PER_REQUEST, wikipediaIntros } from "./api";
import { chunks } from "./ingest";
import type { Counts, StageOptions } from "./stages";

const MAX_SENTENCES = 3;
const MAX_LENGTH = 500;
const RECHECK_AFTER_DAYS = 30;
/** Works handled per round, so the best-known get their text before the rest are asked about. */
const ROUND = 2000;

/**
 * Where a sentence may end: a full stop, then a space, then a capital, a figure or a quote.
 * Only a full stop: "!" and "?" are far more often part of a title ("Tora! Tora! Tora!").
 */
const SENTENCE_BREAK = /(?<=\.["”)\]]?)\s+(?=[\p{Lu}\p{N}"“(])/u;
/** A full stop that ends no sentence: an initial ("J. K."), "U.S.", or a title before a name. */
const ABBREVIATION =
  /(?:^|[\s("“])(?:\p{Lu}|(?:\p{Lu}\.)+\p{Lu}|Mr|Mrs|Ms|Dr|St|Jr|Sr|vs|No|Vol|Pt|Lt|Col|Gen|Sgt|Capt|Prof|Rev|Mt|Ft)\.$/u;

function sentences(text: string): string[] {
  const out: string[] = [];
  for (const piece of text.split(SENTENCE_BREAK)) {
    const last = out.at(-1);
    if (last !== undefined && ABBREVIATION.test(last)) out[out.length - 1] = `${last} ${piece}`;
    else out.push(piece);
  }
  return out;
}

/** The first few sentences of an article's introduction, or null when there is nothing to show. */
export function introOf(extract: string | null | undefined): string | null {
  const text = (extract ?? "")
    // Wikipedia's plain text leaves the shell of what it strips: "Amélie ( ; French: ) is…".
    .replace(/\s*\([\s;,:]*\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;
  let intro = "";
  for (const sentence of sentences(text).slice(0, MAX_SENTENCES)) {
    const next = intro ? `${intro} ${sentence}` : sentence;
    if (next.length > MAX_LENGTH) break;
    intro = next;
  }
  // A first sentence too long to keep whole is cut at a word, and says so.
  return intro || `${text.slice(0, MAX_LENGTH).replace(/\s+\S*$/, "")}…`;
}

/** Which English article is about each work: asked of Wikidata, stored whatever the answer. */
export async function findArticles(ids: string[], ask = getEntities): Promise<number> {
  const db = getDb();
  let found = 0;
  for (const batch of chunks(ids, BATCH_SIZE)) {
    const result = await ask(batch, "sitelinks", { sitefilter: "enwiki" });
    const byId = new Map(result.entities.map((entity) => [entity.id, entity]));
    const rows = batch.map((id) => {
      // A merged item answers under the id it was merged into.
      const link = byId.get(result.redirects[id] ?? id)?.sitelinks?.enwiki;
      const title = (link as { title?: string } | undefined)?.title?.trim();
      return { wikidataId: id, article: title || null };
    });
    found += rows.filter((row) => row.article).length;
    await db
      .insert(workSummaries)
      .values(rows)
      .onConflictDoUpdate({
        target: workSummaries.wikidataId,
        set: { article: sql`excluded.article`, checkedAt: sql`now()` },
      });
  }
  return found;
}

/** The introduction of each article: asked of Wikipedia, stored whatever the answer. */
export async function fetchIntros(
  rows: { wikidataId: string; article: string }[],
  ask = wikipediaIntros,
): Promise<number> {
  const db = getDb();
  let kept = 0;
  for (const batch of chunks(rows, INTROS_PER_REQUEST)) {
    const intros = await ask(batch.map((row) => row.article));
    const values = batch.map((row) => ({
      wikidataId: row.wikidataId,
      article: row.article,
      extract: introOf(intros.get(row.article)),
      fetchedAt: new Date(),
    }));
    kept += values.filter((row) => row.extract).length;
    await db
      .insert(workSummaries)
      .values(values)
      .onConflictDoUpdate({
        target: workSummaries.wikidataId,
        set: { extract: sql`excluded.extract`, fetchedAt: sql`excluded.fetched_at` },
      });
  }
  return kept;
}

export async function summariesStage(options: StageOptions): Promise<Counts> {
  const db = getDb();
  const budget = options.limit ?? 10_000_000;
  const monthAgo = sql`now() - make_interval(days => ${RECHECK_AFTER_DAYS})`;
  let asked = 0;
  let articles = 0;
  let fetched = 0;
  let summaries = 0;
  while (asked < budget) {
    // Without a Wikipedia article in any language there is none in English either.
    const unasked = await db
      .select({ wikidataId: works.wikidataId })
      .from(works)
      .leftJoin(workSummaries, eq(workSummaries.wikidataId, works.wikidataId))
      .where(
        and(
          sql`${works.sitelinks} > 0`,
          or(
            isNull(workSummaries.wikidataId),
            and(isNull(workSummaries.article), lt(workSummaries.checkedAt, monthAgo)),
          ),
        ),
      )
      // Never asked about comes before asking again, so new works do not wait behind a recheck.
      .orderBy(sql`${workSummaries.wikidataId} is not null`, desc(works.sitelinks), works.id)
      .limit(Math.min(ROUND, budget - asked));
    articles += await findArticles(unasked.map((row) => row.wikidataId));
    asked += unasked.length;

    const unread = await db
      .select({ wikidataId: workSummaries.wikidataId, article: workSummaries.article })
      .from(workSummaries)
      .where(and(isNotNull(workSummaries.article), isNull(workSummaries.fetchedAt)))
      .limit(ROUND);
    summaries += await fetchIntros(unread as { wikidataId: string; article: string }[]);
    fetched += unread.length;

    if (unasked.length === 0 && unread.length === 0) break;
    options.log(
      `  ${asked} works asked about, ${articles} with an article, ${summaries} summaries`,
    );
  }

  const stale = await db
    .select({ wikidataId: workSummaries.wikidataId, article: workSummaries.article })
    .from(workSummaries)
    .where(and(isNotNull(workSummaries.article), lt(workSummaries.fetchedAt, monthAgo)))
    .orderBy(workSummaries.fetchedAt)
    .limit(budget);
  await fetchIntros(stale as { wikidataId: string; article: string }[]);
  return { asked, articles, fetched, summaries, reread: stale.length };
}
