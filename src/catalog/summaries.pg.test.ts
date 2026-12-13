import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "~/db";
import { workSummaries, works } from "~/db/schema";
import { summaryOf } from "~/features/works/works.summary";
import type { FetchedBatch } from "./api";
import { type ClassifiedWork, classify, isWork, type Refs } from "./classify";
import entitiesJson from "./fixtures/entities.json";
import refsJson from "./fixtures/refs.json";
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
    sitelinks: id === WITH_ARTICLE ? { enwiki: { site: "enwiki", title: "Inception" } } : {},
  })) as unknown as WikidataEntity[],
  redirects: {},
  missing: [],
});
const wikipediaIntros = async (titles: string[]) =>
  new Map(titles.map((title) => [title, `${title} is a 2010 film. It is about dreams.`]));

function fixture(wikidataId: string): ClassifiedWork {
  const entities = entitiesJson as unknown as Record<string, WikidataEntity>;
  const result = classify(entities.Q25188, refsJson as Refs);
  if (!result.ok || !isWork(result.item)) throw new Error("fixture rejected");
  return { ...result.item, wikidataId, externalIds: [] };
}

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

  it("records which works have an English article, and which have none", async () => {
    expect(await findArticles(IDS, getEntities)).toBe(1);
    const rows = await getDb()
      .select()
      .from(workSummaries)
      .where(inArray(workSummaries.wikidataId, IDS));
    expect(rows.find((row) => row.wikidataId === WITH_ARTICLE)).toMatchObject({
      article: "Inception",
      extract: null,
      fetchedAt: null,
    });
    expect(rows.find((row) => row.wikidataId === WITHOUT)).toMatchObject({ article: null });
    expect(await summaryOf(WITH_ARTICLE)).toBeNull();
  });

  it("stores the opening of the article and gives it to the page", async () => {
    expect(
      await fetchIntros([{ wikidataId: WITH_ARTICLE, article: "Inception" }], wikipediaIntros),
    ).toBe(1);
    expect(await summaryOf(WITH_ARTICLE)).toEqual({
      text: "Inception is a 2010 film. It is about dreams.",
      article: "Inception",
    });
    expect(await summaryOf(WITHOUT)).toBeNull();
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
