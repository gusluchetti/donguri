import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { getDb } from "~/db";
import { podcastEpisodes, podcastFeeds } from "~/db/schema";
import { ensureFeed, type FeedEpisode, storedEpisodeCount, storeEpisodes } from "./feed";

// A made-up id, so a catalog already in the database is left alone.
const SHOW = "Q990000000901";
const episode = (guid: string, publishedOn: string, title = guid): FeedEpisode => ({
  guid,
  title,
  publishedOn,
  durationSeconds: null,
});
const clean = async () => {
  await getDb().delete(podcastEpisodes).where(eq(podcastEpisodes.workWikidataId, SHOW));
  await getDb().delete(podcastFeeds).where(eq(podcastFeeds.workWikidataId, SHOW));
};
const stored = () =>
  getDb()
    .select({
      guid: podcastEpisodes.guid,
      number: podcastEpisodes.number,
      title: podcastEpisodes.title,
    })
    .from(podcastEpisodes)
    .where(eq(podcastEpisodes.workWikidataId, SHOW))
    .orderBy(asc(podcastEpisodes.number));

beforeAll(clean);
afterAll(clean);

it("an episode keeps its number when the feed drops older ones and adds new ones", async () => {
  const db = getDb();
  expect(
    await storeEpisodes(db, SHOW, [episode("a", "2024-01-01"), episode("b", "2024-01-08")]),
  ).toEqual({ added: 2, total: 2 });

  // The feed now keeps only its latest two, and one of them was renamed.
  expect(
    await storeEpisodes(db, SHOW, [
      episode("b", "2024-01-08", "b, renamed"),
      episode("c", "2024-01-15"),
    ]),
  ).toEqual({ added: 1, total: 3 });

  expect(await stored()).toEqual([
    { guid: "a", number: 1, title: "a" },
    { guid: "b", number: 2, title: "b, renamed" },
    { guid: "c", number: 3, title: "c" },
  ]);
  expect(await storedEpisodeCount(SHOW)).toBe(3);
});

it("a show's page does not wait for its feed: the first read runs behind it", async () => {
  await clean();
  const started = Date.now();
  // Never read: the page is told the episodes are on their way, at once.
  expect(await ensureFeed(SHOW)).toBe(true);
  expect(Date.now() - started).toBeLessThan(1000);
  // Once the read has ended, well or badly, the page is no longer told to ask again.
  await expect
    .poll(() => getDb().select().from(podcastFeeds).where(eq(podcastFeeds.workWikidataId, SHOW)), {
      timeout: 5000,
    })
    .toHaveLength(1);
  expect(await ensureFeed(SHOW)).toBe(false);
});
