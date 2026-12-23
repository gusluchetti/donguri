import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { getDb } from "~/db";
import { entries, seasons, tvmazeShows, users, works } from "~/db/schema";
import { signInWithIdentity } from "~/features/auth/auth.store";
import { saveEntry } from "~/features/entries/entries.data";
import { episodesOfSeason, seasonsOf } from "~/features/works/works.data";
import { madeUp } from "./fixtures/works";
import { loadWorks } from "./load";
import { storeShow, type TvmazeEpisode } from "./tvmaze";

// Made-up ids, so a catalog already in the database is left alone.
const SHOW = "Q990000000701";
const SEASON = "Q990000000702";
let userId: string;

const run = (season: number, count: number): TvmazeEpisode[] =>
  Array.from({ length: count }, (_, i) => ({
    season,
    number: i + 1,
    title: `${season}x${i + 1}`,
    airDate: null,
  }));
const store = (episodes: TvmazeEpisode[], changed = 1) =>
  storeShow(getDb(), { workWikidataId: SHOW, tvmazeId: 7, changed }, episodes);
const shown = async () => {
  const [work] = await getDb().select().from(works).where(eq(works.wikidataId, SHOW));
  return (await seasonsOf(work)).map((s) => [s.id, s.episodeCount, s.fromTvmaze]);
};
const clean = async () => {
  const db = getDb();
  await db.delete(tvmazeShows).where(eq(tvmazeShows.workWikidataId, SHOW));
  await db.delete(seasons).where(eq(seasons.wikidataId, SEASON));
  await db.delete(entries).where(eq(entries.wikidataId, SHOW));
  await db.update(works).set({ episodeCount: null }).where(eq(works.wikidataId, SHOW));
};

beforeAll(async () => {
  await loadWorks([madeUp(SHOW, "Zorvath Rising", { kind: "tv", type: "tv", relations: [] })]);
  ({ userId } = await signInWithIdentity(getDb(), {
    provider: "google",
    subject: `tvmaze-test-${crypto.randomUUID()}`,
    handle: "tvm",
  }));
});
beforeEach(clean);
afterAll(async () => {
  await clean();
  await getDb()
    .delete(works)
    .where(inArray(works.wikidataId, [SHOW]));
  await getDb().delete(users).where(eq(users.id, userId));
});

it("shows TVmaze's seasons where Wikidata has none, and what it lists now", async () => {
  expect(await shown()).toEqual([]);
  await store([...run(1, 13), ...run(2, 12)]);
  await store([...run(1, 13), ...run(2, 13)], 2);
  expect(await shown()).toEqual([
    [`${SHOW}-s1`, 13, true],
    [`${SHOW}-s2`, 13, true],
  ]);
  expect((await episodesOfSeason(`${SHOW}-s2`))[0]).toEqual({
    number: 1,
    title: "2x1",
    airDate: null,
  });
});

it("leaves Wikidata's season as it is, and names its episodes only at the same length", async () => {
  await getDb()
    .insert(seasons)
    .values({ wikidataId: SEASON, seriesWikidataId: SHOW, number: 1, episodeCount: 13 });
  await store([...run(1, 13), ...run(2, 5)]);
  expect(await shown()).toEqual([[SEASON, 13, true]]);
  expect(await episodesOfSeason(SEASON)).toHaveLength(13);
  await store(run(1, 12), 2);
  expect(await shown()).toEqual([[SEASON, 13, false]]);
  expect(await episodesOfSeason(SEASON)).toEqual([]);
});

it("keeps the single run somebody has already logged episodes on, for good", async () => {
  const db = getDb();
  await db.update(works).set({ episodeCount: 26 }).where(eq(works.wikidataId, SHOW));
  await saveEntry(db, userId, {
    wikidataId: SHOW,
    status: "current",
    times: [{ done: false, episodes: { "1": { "20": "2026-12-01" } } }],
  });
  await store([...run(1, 13), ...run(2, 13)]);
  await store([...run(1, 13), ...run(2, 14)], 2);
  expect(await shown()).toEqual([[`${SHOW}-all`, 26, false]]);
});

it("splits a run nobody logged on, and a later log does not join it again", async () => {
  const db = getDb();
  await db.update(works).set({ episodeCount: 26 }).where(eq(works.wikidataId, SHOW));
  await store([...run(1, 13), ...run(2, 13)]);
  await saveEntry(db, userId, {
    wikidataId: SHOW,
    status: "current",
    times: [{ done: false, episodes: { "2": { "1": "2026-12-01" } } }],
  });
  await store([...run(1, 13), ...run(2, 14)], 2);
  expect(await shown()).toHaveLength(2);
});
