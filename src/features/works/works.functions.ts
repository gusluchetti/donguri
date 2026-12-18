import { createServerFn } from "@tanstack/react-start";
import * as z from "zod/mini";
import { ensureFeed } from "~/catalog/feed";
import { type TagKind, tagRows } from "~/catalog/tags";
import { platformRows } from "~/db/platform-data";
import {
  albumCovers,
  episodesOfSeason,
  getWorkWithIds,
  listWorkRows,
  randomWorkId,
  searchWorkRows,
  seasonsOf,
} from "~/features/works/works.data";
import { type EntityGroup, entitiesOf } from "~/features/works/works.entities";
import { getCollection, type Related, relatedTo } from "~/features/works/works.related";
import { summaryOf } from "~/features/works/works.summary";
import {
  FILTER_TYPES,
  filterForMediaType,
  PAGES,
  toWorkView,
  WORK_SORTS,
  type WorkView,
} from "~/features/works/works.view";

export type PosterSize = "small" | "detail";

export function resolvePoster<T extends { posterUrl: string | null }>(
  item: T,
  size: PosterSize,
): T {
  const url = item.posterUrl;
  if (!url || size === "small") return item;

  // TMDB: w92 → w154 (minimum ≥ 152px)
  if (url.includes("/t/p/w92/")) {
    return { ...item, posterUrl: url.replace("/w92/", "/w154/") };
  }
  // AniList: medium → large
  if (url.includes("/cover/medium/")) {
    return { ...item, posterUrl: url.replace("/cover/medium/", "/cover/large/") };
  }
  // IGDB: t_cover_small → t_cover_big (no intermediate size exists)
  if (url.includes("t_cover_small")) {
    return { ...item, posterUrl: url.replace("t_cover_small", "t_cover_big") };
  }
  // Cover Art Archive: 250 → 500
  if (url.endsWith("/front-250")) {
    return { ...item, posterUrl: url.replace(/250$/, "500") };
  }
  return item;
}

/** What getWork returns (written out to break circular inference). */
type WorkDetail = WorkView & {
  /** A podcast whose feed is being read for the first time: its episodes are on their way. */
  feedReading: boolean;
  tags: { id: string; name: string; kind: TagKind }[];
  entities: EntityGroup[];
  /** The opening of the English Wikipedia article, and the article it is from. */
  summary: { text: string; article: string } | null;
  platforms: {
    id: string;
    slug: string;
    name: string;
    parentId: string | null;
    sortOrder: number | null;
    parentName: string | null;
  }[];
  seasons: {
    id: string;
    seasonNumber: number;
    episodeCount: number | null;
    title: string | null;
    dataSource: string;
  }[];
  related: Related;
};

const ListWorksInput = z.object({
  page: z._default(z.number().check(z.int(), z.minimum(1), z.maximum(PAGES)), 1),
  limit: z._default(z.number().check(z.minimum(1), z.maximum(100)), 50),
  mediaType: z.optional(z.enum(FILTER_TYPES)),
  search: z.optional(z.string()),
  sort: z.optional(z.enum(WORK_SORTS)),
});

const GetWorkInput = z.object({
  wikidataId: z.string(),
});

/** A title with everything its page shows: its facts, seasons and related titles. */
export type FullWork = NonNullable<Awaited<ReturnType<typeof getWork>>>;

/**
 * One page of works, with an optional kind and search.
 * Browsing: best known first or by year, PAGES pages at most.
 * Searching: the pages of the one capped answer from works.search.ts.
 */
export const listWorks = createServerFn({ method: "GET" })
  .validator(ListWorksInput)
  .handler(async ({ data }) => {
    const { page: number, limit, mediaType, search, sort } = data;
    const at = { offset: (number - 1) * limit, limit, sort };
    const trimmedSearch = search?.trim();
    const filter = filterForMediaType(mediaType);
    const page = trimmedSearch
      ? await searchWorkRows(trimmedSearch, filter, at)
      : await listWorkRows(filter, at);
    const covers = await albumCovers(page.items);
    return {
      items: page.items.map((work) => ({
        ...toWorkView(work),
        posterUrl: covers.get(work.id) ?? null,
      })),
      more: page.more && number < PAGES,
    };
  });

/**
 * Get a random work's Wikidata ID.
 */
export const getRandomWorkId = createServerFn({ method: "GET" }).handler(() => randomWorkId());

/**
 * Homepage sample: well-known works that have a poster, in an order that rotates every 30
 * minutes (seeded, so refreshes within a window agree). Empty until posters are imported.
 */
export const getSamplesForHomepage = createServerFn({ method: "GET" }).handler(async () => {
  const page = await listWorkRows({}, { limit: 100 });
  // Every title has a poster now (drawn where there is no picture), so any of them can be shown.
  const covers = await albumCovers(page.items);
  const samples: WorkView[] = page.items.map((work) => ({
    ...toWorkView(work),
    posterUrl: covers.get(work.id) ?? null,
  }));

  // Seeded PRNG (mulberry32)
  let t = (Math.floor(Date.now() / 1_800_000) | 0) + 0x6d_2b_79_f5;
  function rand() {
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  }
  for (let i = samples.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [samples[i], samples[j]] = [samples[j], samples[i]];
  }
  return samples.slice(0, 25).map((m) => resolvePoster(m, "detail"));
});

/**
 * Get a single work by Wikidata ID, with everything its page shows.
 */
export const getWork = createServerFn({ method: "GET" })
  .validator(GetWorkInput)
  .handler(async ({ data }): Promise<WorkDetail | null> => {
    const found = await getWorkWithIds(data.wikidataId);
    if (!found) return null;
    // A podcast's episodes come from its own feed, read the first time its page is opened.
    // The page does not wait for the show's host: it opens now and asks again while that runs.
    const feedReading = found.work.kind === "podcast" && (await ensureFeed(found.work.wikidataId));
    return {
      ...resolvePoster(toWorkView(found.work, found.externalIds), "detail"),
      feedReading,
      tags: tagRows(found.work.tags),
      entities: await entitiesOf(found.work.wikidataId),
      summary: await summaryOf(found.work.wikidataId),
      platforms: platformRows(found.work.platforms),
      seasons: await seasonsOf(found.work),
      related: await relatedTo(found.work),
    };
  });

/** The named, numbered episodes of one season. */
export const getSeasonEpisodes = createServerFn({ method: "GET" })
  .validator(z.object({ seasonId: z.string().check(z.regex(/^Q\d+(-feed)?$/)) }))
  .handler(({ data }) => episodesOfSeason(data.seasonId));

/** A series, franchise or universe with the catalog works in it, in order. */
export const getCollectionDetail = createServerFn({ method: "GET" })
  .validator(z.object({ wikidataId: z.string().check(z.regex(/^Q\d+$/)) }))
  .handler(({ data }) => getCollection(data.wikidataId));
