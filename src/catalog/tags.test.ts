import { describe, expect, it } from "vitest";
import { genreSlugs } from "./genres";
import { tagRows, tagSlugs } from "./tags";

describe("tags", () => {
  it("reads themes, formats and audiences out of Wikidata's genre items", () => {
    // Christmas film, silent film, teen film
    expect(tagSlugs(["Q28026639", "Q226730", "Q1146335"])).toEqual(["christmas", "silent", "teen"]);
  });

  it("lets one item give both a genre and a tag", () => {
    // post-apocalyptic film
    expect(genreSlugs(["Q1341051"])).toEqual(["sci-fi"]);
    expect(tagSlugs(["Q1341051"])).toEqual(["post-apocalyptic"]);
  });

  it("reads game modes and color", () => {
    // single-player video game, co-op mode, black-and-white
    expect(tagSlugs(["Q208850", "Q1758804", "Q838368"])).toEqual([
      "single-player",
      "multiplayer",
      "co-op",
      "black-and-white",
    ]);
  });

  it("names stored slugs with their kind and drops ones that no longer exist", () => {
    expect(tagRows(["kids", "retired"])).toEqual([{ id: "kids", name: "Kids", kind: "audience" }]);
  });
});
