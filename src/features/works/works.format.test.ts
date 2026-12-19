import { describe, expect, it } from "vitest";
import { around, mediaTypeLabel } from "./works.format";

describe("around", () => {
  const ten = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

  it("returns a short list whole", () => {
    expect(around([1, 2, 3], 2, 5)).toEqual([1, 2, 3]);
  });

  it("keeps the item in the middle of what is shown", () => {
    expect(around(ten, 6, 5)).toEqual([4, 5, 6, 7, 8]);
  });

  it("stops at either end of the list", () => {
    expect(around(ten, 0, 5)).toEqual([0, 1, 2, 3, 4]);
    expect(around(ten, 9, 5)).toEqual([5, 6, 7, 8, 9]);
  });

  it("starts from the top when the item is not in the list", () => {
    expect(around(ten, -1, 5)).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("mediaTypeLabel", () => {
  it("names a kind as the app says it", () => {
    expect(mediaTypeLabel("movie")).toBe("Movie");
    expect(mediaTypeLabel("tv_series")).toBe("TV");
    // The kind is Music; an album is one of its titles.
    expect(mediaTypeLabel("album")).toBe("Music");
  });
});
