/** The figures of the stats page and of a year in review, made on the server. */
import { type ActiveDay, streakOf } from "~/features/activity/activity";
import type { CatalogEntry } from "~/features/entries/entries.functions";
import {
  averageRating,
  daysToFinish,
  doneIn,
  episodesIn,
  genreFigures,
  kindCounts,
  monthFigures,
  ratingCounts,
  yearsDone,
} from "~/features/entries/entries.stats";
import { displayMediaType } from "~/features/works/works.format";

const figuresOf = (entries: readonly CatalogEntry[], today: string) => ({
  titles: entries.length,
  months: monthFigures(entries, today),
  ratings: ratingCounts(entries),
  average: averageRating(entries),
  genres: genreFigures(entries),
  lengths: daysToFinish(entries),
});

/** A catalog in figures: all of it, and each type by itself, so a tab opens at once. */
export function statsOf(
  entries: readonly CatalogEntry[],
  days: readonly ActiveDay[],
  today: string,
) {
  const types = Map.groupBy(entries, (entry) =>
    displayMediaType(entry.mediaType ?? "", entry.animationOrigin),
  );
  return {
    today,
    days,
    streak: streakOf(
      days.map(([day]) => day),
      today,
    ),
    years: yearsDone(entries),
    all: figuresOf(entries, today),
    byType: Object.fromEntries(
      [...types].map(([type, some]) => [type, figuresOf(some, today)]),
    ) as Partial<Record<string, ReturnType<typeof figuresOf>>>,
  };
}

/** How many of the year's best rated the page shows. */
const BEST_SHOWN = 24;

/** Every year with something in it, so going from one to another asks for nothing. */
export function yearsOf(
  entries: readonly CatalogEntry[],
  days: readonly ActiveDay[],
  today: string,
) {
  const watched = entries
    .flatMap(({ times }) => times.flatMap((time) => Object.values(time.episodes ?? {})))
    .flatMap((season) => Object.values(season));
  const finished = yearsDone(entries);
  const all = new Set([
    ...finished,
    ...[...watched, ...days.map(([day]) => day)].map((day) => Number(day.slice(0, 4))),
  ]);
  return {
    finished,
    reviews: Object.fromEntries(
      [...all].map((year) => [year, reviewOf(entries, days, today, year)]),
    ) as Partial<Record<number, ReturnType<typeof reviewOf>>>,
  };
}

function reviewOf(
  entries: readonly CatalogEntry[],
  days: readonly ActiveDay[],
  today: string,
  year: number,
) {
  const done = doneIn(entries, year);
  const active = days.map(([day]) => day).filter((day) => day.startsWith(`${year}-`));
  return {
    done: done.length,
    // The months still to come are not months with nothing in them.
    months: monthFigures(entries, `${year}-12-31`, 12).filter(
      ({ month }) => month <= today.slice(0, 7),
    ),
    episodes: episodesIn(entries, year),
    average: averageRating(done),
    kinds: kindCounts(done),
    genres: genreFigures(done),
    streak: streakOf(active, today).longest,
    best: done
      .filter((entry) => entry.rating != null)
      .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))
      .slice(0, BEST_SHOWN),
  };
}
