/**
 * A work as the pages read it: the `works` row with its years and dates worded, its countries
 * named and its ids on other sites laid out one per field.
 *
 * `mediaType` ("tv_series" where the table's `kind` says "tv") is the name the records in
 * people's own repositories use; the pages still read it. Moving them to `kind` is its own
 * change.
 */

import { genreRows } from "~/catalog/genre-names";
import type { Work, WorkKind } from "~/db/schema";
import { formatPartialDate, yearOf } from "~/lib/partial-date";
import { countryName } from "./works.format";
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
  mediaType: "movie" | "tv_series" | "game" | "book" | "manga" | "comic" | "album" | "podcast";
  animationOrigin: string | null;
  /** Finer than the kind: "manhwa", "graphic_novel", "ep", "light_novel"… */
  subkind: string | null;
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

/** The name the pages and AT records use for a kind. */
export function mediaTypeOf(kind: WorkKind): WorkView["mediaType"] {
  return kind === "tv" ? "tv_series" : kind;
}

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
    mediaType: mediaTypeOf(work.kind),
    animationOrigin: work.isAnime ? "anime" : null,
    subkind: work.subkind,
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

/** What the search page can be narrowed to: a kind, or anime, which is movies and TV both. */
/** How many titles a page of search or of a list shows. */
export const PAGE_SIZE = 50;
/** How many pages a list goes on for; search finds fewer, two at most. */
export const PAGES = 20;

export const FILTER_TYPES = [
  "movie",
  "tv_series",
  "anime",
  "game",
  "book",
  "manga",
  "comic",
  "album",
  "podcast",
] as const;
export type FilterType = (typeof FILTER_TYPES)[number];

/** The kinds as tabs over a list of titles. */
export const KIND_TABS = [
  { value: "all", label: "All" },
  { value: "movie", label: "Movies" },
  { value: "tv_series", label: "TV" },
  { value: "anime", label: "Anime" },
  { value: "game", label: "Games" },
  { value: "book", label: "Books" },
  { value: "manga", label: "Manga" },
  { value: "comic", label: "Comics" },
  { value: "album", label: "Music" },
  { value: "podcast", label: "Podcasts" },
] as const;

/** The search page's type filter, as a filter on works. */
export function filterForMediaType(mediaType: FilterType | undefined): {
  kind?: WorkKind;
  anime?: boolean;
} {
  if (!mediaType) return {};
  if (mediaType === "movie") return { kind: "movie", anime: false };
  if (mediaType === "tv_series") return { kind: "tv", anime: false };
  if (mediaType === "anime") return { anime: true };
  return { kind: mediaType };
}
