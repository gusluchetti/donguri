import { describe, expect, it } from "vitest";
import { genreRows } from "~/features/works/genre-words";
import { genreSlugs } from "./genres";

describe("genres", () => {
  it("folds Wikidata's per-medium genre items into one genre", () => {
    // drama film, drama television series
    expect(genreSlugs(["Q130232", "Q1366112"])).toEqual(["drama"]);
  });

  it("gives both genres for a combined item, and keeps Wikidata's order", () => {
    // science fiction film, comedy drama, action role-playing game
    expect(genreSlugs(["Q471839", "Q859369", "Q1422746"])).toEqual([
      "sci-fi",
      "drama",
      "comedy",
      "action",
      "rpg",
    ]);
  });

  it("leaves out themes and anything unknown", () => {
    // LGBTQ-related film, Christmas film, not a genre at all
    expect(genreSlugs(["Q20442589", "Q28026639", "Q1"])).toEqual([]);
  });

  it("names stored slugs for display and drops ones that no longer exist", () => {
    expect(genreRows(["sci-fi", "retired"])).toEqual([{ id: "sci-fi", name: "Sci-fi" }]);
  });

  it("gives books and comics the story genres films have", () => {
    // science fiction (Dune), spy fiction, superhero comics, gag manga
    expect(genreSlugs(["Q24925", "Q20664331", "Q7643429", "Q11298158"])).toEqual([
      "sci-fi",
      "thriller",
      "superhero",
      "comedy",
    ]);
  });

  it("folds music's subgenres into a few, a crossover into both", () => {
    // alternative rock, folk rock, death metal, trip hop
    expect(genreSlugs(["Q11366", "Q186472", "Q483251", "Q205560"])).toEqual([
      "rock",
      "folk",
      "metal",
      "hip-hop",
      "electronic",
    ]);
  });

  it("reads a podcast's subject as its genre", () => {
    // comedy podcast, true crime podcast, technology podcast
    expect(genreSlugs(["Q105011645", "Q105012024", "Q105012442"])).toEqual([
      "comedy",
      "crime",
      "technology",
    ]);
  });
});
