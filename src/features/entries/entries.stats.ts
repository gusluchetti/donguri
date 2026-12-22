/** Figures about a catalog, counted from its entries: for the profile, the stats and a year. */

import type { Time } from "~/features/entries/entries.tracking";
import { genreRows } from "~/features/works/genre-words";
import { displayMediaType } from "~/features/works/works.format";

type Kinded = { mediaType: string | null; animationOrigin: string | null };
type Rated = { rating: number | null };
type Finished = { times: readonly Time[]; completedAt: Date | string | null };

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

const isoDay = (at: Date | string) => new Date(at).toISOString().slice(0, 10);

/**
 * The days a title was finished on, each time through. A title done with no day given counts on
 * the day it was marked done (in UTC, so the server and the browser count alike); one that was
 * imported without a day has neither, and counts on none.
 */
export function finishDays({ times, completedAt }: Finished): string[] {
  const days = times.flatMap((time) => (time.done && time.finishedOn ? [time.finishedOn] : []));
  return days.length || !completedAt ? days : [isoDay(completedAt)];
}

/** The entries finished in a year, whichever time through it was. */
export function doneIn<T extends Finished>(entries: readonly T[], year: number): T[] {
  return entries.filter((entry) => finishDays(entry).some((day) => day.startsWith(`${year}-`)));
}

export interface GenreFigure {
  id: string;
  name: string;
  count: number;
  /** The average rating of those rated. */
  average: number | null;
}

/** The genres the titles have, most common first; of two as common, the first by name. */
export function genreFigures(
  entries: readonly (Rated & { genreIds: readonly string[] })[],
): GenreFigure[] {
  const byGenre = new Map<string, Rated[]>();
  for (const entry of entries) {
    for (const id of entry.genreIds) {
      const rated = byGenre.get(id);
      if (rated) rated.push(entry);
      else byGenre.set(id, [entry]);
    }
  }
  return genreRows([...byGenre.keys()])
    .map(({ id, name }) => {
      const having = byGenre.get(id) ?? [];
      return { id, name, count: having.length, average: averageRating(having) };
    })
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export interface MonthFigure {
  /** "2026-03" */
  month: string;
  /** Titles finished in the month, again or for the first time. */
  finished: number;
  /** Titles in the catalog by the month's end, and how many of them were done by then. */
  added: number;
  done: number;
}

/** The last `count` months up to the one `today` is in, oldest first. */
export function monthFigures(
  entries: readonly (Finished & { createdAt: Date | string })[],
  today: string,
  count = 24,
): MonthFigure[] {
  const titles = entries.map((entry) => {
    const finished = finishDays(entry).sort();
    // A title logged after it was watched belongs to the catalog from the day it was watched.
    const began = entry.times.flatMap((time) => time.startedOn ?? []);
    return { finished, added: [isoDay(entry.createdAt), ...finished, ...began].sort()[0] };
  });
  const [year, month] = today.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const key = new Date(Date.UTC(year, month - count + i, 1)).toISOString().slice(0, 7);
    // Every day of a month sorts under its key with a "~" after it.
    const end = `${key}~`;
    return {
      month: key,
      finished: titles.reduce(
        (sum, title) => sum + title.finished.filter((day) => day.startsWith(key)).length,
        0,
      ),
      added: titles.filter((title) => title.added < end).length,
      done: titles.filter((title) => title.finished.length > 0 && title.finished[0] < end).length,
    };
  });
}

/**
 * How many days a title of each kind takes, from its first day to its last, both counted. Only
 * times through with both days known; the kind with the most of them comes first.
 */
export function daysToFinish(
  entries: readonly (Finished & Kinded)[],
): { type: string; average: number; count: number }[] {
  const byType = new Map<string, number[]>();
  for (const { times, mediaType, animationOrigin } of entries) {
    if (!mediaType) continue;
    const type = displayMediaType(mediaType, animationOrigin);
    for (const { done, startedOn, finishedOn } of times) {
      if (!done || !startedOn || !finishedOn || finishedOn < startedOn) continue;
      const days = (Date.parse(finishedOn) - Date.parse(startedOn)) / 86_400_000 + 1;
      byType.set(type, [...(byType.get(type) ?? []), days]);
    }
  }
  return [...byType]
    .map(([type, days]) => ({
      type,
      average: Math.round(days.reduce((a, b) => a + b, 0) / days.length),
      count: days.length,
    }))
    .sort((a, b) => b.count - a.count);
}

/** How many episodes were watched in a year. */
export function episodesIn(entries: readonly { times: readonly Time[] }[], year: number): number {
  return entries
    .flatMap((entry) => entry.times)
    .flatMap((time) => Object.values(time.episodes ?? {}))
    .flatMap((season) => Object.values(season))
    .filter((day) => day.startsWith(`${year}-`)).length;
}

/** The years something was finished in, newest first. */
export function yearsDone(entries: readonly Finished[]): number[] {
  const years = new Set(entries.flatMap(finishDays).map((day) => Number(day.slice(0, 4))));
  return [...years].sort((a, b) => b - a);
}
