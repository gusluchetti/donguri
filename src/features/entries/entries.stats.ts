/** Small figures about a catalog, counted from its entries: for the rail and the profile. */
import { displayMediaType } from "~/features/works/works.format";

type Kinded = { mediaType: string | null; animationOrigin: string | null };
type Rated = { rating: number | null };
type Finished = { status: string | null; completedAt: Date | string | null };

/** How many entries there are of each kind, by media type ("movie", "tv_series", "anime", "game"). */
export function kindCounts(entries: readonly Kinded[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const entry of entries) {
    if (!entry.mediaType) continue;
    const type = displayMediaType(entry.mediaType, entry.animationOrigin);
    counts[type] = (counts[type] ?? 0) + 1;
  }
  return counts;
}

/** How many entries carry each rating: 101 counts, for 0 to 100. */
export function ratingCounts(entries: readonly Rated[]): number[] {
  const counts = new Array<number>(101).fill(0);
  for (const { rating } of entries) {
    if (rating != null && rating >= 0 && rating <= 100) counts[Math.round(rating)] += 1;
  }
  return counts;
}

/**
 * Counts with their sharpest steps softened: each takes half of itself and a quarter of each
 * neighbor. The total stays the same.
 */
export function softened(counts: readonly number[]): number[] {
  const at = (index: number) => counts[Math.max(0, Math.min(counts.length - 1, index))];
  return counts.map((count, index) => (at(index - 1) + 2 * count + at(index + 1)) / 4);
}

/** The mean of the ratings given, rounded, or null when nothing is rated. */
export function averageRating(entries: readonly Rated[]): number | null {
  const rated = entries.flatMap((entry) => (entry.rating == null ? [] : [entry.rating]));
  return rated.length ? Math.round(rated.reduce((a, b) => a + b, 0) / rated.length) : null;
}

/** The entries that became done in a year (UTC, so the server and the browser count alike). */
export function doneIn<T extends Finished>(entries: readonly T[], year: number): T[] {
  return entries.filter(
    (entry) =>
      entry.status === "done" &&
      entry.completedAt != null &&
      new Date(entry.completedAt).getUTCFullYear() === year,
  );
}
