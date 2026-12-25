import { createServerFn } from "@tanstack/react-start";
import * as z from "zod/mini";
import { ensureFeed } from "~/catalog/feed";
import { tracksOf } from "~/catalog/musicbrainz";
import { type TagKind, tagRows } from "~/catalog/tags";
import { platformRows } from "~/db/platform-data";
import { getSessionData } from "~/features/auth/auth.session";
import {
  episodesOfSeason,
  getWorkWithIds,
  listWorkRows,
  randomWorkId,
  searchWorkRows,
  seasonsOf,
  type WorkFilter,
} from "~/features/works/works.data";
import { type EntityGroup, entitiesOf } from "~/features/works/works.entities";
import { filtersSchema } from "~/features/works/works.filters";
import { picturesOf, pictureUrl, withPosters } from "~/features/works/works.pictures";
import { getCollection, type Related, relatedTo } from "~/features/works/works.related";
import { type Summary, summaryOf } from "~/features/works/works.summary";
import { PAGES, toWorkView, WORK_SORTS, type WorkView } from "~/features/works/works.view";
import { getLocale } from "~/paraglide/runtime";

/** What getWork returns (written out to break circular inference). */
type WorkDetail = WorkView & {
  /** A podcast whose feed is being read for the first time: its episodes are on their way. */
  feedReading: boolean;
  tags: { id: string; name: string; kind: TagKind }[];
  entities: EntityGroup[];
  /** The opening of the English Wikipedia article, and the article it is from. */
  summary: Summary | null;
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
    fromTvmaze: boolean;
  }[];
  /** Its picture on Wikimedia Commons, who made it and the license it is shown under. */
  picture: {
    file: string;
    author: string | null;
    license: string;
    licenseUrl: string | null;
  } | null;
  related: Related;
};

const ListWorksInput = z.object({
  page: z._default(z.number().check(z.int(), z.minimum(1), z.maximum(PAGES)), 1),
  limit: z._default(z.number().check(z.minimum(1), z.maximum(100)), 50),
  filters: z.optional(filtersSchema),
  search: z.optional(z.string()),
  sort: z.optional(z.enum(WORK_SORTS)),
});

const GetWorkInput = z.object({
  wikidataId: z.string(),
});

/** A title with everything its page shows: its facts, seasons and related titles. */
export type FullWork = NonNullable<Awaited<ReturnType<typeof getWork>>>;

/**
 * One page of works, with optional filters and search.
 * Browsing: best known first or by year, PAGES pages at most.
 * Searching: the pages of the one capped answer from works.search.ts.
 */
export const listWorks = createServerFn({ method: "GET" })
  .validator(ListWorksInput)
  .handler(async ({ data }) => {
    const { page: number, limit, filters, search, sort } = data;
    const at = { offset: (number - 1) * limit, limit, sort };
    const trimmedSearch = search?.trim();
    const { type, genres, years, ratings, status } = filters ?? {};
    // By status or rating: the reader's own titles, and none for someone with no catalog.
    const own = !!status || !!ratings;
    const session = own ? await getSessionData() : null;
    if (own && !session) return { items: [], more: false };
    const filter: WorkFilter = {
      type,
      genres,
      years,
      mine: session ? { userId: session.userId, status, ratings } : undefined,
    };
    const page = trimmedSearch
      ? await searchWorkRows(trimmedSearch, filter, at)
      : await listWorkRows(filter, at);
    return {
      items: await withPosters(page.items.map((work) => toWorkView(work))),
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
  const samples: WorkView[] = page.items.map((work) => toWorkView(work));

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
  return withPosters(samples.slice(0, 25));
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
    const { wikidataId } = found.work;
    const [pictures, entities, summary, seasons, related] = await Promise.all([
      picturesOf([wikidataId]),
      entitiesOf(wikidataId),
      summaryOf(wikidataId, getLocale()),
      seasonsOf(found.work),
      relatedTo(found.work),
    ]);
    const stored = pictures.get(wikidataId);
    return {
      ...toWorkView(found.work, found.externalIds),
      posterUrl: stored ? pictureUrl(stored, "l") : null,
      picture: stored
        ? {
            file: stored.file,
            author: stored.author,
            license: stored.license,
            licenseUrl: stored.licenseUrl,
          }
        : null,
      feedReading,
      tags: tagRows(found.work.tags),
      entities,
      summary,
      platforms: platformRows(found.work.platforms),
      seasons,
      related,
    };
  });

/** The named, numbered episodes of one season. */
export const getSeasonEpisodes = createServerFn({ method: "GET" })
  .validator(z.object({ seasonId: z.string().check(z.regex(/^Q\d+(-feed|-s\d+)?$/)) }))
  .handler(({ data }) => episodesOfSeason(data.seasonId));

/** An album's tracks. The page asks once it is open: the first time, they are read just then. */
export const getAlbumTracks = createServerFn({ method: "GET" })
  .validator(z.object({ wikidataId: z.string().check(z.regex(/^Q\d+$/)) }))
  .handler(({ data }) => tracksOf(data.wikidataId));

/** A series, franchise or universe with the catalog works in it, in order. */
export const getCollectionDetail = createServerFn({ method: "GET" })
  .validator(z.object({ wikidataId: z.string().check(z.regex(/^Q\d+$/)) }))
  .handler(({ data }) => getCollection(data.wikidataId));
