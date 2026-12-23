/** The opening of a work's Wikipedia article, for its page. */
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { getDb } from "~/db";
import { type SummaryLanguage, workSummaries } from "~/db/schema";

export interface Summary {
  text: string;
  article: string;
  language: SummaryLanguage;
}

/** In the language asked for; where that Wikipedia has nothing, in the other one. */
export async function summaryOf(
  workWikidataId: string,
  language: SummaryLanguage,
): Promise<Summary | null> {
  const [row] = await getDb()
    .select({
      text: workSummaries.extract,
      article: workSummaries.article,
      language: workSummaries.language,
    })
    .from(workSummaries)
    .where(and(eq(workSummaries.wikidataId, workWikidataId), isNotNull(workSummaries.extract)))
    .orderBy(sql`${workSummaries.language} <> ${language}`)
    .limit(1);
  return row?.text && row.article ? { ...row, text: row.text, article: row.article } : null;
}
