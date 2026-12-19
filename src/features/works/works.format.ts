/** How a work is worded. Pure, shared by the list and title pages. */

const regionNames =
  typeof Intl !== "undefined" ? new Intl.DisplayNames(["en"], { type: "region" }) : null;

/** How many titles the catalog holds, as the pages say it. Set again after a load that moves it. */
export const TITLE_COUNT = "1.1M";

export function countryName(code: string): string {
  try {
    return regionNames?.of(code) ?? code;
  } catch {
    return code;
  }
}

export function mediaTypeLabel(type: string): string {
  if (type === "tv_series") return "TV";
  // The kind is Music; an album is one of its titles.
  if (type === "album") return "Music";
  return type.charAt(0).toUpperCase() + type.slice(1);
}

/** How long a title runs, as short as a column allows: "814 ep", "125 min", "30 vol". */
export function lengthOf(item: {
  mediaType: string | null;
  episodeCount: number | null;
  runtimeMinutes: number | null;
  volumeCount?: number | null;
}): string | null {
  if (item.mediaType === "tv_series" && item.episodeCount && item.episodeCount > 1)
    return `${item.episodeCount} ep`;
  if (item.mediaType === "movie" && item.runtimeMinutes) return `${item.runtimeMinutes} min`;
  if (item.volumeCount && item.volumeCount > 1) return `${item.volumeCount} vol`;
  return null;
}

/** A finer type than the kind, worded: a manga that is a manhwa, an album that is an EP. */
const SUBKIND_LABEL: Record<string, string> = {
  expansion: "Expansion",
  dlc: "DLC",
  compilation: "Compilation",
  short: "Short",
  tv_film: "TV film",
  miniseries: "Miniseries",
  ova: "OVA",
  ona: "ONA",
  light_novel: "Light novel",
  novella: "Novella",
  story_collection: "Story collection",
  manhwa: "Manhwa",
  manhua: "Manhua",
  webtoon: "Webtoon",
  graphic_novel: "Graphic novel",
  webcomic: "Webcomic",
  ep: "EP",
  live: "Live album",
  soundtrack: "Soundtrack",
  mixtape: "Mixtape",
};
export const subkindLabel = (subkind: string | null | undefined): string | undefined =>
  subkind ? SUBKIND_LABEL[subkind] : undefined;

/** Display type: animation origin when present, otherwise base type. Used for badges/colors/filters. */
export function displayMediaType(mediaType: string, animationOrigin: string | null): string {
  return animationOrigin ?? mediaType;
}

/** At most `size` of a list, in order, keeping the item at `at` in view (the start, when -1). */
export function around<T>(all: T[], at: number, size: number): T[] {
  if (all.length <= size) return all;
  const start = Math.min(Math.max(0, at - Math.floor(size / 2)), all.length - size);
  return all.slice(start, start + size);
}

/** What a poster wants of a title's genres: the first two as stored, with a space between. */
export function genrePair(genres: readonly { id: string }[]): string {
  return genres.length > 1 ? `${genres[0].id} ${genres[1].id}` : (genres[0]?.id ?? "");
}
