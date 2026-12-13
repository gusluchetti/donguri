/** The opening of a work's English Wikipedia article, for its page. */
import { eq } from "drizzle-orm";
import { getDb } from "~/db";
import { workSummaries } from "~/db/schema";

export async function summaryOf(
  workWikidataId: string,
): Promise<{ text: string; article: string } | null> {
  const [row] = await getDb()
    .select({ text: workSummaries.extract, article: workSummaries.article })
    .from(workSummaries)
    .where(eq(workSummaries.wikidataId, workWikidataId));
  return row?.text && row.article ? { text: row.text, article: row.article } : null;
}
