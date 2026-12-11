/**
 * Presents a v2 `works` row in the shape of v1's `media` row, so the existing catalog pages
 * keep working while the tables underneath are replaced kind by kind. Temporary: it goes away
 * when the pages read works directly.
 */
import type { Media, Work } from "~/db/schema";
import { countryName } from "./works.format";

export function workToMedia(
  work: Work,
  externalIds: { source: string; value: string }[] = [],
): Media {
  const id = (source: string) => externalIds.find((e) => e.source === source)?.value ?? null;
  const tmdb = id("tmdb_movie");
  return {
    id: work.id,
    wikidataId: work.wikidataId,
    mediaType: "movie",
    animationOrigin: work.isAnime ? "anime" : null,
    title: work.title,
    originalTitle: work.originalTitle,
    originalLanguage: work.originalLanguage,
    description: work.description,
    startYear: work.releaseDate ? Number.parseInt(work.releaseDate.slice(0, 4), 10) : null,
    endYear: null,
    runtimeMinutes: work.runtimeMinutes,
    seasonCount: null,
    episodeCount: null,
    sitelinksCount: work.sitelinks,
    qrankPct: null,
    sitelinksPct: null,
    popularityScore: null,
    countryOfOrigin: work.countries.map(countryName).join(", ") || null,
    imdbId: id("imdb"),
    tmdbId: tmdb ? `movie/${tmdb}` : null,
    malId: id("mal"),
    anilistId: id("anilist"),
    anidbId: id("anidb"),
    igdbId: null,
    annId: id("ann"),
    tvdbId: null,
    tvmazeId: null,
    posterUrl: null,
    searchTitle: null,
    aliases: null,
    createdAt: work.createdAt,
    updatedAt: work.updatedAt,
  };
}

type FilterType = "movie" | "tv_series" | "anime" | "game";

/** v1's type filter in v2 terms; null when the catalog has nothing of that type yet. */
export function filterForMediaType(
  mediaType: FilterType | undefined,
): { kind?: "movie"; anime?: boolean } | null {
  if (!mediaType) return {};
  if (mediaType === "movie") return { kind: "movie", anime: false };
  if (mediaType === "anime") return { anime: true };
  return null;
}
