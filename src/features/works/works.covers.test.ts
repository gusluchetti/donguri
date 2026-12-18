import { describe, expect, it } from "vitest";
import { albumCoverUrl } from "./works.covers";
import { resolvePoster } from "./works.functions";

describe("album covers", () => {
  it("addresses a cover by the album's release group", () => {
    expect(albumCoverUrl("9162580E-5DF4-32DE-80CC-F45A8D8A9B1D")).toBe(
      "https://coverartarchive.org/release-group/9162580e-5df4-32de-80cc-f45a8d8a9b1d/front-250",
    );
  });

  it("gives none for an id that is not a release group", () => {
    expect(albumCoverUrl(null)).toBeNull();
    expect(albumCoverUrl("../release/1?x=")).toBeNull();
  });

  it("asks for the larger cover on a title's own page", () => {
    const posterUrl = albumCoverUrl("9162580e-5df4-32de-80cc-f45a8d8a9b1d");
    expect(resolvePoster({ posterUrl }, "detail").posterUrl).toMatch(/front-500$/);
    expect(resolvePoster({ posterUrl }, "small").posterUrl).toBe(posterUrl);
  });
});
