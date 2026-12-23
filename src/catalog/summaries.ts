/**
 * Summaries stage: the opening of each work's Wikipedia article, in English and in Portuguese.
 * There is one Portuguese Wikipedia, for Brazil and Portugal alike.
 *
 * Two questions per work, best-known works first. Wikidata says which articles are about the
 * work, if any, in both languages at once; each Wikipedia gives its article's introduction, of
 * which the first few sentences are kept. Both answers are stored, an empty one included, so a work is not asked
 * about twice in a row. After a month a work with no article is asked about again, in case one
 * was written, and a stored text is read again: articles grow, and vandalism caught in a
 * summary should not stay.
 * The text is Wikipedia's, under CC BY-SA: wherever it is shown, the article is linked.
 */
import { and, desc, eq, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb } from "~/db";
import { SUMMARY_LANGUAGES, type SummaryLanguage, workSummaries, works } from "~/db/schema";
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
  /(?:^|[\s("“])(?:\p{Lu}|(?:\p{Lu}\.)+\p{Lu}|Mr|Mrs|Ms|Dr|St|Jr|Sr|vs|No|Vol|Pt|Lt|Col|Gen|Sgt|Capt|Prof|Rev|Mt|Ft|Sra|Dra|Sta|Sto|séc|vol|núm|pág)\.$/u;

/** Inside brackets nothing ends: "Go, Dog. Go! (bra: Vai, Cachorro. Vai!) é um livro". */
const inBrackets = (text: string) => text.split("(").length > text.split(")").length;

function sentences(text: string): string[] {
  const out: string[] = [];
  for (const piece of text.split(SENTENCE_BREAK)) {
    const last = out.at(-1);
    if (last !== undefined && (ABBREVIATION.test(last) || inBrackets(last)))
      out[out.length - 1] = `${last} ${piece}`;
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

/** Which articles are about each work: asked of Wikidata, stored whatever the answer. */
export async function findArticles(ids: string[], ask = getEntities): Promise<number> {
  const db = getDb();
  let found = 0;
  for (const batch of chunks(ids, BATCH_SIZE)) {
    const result = await ask(batch, "sitelinks", {
      sitefilter: SUMMARY_LANGUAGES.map((language) => `${language}wiki`).join("|"),
    });
    const byId = new Map(result.entities.map((entity) => [entity.id, entity]));
    const rows = batch.flatMap((id) => {
      // A merged item answers under the id it was merged into.
      const links = byId.get(result.redirects[id] ?? id)?.sitelinks;
      return SUMMARY_LANGUAGES.map((language) => {
        const link = links?.[`${language}wiki`] as { title?: string } | undefined;
        return { wikidataId: id, language, article: link?.title?.trim() || null };
      });
    });
    found += rows.filter((row) => row.article).length;
    await db
      .insert(workSummaries)
      .values(rows)
      .onConflictDoUpdate({
        target: [workSummaries.wikidataId, workSummaries.language],
        set: { article: sql`excluded.article`, checkedAt: sql`now()` },
      });
  }
  return found;
}

/** The introduction of each article: asked of its Wikipedia, stored whatever the answer. */
export async function fetchIntros(
  rows: { wikidataId: string; language: SummaryLanguage; article: string | null }[],
  ask = wikipediaIntros,
): Promise<number> {
  const db = getDb();
  let kept = 0;
  const batches = SUMMARY_LANGUAGES.flatMap((language) =>
    chunks(
      rows.flatMap((row) =>
        row.language === language && row.article ? [{ ...row, article: row.article }] : [],
      ),
      INTROS_PER_REQUEST,
    ).map((batch) => ({ language, batch })),
  );
  for (const { language, batch } of batches) {
    const intros = await ask(
      batch.map((row) => row.article),
      language,
    );
    const values = batch.map((row) => ({
      wikidataId: row.wikidataId,
      language,
      article: row.article,
      extract: introOf(intros.get(row.article)),
      fetchedAt: new Date(),
    }));
    kept += values.filter((row) => row.extract).length;
    await db
      .insert(workSummaries)
      .values(values)
      .onConflictDoUpdate({
        target: [workSummaries.wikidataId, workSummaries.language],
        set: { extract: sql`excluded.extract`, fetchedAt: sql`excluded.fetched_at` },
      });
  }
  return kept;
}

export async function summariesStage(options: StageOptions): Promise<Counts> {
  const db = getDb();
  const budget = options.limit ?? 10_000_000;
  const [en, pt] = [alias(workSummaries, "en"), alias(workSummaries, "pt")];
  const article = {
    wikidataId: workSummaries.wikidataId,
    language: workSummaries.language,
    article: workSummaries.article,
  };
  // The one Wikipedia page a work has is the English article already found.
  const noOther = sql`(${works.sitelinks} = 1 and ${en.article} is not null)`;
  const missing = sql`(${en.wikidataId} is null or (${pt.wikidataId} is null and not ${noOther}))`;
  const monthAgo = sql`now() - make_interval(days => ${RECHECK_AFTER_DAYS})`;
  let asked = 0;
  let articles = 0;
  let fetched = 0;
  let summaries = 0;
  while (asked < budget) {
    // Without a Wikipedia article in any language there is none in these two either.
    const unasked = await db
      .select({ wikidataId: works.wikidataId })
      .from(works)
      .leftJoin(en, and(eq(en.wikidataId, works.wikidataId), eq(en.language, "en")))
      .leftJoin(pt, and(eq(pt.wikidataId, works.wikidataId), eq(pt.language, "pt")))
      .where(
        and(
          sql`${works.sitelinks} > 0`,
          or(
            missing,
            and(isNull(en.article), lt(en.checkedAt, monthAgo)),
            and(isNull(pt.article), lt(pt.checkedAt, monthAgo)),
          ),
        ),
      )
      // Never asked about comes before asking again, so new works do not wait behind a recheck.
      .orderBy(sql`not ${missing}`, desc(works.sitelinks), works.id)
      .limit(Math.min(ROUND, budget - asked));
    articles += await findArticles(unasked.map((row) => row.wikidataId));
    asked += unasked.length;

    const unread = await db
      .select(article)
      .from(workSummaries)
      .where(and(isNotNull(workSummaries.article), isNull(workSummaries.fetchedAt)))
      .limit(ROUND);
    summaries += await fetchIntros(unread);
    fetched += unread.length;

    if (unasked.length === 0 && unread.length === 0) break;
    options.log(
      `  ${asked} works asked about, ${articles} with an article, ${summaries} summaries`,
    );
  }

  const stale = await db
    .select(article)
    .from(workSummaries)
    .where(and(isNotNull(workSummaries.article), lt(workSummaries.fetchedAt, monthAgo)))
    .orderBy(workSummaries.fetchedAt)
    .limit(budget);
  await fetchIntros(stale);
  return { asked, articles, fetched, summaries, reread: stale.length };
}
