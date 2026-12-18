import { describe, expect, it } from "vitest";
import { siteLinks } from "./works.links";

describe("siteLinks", () => {
  it("links a manga to the manga page of each site, in the list's order", () => {
    expect(
      siteLinks([
        { source: "anilist_manga", value: "31142" },
        { source: "mal_manga", value: "11652" },
        { source: "imdb", value: "tt0000001" },
      ]),
    ).toEqual([
      { label: "MyAnimeList", url: "https://myanimelist.net/manga/11652" },
      { label: "AniList", url: "https://anilist.co/manga/31142" },
    ]);
  });

  it("gives a podcast's feed as it is, and drops a feed that is not a web address", () => {
    expect(siteLinks([{ source: "feed", value: "https://feeds.megaphone.fm/theyard" }])).toEqual([
      { label: "Feed", url: "https://feeds.megaphone.fm/theyard" },
    ]);
    expect(siteLinks([{ source: "feed", value: "javascript:alert(1)" }])).toEqual([]);
  });
});
