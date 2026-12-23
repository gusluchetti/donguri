import { expect, it } from "vitest";
import { episodesFrom } from "./tvmaze";

it("keeps numbered episodes, and a name only where it says more than the number", () => {
  const listed = (number: number | null, name: string | null, season = 1) => ({
    season,
    number,
    name,
    airdate: "",
  });
  expect(
    episodesFrom([
      listed(1, "Pilot"),
      listed(null, "Behind the scenes"),
      listed(2, "Episode 2"),
      listed(3, "TBA"),
      listed(1, "Pilot, again"),
      { ...listed(1, "New start", 2), airdate: "2024-01-05" },
    ]),
  ).toEqual([
    { season: 1, number: 1, title: "Pilot", airDate: null },
    { season: 1, number: 2, title: null, airDate: null },
    { season: 1, number: 3, title: null, airDate: null },
    { season: 2, number: 1, title: "New start", airDate: "2024-01-05" },
  ]);
});
