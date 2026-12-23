/**
 * A work as the pages read it: the `works` row with its years and dates worded, its countries
 * named and its ids on other sites laid out one per field.
 */

import type { Work } from "~/db/schema";
import { WORK_TYPES, type WorkKind, type WorkType } from "~/db/words";
import { genreRows } from "~/features/works/genre-words";
import { formatPartialDate, yearOf } from "~/lib/partial-date";
import { m } from "~/paraglide/messages";
import { countryName, typePlural } from "./works.format";
import { type SiteLink, siteLinks } from "./works.links";

/**
 * The orders a list of works is offered in. By year, the best known of each year come first;
 * "newest" starts at this year, so it does not open with whatever is announced for 2034.
 */
export const WORK_SORTS = ["popular", "newest", "oldest"] as const;
export type WorkSort = (typeof WORK_SORTS)[number];

export type WorkView = {
  id: string;
  wikidataId: string;
  /** How it is tracked; what people are shown is the type. */
  kind: WorkKind;
  type: WorkType;
  /** Finer than the type: "manhwa", "graphic_novel", "ep", "light_novel"… */
  format: string | null;
  title: string;
  originalTitle: string | null;
  originalLanguage: string | null;
  description: string | null;
  startYear: number | null;
  endYear: number | null;
  /** Release and end dates as far as they are known: "2008", "Feb 2008", "Feb 17, 2008". */
  released: string | null;
  ended: string | null;
  runtimeMinutes: number | null;
  seasonCount: number | null;
  episodeCount: number | null;
  /** Manga, comics and light novels: how many volumes, where Wikidata says. */
  volumeCount: number | null;
  sitelinksCount: number | null;
  countries: string[];
  genres: { id: string; name: string }[];
  imdbId: string | null;
  tmdbId: string | null;
  malId: string | null;
  anilistId: string | null;
  anidbId: string | null;
  igdbId: string | null;
  annId: string | null;
  tvdbId: string | null;
  tvmazeId: string | null;
  letterboxdId: string | null;
  rottenTomatoesId: string | null;
  hltbId: string | null;
  /** Books, manga, comics, albums and podcasts: their pages on other sites. */
  links: SiteLink[];
  /** Games: "ESRB T", "PEGI 12". */
  ageRatings: string[];
  posterUrl: string | null;
};

export function toWorkView(
  work: Work,
  externalIds: { source: string; value: string }[] = [],
): WorkView {
  const id = (source: string) => externalIds.find((e) => e.source === source)?.value ?? null;
  const tmdbMovie = id("tmdb_movie");
  const tmdbTv = id("tmdb_tv");
  return {
    id: work.id,
    wikidataId: work.wikidataId,
    kind: work.kind,
    type: work.type,
    format: work.format,
    title: work.title,
    originalTitle: work.originalTitle,
    originalLanguage: work.originalLanguage,
    description: work.description,
    startYear: yearOf(work.releaseDate),
    endYear: yearOf(work.endDate),
    released:
      work.releaseDate && work.releasePrecision
        ? formatPartialDate(work.releaseDate, work.releasePrecision)
        : null,
    ended:
      work.endDate && work.endPrecision ? formatPartialDate(work.endDate, work.endPrecision) : null,
    runtimeMinutes: work.runtimeMinutes,
    seasonCount: work.seasonCount,
    episodeCount: work.episodeCount,
    volumeCount: work.volumeCount,
    sitelinksCount: work.sitelinks,
    countries: work.countries.map(countryName),
    genres: genreRows(work.genres),
    imdbId: id("imdb"),
    tmdbId: tmdbTv ? `tv/${tmdbTv}` : tmdbMovie ? `movie/${tmdbMovie}` : null,
    malId: id("mal"),
    anilistId: id("anilist"),
    anidbId: id("anidb"),
    igdbId: id("igdb"),
    annId: id("ann"),
    tvdbId: id("tvdb"),
    tvmazeId: id("tvmaze"),
    letterboxdId: id("letterboxd"),
    rottenTomatoesId: id("rotten_tomatoes"),
    hltbId: id("hltb"),
    links: siteLinks(externalIds),
    ageRatings: work.ageRatings.map((rating) => rating.replace(":", " ").toUpperCase()),
    posterUrl: null,
  };
}

/** How many titles a page of search or of a list shows. */
export const PAGE_SIZE = 50;
/** How many pages a list goes on for; search finds fewer, two at most. */
export const PAGES = 20;

/** The types as tabs over a list of titles. */
export const typeTabs = (): { value: "all" | WorkType; label: string }[] => [
  { value: "all", label: m.all() },
  ...WORK_TYPES.map((value) => ({ value, label: typePlural(value) })),
];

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
  return item;
}
