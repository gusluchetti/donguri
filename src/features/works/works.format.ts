/** Display helpers for works. Pure, shared by the list and detail pages. */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function releaseYear(date: string | null): string | null {
  return date ? date.slice(0, 4) : null;
}

/** Shows only as much of the date as Wikidata actually knows. */
export function formatRelease(date: string | null, precision: string | null): string | null {
  if (!date) return null;
  const [year, month, day] = date.split("-");
  if (precision === "day") return `${Number(day)} ${MONTHS[Number(month) - 1]} ${year}`;
  if (precision === "month") return `${MONTHS[Number(month) - 1]} ${year}`;
  return year;
}

export function formatRuntime(minutes: number | null): string | null {
  if (!minutes) return null;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

export function kindLabel(work: {
  kind: string;
  subkind: string | null;
  isAnime: boolean;
}): string {
  const base =
    work.subkind === "short" ? "short film" : work.subkind === "tv_film" ? "TV film" : "film";
  return work.isAnime ? `anime ${base}` : base;
}

const regionNames =
  typeof Intl !== "undefined" ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
const languageNames =
  typeof Intl !== "undefined" ? new Intl.DisplayNames(["en"], { type: "language" }) : null;

export function countryName(code: string): string {
  try {
    return regionNames?.of(code) ?? code;
  } catch {
    return code;
  }
}

export function languageName(code: string): string {
  try {
    return languageNames?.of(code) ?? code;
  } catch {
    return code;
  }
}

const EXTERNAL_LINKS: Record<string, { label: string; url: (value: string) => string }> = {
  imdb: { label: "IMDb", url: (v) => `https://www.imdb.com/title/${v}/` },
  tmdb_movie: { label: "TMDB", url: (v) => `https://www.themoviedb.org/movie/${v}` },
  mal: { label: "MyAnimeList", url: (v) => `https://myanimelist.net/anime/${v}` },
  anilist: { label: "AniList", url: (v) => `https://anilist.co/anime/${v}` },
  anidb: { label: "AniDB", url: (v) => `https://anidb.net/anime/${v}` },
  ann: {
    label: "Anime News Network",
    url: (v) => `https://www.animenewsnetwork.com/encyclopedia/anime.php?id=${v}`,
  },
};

export function externalLink(source: string, value: string): { label: string; url: string } | null {
  const entry = EXTERNAL_LINKS[source];
  return entry ? { label: entry.label, url: entry.url(encodeURIComponent(value)) } : null;
}
