/** How a work is worded. Pure, shared by the list and title pages. */

const regionNames =
  typeof Intl !== "undefined" ? new Intl.DisplayNames(["en"], { type: "region" }) : null;

export function countryName(code: string): string {
  try {
    return regionNames?.of(code) ?? code;
  } catch {
    return code;
  }
}

export function mediaTypeLabel(type: string): string {
  if (type === "tv_series") return "TV";
  return type.charAt(0).toUpperCase() + type.slice(1);
}

/** How long a title runs, as short as a column allows: "814 ep", "125 min". */
export function lengthOf(item: {
  mediaType: string | null;
  episodeCount: number | null;
  runtimeMinutes: number | null;
}): string | null {
  if (item.mediaType === "tv_series" && item.episodeCount && item.episodeCount > 1)
    return `${item.episodeCount} ep`;
  if (item.mediaType === "movie" && item.runtimeMinutes) return `${item.runtimeMinutes} min`;
  return null;
}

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
