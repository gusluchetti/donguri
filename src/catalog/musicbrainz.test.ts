import { expect, it } from "vitest";
import { earliest, tracksFrom } from "./musicbrainz";

it("takes the earliest release that lists tracks, a full date before its bare year", () => {
  const media = [{ "track-count": 13 }];
  const releases = [
    { id: "later", date: "1987-06-01", media },
    { id: "year", date: "1967", media },
    { id: "day", date: "1967-05-26", media },
    { id: "empty", date: "1960", media: [{ "track-count": 0 }] },
    { id: "undated", media },
  ];
  expect(earliest(releases)?.id).toBe("day");
  expect(earliest([])).toBeUndefined();
});

it("reads the tracks of every disc in order", () => {
  expect(
    tracksFrom({
      media: [
        { position: 1, tracks: [{ title: "One", length: 61_400 }] },
        { position: 2, tracks: [{ title: "Two", length: null }] },
        {},
      ],
    }),
  ).toEqual([
    { disc: 1, title: "One", seconds: 61 },
    { disc: 2, title: "Two", seconds: null },
  ]);
});
