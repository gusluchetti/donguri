import { describe, expect, it } from "vitest";
import * as z from "zod/mini";
import {
  filterSearch,
  filtersFrom,
  parseSpan,
  passes,
  type Span,
  spanLabel,
  spanParam,
} from "./works.filters";

const read = (search: Record<string, unknown>) => filtersFrom(z.object(filterSearch).parse(search));

describe("filters in the address", () => {
  it("reads every filter", () => {
    expect(
      read({
        type: "anime",
        genre: "horror.sci-fi",
        year: "2020-2024",
        rating: "70-",
        status: "complete",
      }),
    ).toEqual({
      type: "anime",
      genres: ["horror", "sci-fi"],
      years: [2020, 2024],
      ratings: [70, null],
      status: "complete",
    });
  });

  it("takes what it cannot read as no filter", () => {
    expect(
      read({ type: "boat", genre: "Horror; drop", year: "soon", rating: [1], status: "dropped" }),
    ).toEqual({ genres: [], years: null, ratings: null });
  });

  it("writes a span so that the address gives it back", () => {
    for (const span of [
      [2020, 2024],
      [2020, null],
      [null, 1999],
      [2020, 2020],
      [0, 0],
      [null, 0],
      [0, 50],
    ] as Span[]) {
      const param = spanParam(span);
      // The router reads each value as JSON where it can.
      const read = typeof param === "number" ? JSON.parse(String(param)) : param;
      expect(parseSpan(read)).toEqual(span);
    }
    expect(spanParam([null, null])).toBeUndefined();
  });

  it("words a span", () => {
    expect(spanLabel([2020, 2024])).toBe("2020\u20132024");
    expect(spanLabel([70, null])).toBe("From 70");
    expect(spanLabel([null, 1999])).toBe("To 1999");
    expect(spanLabel([2020, 2020])).toBe("2020");
  });
});

describe("passes", () => {
  const alien = { type: "movie", genreIds: ["sci-fi", "horror"], startYear: 1979, rating: 90 };
  it("wants every filter met", () => {
    expect(passes(alien, read({}))).toBe(true);
    expect(passes(alien, read({ genre: "horror.sci-fi", year: "-1980", rating: "90-" }))).toBe(
      true,
    );
    expect(passes(alien, read({ genre: "horror.comedy" }))).toBe(false);
    expect(passes(alien, read({ type: "anime" }))).toBe(false);
    expect(passes(alien, read({ year: "1980-" }))).toBe(false);
  });
  it("leaves out a title with no year or rating once either is asked for", () => {
    const bare = { ...alien, startYear: null, rating: null };
    expect(passes(bare, read({ year: "1900-" }))).toBe(false);
    expect(passes(bare, read({ rating: "0-" }))).toBe(false);
  });
});
