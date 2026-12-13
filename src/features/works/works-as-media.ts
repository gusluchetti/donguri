/**
 * Presents a v2 `works` row in the shape of v1's `media` row, so the existing catalog pages
 * keep working while the tables underneath are replaced kind by kind. Temporary: it goes away
 * when the pages read works directly.
 */
import type { Work, WorkKind } from "~/db/schema";
import { formatPartialDate, yearOf } from "~/lib/partial-date";
import { countryName } from "./works.format";

/** The row shape the catalog pages were written against (v1's `media` table, long gone). */
export type Media = {
  id: string;
  wikidataId: string;
  mediaType: "movie" | "tv_series" | "game";
  animationOrigin: string | null;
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
  sitelinksCount: number | null;
  countries: string[];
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
  /** Games: "ESRB T", "PEGI 12". */
  ageRatings: string[];
  posterUrl: string | null;
};

/** The name v1's pages and AT records use for a kind. */
export function mediaTypeOf(kind: WorkKind): Media["mediaType"] {
  return kind === "tv" ? "tv_series" : kind;
}

export function workToMedia(
  work: Work,
  externalIds: { source: string; value: string }[] = [],
): Media {
  const id = (source: string) => externalIds.find((e) => e.source === source)?.value ?? null;
  const tmdbMovie = id("tmdb_movie");
  const tmdbTv = id("tmdb_tv");
  return {
    id: work.id,
    wikidataId: work.wikidataId,
    mediaType: mediaTypeOf(work.kind),
    animationOrigin: work.isAnime ? "anime" : null,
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
    sitelinksCount: work.sitelinks,
    countries: work.countries.map(countryName),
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
    ageRatings: work.ageRatings.map((rating) => rating.replace(":", " ").toUpperCase()),
    posterUrl: null,
  };
}

type FilterType = "movie" | "tv_series" | "anime" | "game";

/** v1's type filter in v2 terms. */
export function filterForMediaType(mediaType: FilterType | undefined): {
  kind?: WorkKind;
  anime?: boolean;
} {
  if (!mediaType) return {};
  if (mediaType === "movie") return { kind: "movie", anime: false };
  if (mediaType === "tv_series") return { kind: "tv", anime: false };
  if (mediaType === "anime") return { anime: true };
  return { kind: "game" };
}
