import { createServerFn } from "@tanstack/react-start";
import * as z from "zod/mini";
import { genreRows } from "~/catalog/genres";
import { type TagKind, tagRows } from "~/catalog/tags";
import { platformRows } from "~/db/platform-data";
import {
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
import { filterForMediaType, type Media, workToMedia } from "~/features/works/works-as-media";

export type PosterSize = "small" | "detail";

export function resolveMediaPoster<T extends { posterUrl: string | null }>(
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
  return item;
}

/** Return type of getMedia (defined explicitly to break circular inference). */
type MediaDetail = Media & {
  genres: { id: string; name: string }[];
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

const ListMediaInput = z.object({
  cursor: z.optional(z.string()),
  limit: z._default(z.number().check(z.minimum(1), z.maximum(100)), 50),
  mediaType: z.optional(z.enum(["movie", "tv_series", "anime", "game"])),
  search: z.optional(z.string()),
});

const GetMediaInput = z.object({
  wikidataId: z.string(),
});

/**
 * List media with cursor-based pagination, optional type filter and search.
 * Browse mode: keyset pagination, best known first.
 * Search mode: one capped page from the two-step search in works.search.ts.
 * Reads catalog v2 (`works`) and presents it in v1's `media` shape.
 */
export const listMedia = createServerFn({ method: "GET" })
  .validator(ListMediaInput)
  .handler(async ({ data }) => {
    const { cursor, limit, mediaType, search } = data;
    const trimmedSearch = search?.trim();
    const filter = filterForMediaType(mediaType);
    const page = trimmedSearch
      ? await searchWorkRows(trimmedSearch, filter, limit)
      : await listWorkRows(filter, { cursor, limit });
    return { items: page.items.map((work) => workToMedia(work)), nextCursor: page.nextCursor };
  });

/**
 * Get a random work's Wikidata ID.
 */
export const getRandomMediaId = createServerFn({ method: "GET" }).handler(() => randomWorkId());

/**
 * Homepage sample: well-known works that have a poster, in an order that rotates every 30
 * minutes (seeded, so refreshes within a window agree). Empty until posters are imported.
 */
export const getSamplesForHomepage = createServerFn({ method: "GET" }).handler(async () => {
  const page = await listWorkRows({}, { limit: 100 });
  const samples: Media[] = page.items.map((work) => workToMedia(work)).filter((m) => m.posterUrl);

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
  return samples.slice(0, 25).map((m) => resolveMediaPoster(m, "detail"));
});

/**
 * Get a single work by Wikidata ID, in v1's media-detail shape.
 */
export const getMedia = createServerFn({ method: "GET" })
  .validator(GetMediaInput)
  .handler(async ({ data }): Promise<MediaDetail | null> => {
    const found = await getWorkWithIds(data.wikidataId);
    if (!found) return null;
    return {
      ...workToMedia(found.work, found.externalIds),
      genres: genreRows(found.work.genres),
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
  .validator(z.object({ seasonId: z.string().check(z.regex(/^Q\d+$/)) }))
  .handler(({ data }) => episodesOfSeason(data.seasonId));

/** A series, franchise or universe with the catalog works in it, in order. */
export const getCollectionDetail = createServerFn({ method: "GET" })
  .validator(z.object({ wikidataId: z.string().check(z.regex(/^Q\d+$/)) }))
  .handler(({ data }) => getCollection(data.wikidataId));
