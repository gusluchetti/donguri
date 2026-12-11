/**
 * Presents a v2 `works` row in the shape of v1's `media` row, so the existing catalog pages
 * keep working while the tables underneath are replaced kind by kind. Temporary: it goes away
 * when the pages read works directly.
 */
import type { Work, WorkKind } from "~/db/schema";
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
  runtimeMinutes: number | null;
  seasonCount: number | null;
  episodeCount: number | null;
  sitelinksCount: number | null;
  countryOfOrigin: string | null;
  imdbId: string | null;
  tmdbId: string | null;
  malId: string | null;
  anilistId: string | null;
  anidbId: string | null;
  igdbId: string | null;
  annId: string | null;
  tvdbId: string | null;
  tvmazeId: string | null;
  posterUrl: string | null;
};

/** The name v1's pages and AT records use for a kind. */
export function mediaTypeOf(kind: WorkKind): Media["mediaType"] {
  return kind === "tv" ? "tv_series" : "movie";
}

const year = (date: string | null) => (date ? Number.parseInt(date.slice(0, 4), 10) : null);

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
    startYear: year(work.releaseDate),
    endYear: year(work.endDate),
    runtimeMinutes: work.runtimeMinutes,
    seasonCount: work.seasonCount,
    episodeCount: work.episodeCount,
    sitelinksCount: work.sitelinks,
    countryOfOrigin: work.countries.map(countryName).join(", ") || null,
    imdbId: id("imdb"),
    tmdbId: tmdbTv ? `tv/${tmdbTv}` : tmdbMovie ? `movie/${tmdbMovie}` : null,
    malId: id("mal"),
    anilistId: id("anilist"),
    anidbId: id("anidb"),
    igdbId: null,
    annId: id("ann"),
    tvdbId: id("tvdb"),
    tvmazeId: id("tvmaze"),
    posterUrl: null,
  };
}

type FilterType = "movie" | "tv_series" | "anime" | "game";

/** v1's type filter in v2 terms; null when the catalog has nothing of that type yet. */
export function filterForMediaType(
  mediaType: FilterType | undefined,
): { kind?: WorkKind; anime?: boolean } | null {
  if (!mediaType) return {};
  if (mediaType === "movie") return { kind: "movie", anime: false };
  if (mediaType === "tv_series") return { kind: "tv", anime: false };
  if (mediaType === "anime") return { anime: true };
  return null;
}
