import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { SHARE_PICTURE_PATH, type SharedCard, shareNameFrom, sharePicturePath } from "./share";
import { sharePicture } from "./share.picture";

describe("shareNameFrom", () => {
  it("makes an address name of a handle", () => {
    expect(shareNameFrom("Ann.bsky.social")).toBe("ann");
    expect(shareNameFrom("ann.example.com")).toBe("ann-example-com");
    expect(shareNameFrom("ann_lee.99")).toBe("ann-lee-99");
    expect(shareNameFrom("José")).toBe("jose");
  });

  it("has a name for a handle with nothing an address can carry", () => {
    expect(shareNameFrom("どんぐり")).toBe("someone");
  });

  it("gives every name a picture address the server knows as one", () => {
    for (const handle of ["ann.bsky.social", "a_b.c", "どんぐり", "x".repeat(90)]) {
      expect(sharePicturePath(shareNameFrom(handle))).toMatch(SHARE_PICTURE_PATH);
    }
  });
});

describe("sharePicture", () => {
  const card: SharedCard = {
    name: "ann",
    handle: "ann.bsky.social",
    since: 2025,
    topGenre: "Science fiction",
    latest: "The Matrix",
    thisYear: 12,
    year: 2026,
    kinds: { movie: 3 },
    ratings: [],
  };
  /** The rows of a PNG made here: one filter byte, then red, green, blue for 1200 pixels. */
  const rows = (png: Uint8Array) => {
    const length = new DataView(png.buffer).getUint32(33);
    return inflateSync(png.subarray(41, 41 + length));
  };

  it("is a 1200 by 630 PNG", () => {
    const png = sharePicture(card);
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const view = new DataView(png.buffer);
    expect([view.getUint32(16), view.getUint32(20)]).toEqual([1200, 630]);
    expect(rows(png).length).toBe(630 * (1200 * 3 + 1));
  });

  it("draws each line: another value is another picture", () => {
    expect(sharePicture(card)).toEqual(sharePicture(card));
    for (const other of [
      { thisYear: 13 },
      { latest: "Alien" },
      { topGenre: "Drama" },
      { handle: null },
    ]) {
      expect(sharePicture({ ...card, ...other })).not.toEqual(sharePicture(card));
    }
  });

  it("is all lower case", () => {
    expect(sharePicture({ ...card, latest: "THE MATRIX" })).toEqual(sharePicture(card));
  });

  it("has ink on the ground", () => {
    const data = rows(sharePicture(card));
    const colors = new Set<number>();
    for (let i = 1; i < 1200 * 3; i += 3) colors.add(data[250 * 3601 + i]);
    expect(colors.size).toBeGreaterThan(2);
  });

  it("draws a card with nothing on it, letters the face lacks and a very long title", () => {
    const odd = { ...card, handle: null, topGenre: null, latest: "東京物語" };
    expect(sharePicture(odd).length).toBeGreaterThan(1000);
    expect(sharePicture({ ...card, latest: "Pokémon: ".repeat(40) }).length).toBeGreaterThan(1000);
    // A title the face cannot write is a dash, as a missing one is.
    expect(sharePicture(odd)).toEqual(sharePicture({ ...odd, latest: null }));
  });
});
