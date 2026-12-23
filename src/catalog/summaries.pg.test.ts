import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "~/db";
import { type SummaryLanguage, workSummaries, works } from "~/db/schema";
import { summaryOf } from "~/features/works/works.summary";
import type { FetchedBatch } from "./api";
import { realWork } from "./fixtures/works";
import { loadWorks, newTally, removeWorks } from "./load";
import { fetchIntros, findArticles } from "./summaries";
import type { WikidataEntity } from "./wikidata";

// Made-up ids, so a catalog already in the database is left alone.
const WITH_ARTICLE = "Q990000000051";
const WITHOUT = "Q990000000052";
const IDS = [WITH_ARTICLE, WITHOUT];

// What Wikidata and Wikipedia would answer; nothing here touches the network.
const getEntities = async (ids: string[]): Promise<FetchedBatch> => ({
  entities: ids.map((id) => ({
    id,
    type: "item",
    sitelinks:
      id === WITH_ARTICLE ? { enwiki: { title: "Inception" }, ptwiki: { title: "A Origem" } } : {},
  })) as unknown as WikidataEntity[],
  redirects: {},
  missing: [],
});
const wikipediaIntros = async (titles: string[], language: SummaryLanguage) =>
  new Map(
    titles.map((title) => [
      title,
      language === "pt" ? `${title} é um filme de 2010.` : `${title} is a 2010 film.`,
    ]),
  );

const fixture = (wikidataId: string) => ({ ...realWork("Q25188"), wikidataId, externalIds: [] });

const cleanup = async () => {
  await getDb().delete(works).where(inArray(works.wikidataId, IDS));
  await getDb().delete(workSummaries).where(inArray(workSummaries.wikidataId, IDS));
};

describe("summaries stage", () => {
  beforeAll(async () => {
    await cleanup();
    await loadWorks(IDS.map(fixture));
  });
  afterAll(cleanup);

  it("records which works have an article in each language, and which have none", async () => {
    expect(await findArticles(IDS, getEntities)).toBe(2);
    const rows = await getDb()
      .select()
      .from(workSummaries)
      .where(inArray(workSummaries.wikidataId, IDS));
    const found = rows.map((row) => [row.wikidataId, row.language, row.article, row.fetchedAt]);
    expect(found.sort()).toEqual([
      [WITH_ARTICLE, "en", "Inception", null],
      [WITH_ARTICLE, "pt", "A Origem", null],
      [WITHOUT, "en", null, null],
      [WITHOUT, "pt", null, null],
    ]);
    expect(await summaryOf(WITH_ARTICLE, "pt")).toBeNull();
  });

  it("gives the page the reader's language, and the other one where that has nothing", async () => {
    const english = { wikidataId: WITH_ARTICLE, language: "en", article: "Inception" } as const;
    const portuguese = { wikidataId: WITH_ARTICLE, language: "pt", article: "A Origem" } as const;
    const inEnglish = { text: "Inception is a 2010 film.", article: "Inception", language: "en" };
    expect(await fetchIntros([english], wikipediaIntros)).toBe(1);
    expect(await summaryOf(WITH_ARTICLE, "pt")).toEqual(inEnglish);

    expect(await fetchIntros([english, portuguese], wikipediaIntros)).toBe(2);
    expect(await summaryOf(WITH_ARTICLE, "en")).toEqual(inEnglish);
    expect(await summaryOf(WITH_ARTICLE, "pt")).toEqual({
      text: "A Origem é um filme de 2010.",
      article: "A Origem",
      language: "pt",
    });
    expect(await summaryOf(WITHOUT, "pt")).toBeNull();
  });

  it("goes when the work goes", async () => {
    await removeWorks([WITH_ARTICLE], newTally());
    const rows = await getDb()
      .select()
      .from(workSummaries)
      .where(eq(workSummaries.wikidataId, WITH_ARTICLE));
    expect(rows).toHaveLength(0);
  });
});
