import { expect, it } from "vitest";
import type { CatalogEntry } from "~/features/entries/entries.functions";
import { statsOf, yearsOf } from "./stats";

const entry = (over: Partial<CatalogEntry>) =>
  ({
    mediaType: "movie",
    animationOrigin: null,
    rating: null,
    genreIds: [],
    times: [],
    completedAt: null,
    createdAt: new Date("2024-01-05"),
    ...over,
  }) as CatalogEntry;

const film = entry({
  rating: 90,
  times: [{ done: true, startedOn: "2025-03-01", finishedOn: "2025-03-02" }] as never,
});
const series = entry({
  mediaType: "tv_series",
  times: [{ done: false, episodes: { 1: { 1: "2026-02-01", 2: "2026-02-02" } } }] as never,
});

it("counts all of a catalog, and each type by itself", () => {
  const stats = statsOf([film, series], [["2026-02-02", 3]], "2026-02-03");
  expect(stats.all).toMatchObject({ titles: 2, average: 90 });
  expect(stats.byType.movie?.titles).toBe(1);
  expect(stats.byType.game).toBeUndefined();
  expect(stats.streak.now).toBe(1);
});

it("reviews every year with something in it, finished or only watched", () => {
  const { finished, reviews } = yearsOf([film, series], [["2026-02-02", 3]], "2026-02-03");
  expect(finished).toEqual([2025]);
  expect(reviews[2025]).toMatchObject({ done: 1, average: 90, best: [film] });
  expect(reviews[2025]?.months).toHaveLength(12);
  expect(reviews[2026]).toMatchObject({ done: 0, episodes: 2, streak: 1 });
  expect(reviews[2026]?.months).toHaveLength(2);
  expect(reviews[2024]).toBeUndefined();
});
