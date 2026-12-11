import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Media } from "~/db/schema";
import {
  getWorkWithIds,
  listWorkRows,
  randomWorkId,
  searchWorkRows,
} from "~/features/works/works.data";
import { filterForMediaType, workToMedia } from "~/features/works/works-as-media";
import { getCacheArrays } from "./popular-cache";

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
  genres: {
    id: string;
    slug: string;
    name: string;
    parentId: string | null;
    sortOrder: number | null;
    parentName: string | null;
  }[];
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
};

const ListMediaInput = z.object({
  cursor: z.string().optional(),
  limit: z.number().min(1).max(100).default(50),
  mediaType: z.enum(["movie", "tv_series", "anime", "game"]).optional(),
  search: z.string().optional(),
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
  .inputValidator(ListMediaInput)
  .handler(async ({ data }) => {
    const { cursor, limit, mediaType, search } = data;
    const trimmedSearch = search?.trim();
    const filter = filterForMediaType(mediaType);
    if (!filter) return { items: [], nextCursor: null };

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
 * Homepage sample: 2 per type = 8 items with posters.
 * Seeded PRNG (rotates every 30 min) keeps selection stable across refreshes.
 * Display order is shuffled client-side.
 */
export const getSamplesForHomepage = createServerFn({ method: "GET" }).handler(async () => {
  const { byType } = await getCacheArrays();
  const PerType = 25;
  const types = ["movie", "tv_series", "anime", "game"] as const;

  // Seeded PRNG (mulberry32) — deterministic per 30-min window
  const seed = Math.floor(Date.now() / 1_800_000);
  let t = (seed | 0) + 0x6d_2b_79_f5;
  function rand() {
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  }

  const samples: Media[] = [];
  for (const type of types) {
    const withPosters = byType[type].filter((m) => m.posterUrl);
    // Fisher-Yates with seeded rand
    for (let i = withPosters.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [withPosters[i], withPosters[j]] = [withPosters[j], withPosters[i]];
    }
    samples.push(...withPosters.slice(0, PerType));
  }

  // Final shuffle for mixed display order
  for (let i = samples.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [samples[i], samples[j]] = [samples[j], samples[i]];
  }

  return samples.map((m) => resolveMediaPoster(m, "detail"));
});

/**
 * Get a single work by Wikidata ID, in v1's media-detail shape. Genres, platforms and seasons
 * are empty until their slices land.
 */
export const getMedia = createServerFn({ method: "GET" })
  .inputValidator(GetMediaInput)
  .handler(async ({ data }): Promise<MediaDetail | null> => {
    const found = await getWorkWithIds(data.wikidataId);
    if (!found) return null;
    return {
      ...workToMedia(found.work, found.externalIds),
      genres: [],
      platforms: [],
      seasons: [],
    };
  });
