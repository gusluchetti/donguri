import { deflateRawSync, gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { readFile, UnknownFile } from "./import.files";
import { readCsv } from "./import.formats";
import { feedAddresses } from "./import.readers";

const anime = (over: Record<string, string>) => {
  const fields = {
    series_animedb_id: "1",
    series_title: "<![CDATA[Show]]>",
    series_type: "TV",
    series_episodes: "12",
    my_watched_episodes: "12",
    my_start_date: "2020-01-05",
    my_finish_date: "2020-02-06",
    my_score: "8",
    my_status: "Completed",
    my_comments: "<![CDATA[]]>",
    my_times_watched: "0",
    ...over,
  };
  const body = Object.entries(fields).map(([name, value]) => `<${name}>${value}</${name}>`);
  return `<anime>${body.join("\n")}</anime>`;
};
const mal = (...items: string[]) =>
  `<?xml version="1.0"?><myanimelist><myinfo><user_id>5</user_id></myinfo>${items.join("")}</myanimelist>`;
const read = (content: string | Uint8Array<ArrayBuffer>, name = "file") =>
  readFile(new File([content], name));

/** A zip as the format writes it, each file packed. */
function zip(files: Record<string, string>): Uint8Array<ArrayBuffer> {
  const parts: Buffer[] = [];
  const list: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const packed = deflateRawSync(text);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04_03_4b_50, 0);
    head.writeUInt16LE(8, 8);
    head.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02_01_4b_50, 0);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(packed.length, 20);
    entry.writeUInt32LE(text.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(at, 42);
    list.push(entry, Buffer.from(name));
    parts.push(head, Buffer.from(name), packed);
    at += 30 + name.length + packed.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06_05_4b_50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...parts, ...list, end]));
}

describe("a MyAnimeList file", () => {
  it("reads a finished show, packed as it is downloaded", async () => {
    const xml = mal(anime({ my_comments: "<![CDATA[Good & short]]>", my_times_watched: "1" }));
    const { source, rows } = await read(new Uint8Array(gzipSync(xml)));
    expect(source).toBe("myanimelist");
    expect(rows).toEqual([
      {
        title: "Show",
        year: null,
        kinds: ["tv", "movie"],
        ids: [{ source: "mal", value: "1" }],
        status: "complete",
        rating: 80,
        times: [
          { done: true },
          { done: true, startedOn: "2020-01-05", finishedOn: "2020-02-06", rating: 80 },
        ],
        watched: 12,
        length: 12,
        note: "Good & short",
      },
    ]);
  });

  it("puts on hold with what is started, dropped in the archive, and makes up no day or rating", async () => {
    const blank = { my_start_date: "0000-00-00", my_finish_date: "0000-00-00", my_score: "0" };
    const { rows } = await read(
      mal(
        anime({ ...blank, my_status: "On-Hold", my_watched_episodes: "3" }),
        anime({ ...blank, my_status: "Dropped" }),
        anime({ ...blank, my_status: "Plan to Watch", my_watched_episodes: "0" }),
      ),
    );
    expect(rows.map((row) => row.status)).toEqual(["current", "archive", "next"]);
    expect(rows.map((row) => row.rating)).toEqual([null, null, null]);
    expect(rows[0].times).toEqual([{ done: false }]);
    expect(rows[2].times).toEqual([]);
  });

  it("reads manga by its own ids and volumes", async () => {
    const { rows } = await read(
      mal(
        `<manga><manga_mangadb_id>25</manga_mangadb_id><manga_title>Book</manga_title>
         <manga_volumes>27</manga_volumes><my_read_volumes>4</my_read_volumes>
         <my_status>Reading</my_status><my_score>0</my_score></manga>`,
      ),
    );
    expect(rows[0]).toMatchObject({
      ids: [{ source: "mal_manga", value: "25" }],
      kinds: ["manga", "book"],
      status: "current",
      watched: 4,
      length: 27,
    });
  });
});

describe("an IMDb file", () => {
  const heading = "Const,Your Rating,Date Rated,Title,Title Type,Year";
  it("takes what is rated as seen, the rest as wanted, and leaves single episodes out", async () => {
    const { source, rows } = await read(
      [
        `\uFEFF${heading}`,
        'tt1,9,2024-01-01,"Crouching, ""Tiger""",Movie,2000',
        "tt2,,,Wanted,TV Series,2011",
        "tt3,7,2024-01-01,One Part,TV Episode,2012",
      ].join("\r\n"),
    );
    expect(source).toBe("imdb");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      title: 'Crouching, "Tiger"',
      year: 2000,
      kinds: ["movie"],
      status: "complete",
      rating: 90,
      times: [{ done: true, rating: 90 }],
    });
    expect(rows[1]).toMatchObject({ kinds: ["tv"], status: "next", rating: null, times: [] });
  });

  it("reads empty cells and lines within quotes", () => {
    expect(readCsv('a,b,c\n1,,"x\ny"\n,2,\n')).toEqual([
      { a: "1", b: "", c: "x\ny" },
      { a: "", b: "2", c: "" },
    ]);
  });
});

describe("a Trakt file", () => {
  const movie = {
    title: "Film",
    year: 1999,
    ids: { trakt: 1, slug: "film-1999", imdb: "tt9", tmdb: 5 },
  };
  const show = { title: "Show", year: 2008, ids: { trakt: 2, imdb: "tt8", tvdb: 7 } };
  it("puts a title's plays, rating and lists together", async () => {
    const { source, rows } = await read(
      zip({
        "watched/history-1.json": JSON.stringify([
          { watched_at: "2024-05-02T20:00:00.000Z", type: "movie", movie },
          { watched_at: "2020-01-01T20:00:00.000Z", type: "movie", movie },
          {
            watched_at: "2024-01-02T10:00:00.000Z",
            type: "episode",
            episode: { season: 1, number: 1 },
            show,
          },
          {
            watched_at: "2023-01-02T10:00:00.000Z",
            type: "episode",
            episode: { season: 1, number: 1 },
            show,
          },
        ]),
        "watched/history-2.json": JSON.stringify([
          {
            watched_at: "2024-01-02T10:00:00.000Z",
            type: "episode",
            episode: { season: 2024, number: 1 },
            show,
          },
        ]),
        "watched/watched-movies.json": JSON.stringify([
          { plays: 2, last_watched_at: "2024-05-02T20:00:00.000Z", movie },
        ]),
        "ratings/ratings-movies.json": JSON.stringify([{ rating: 8, type: "movie", movie }]),
        "ratings/ratings-episodes.json": JSON.stringify([
          { rating: 2, type: "episode", episode: { season: 1, number: 1 }, show },
        ]),
        "lists/watchlist.json": JSON.stringify([
          { listed_at: "2024-01-01T00:00:00.000Z", movie: { title: "Later", ids: { trakt: 3 } } },
        ]),
        "user/profile.json": JSON.stringify({ username: "x" }),
      }),
    );
    expect(source).toBe("trakt");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      ids: [
        { source: "imdb", value: "tt9" },
        { source: "tmdb_movie", value: "5" },
        { source: "trakt", value: "movies/film-1999" },
      ],
      status: "complete",
      rating: 80,
      times: [
        { done: true, finishedOn: "2020-01-01" },
        { done: true, finishedOn: "2024-05-02" },
      ],
    });
    // The season numbered by its year is not there.
    expect(rows[1].rating).toBeNull();
    expect(rows[1].episodes).toEqual({ 1: { 1: "2023-01-02" } });
    expect(rows[2]).toMatchObject({ title: "Later", status: "next" });
  });
});

describe("a podcast app's file", () => {
  it("reads the shows, however their address is written", async () => {
    const { source, rows } = await read(
      `<opml version="1.0"><body><outline text="All">
        <outline type="rss" text="Tom &amp; Co" xmlUrl="http://Feeds.example.com/Show/"/>
      </outline></body></opml>`,
    );
    expect(source).toBe("podcasts");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ title: "Tom & Co", kinds: ["podcast"], status: "current" });
    expect(rows[0].ids.map((id) => id.value)).toContain("https://feeds.example.com/Show");
  });

  it("tries both schemes, with and without the last slash", () => {
    expect(feedAddresses("https://a.b/c")).toEqual([
      "https://a.b/c",
      "https://a.b/c/",
      "http://a.b/c",
      "http://a.b/c/",
    ]);
  });
});

it("says so when it does not know a file", async () => {
  await expect(read("hello")).rejects.toThrow(UnknownFile);
  await expect(read(zip({ "a.json": "{}", "b.json": "[]" }))).rejects.toThrow(UnknownFile);
});

describe("a Letterboxd file", () => {
  const head = "Date,Name,Year,Letterboxd URI";
  it("puts a film's viewings, rating, like and review together", async () => {
    const files = {
      "watched.csv": `${head}\n2024-01-01,"One, Two",1999,https://boxd.it/a\n2024-01-01,Plain,2001,https://boxd.it/b`,
      "diary.csv": `${head},Rating,Rewatch,Tags,Watched Date
2024-05-02,"One, Two",1999,https://boxd.it/x,4.5,Yes,,2024-05-01
2020-05-02,"One, Two",1999,https://boxd.it/y,3,,,2020-05-01`,
      "ratings.csv": `${head},Rating\n2024-05-02,"One, Two",1999,https://boxd.it/a,4`,
      "reviews.csv": `${head},Rating,Rewatch,Review,Tags,Watched Date\n2024-05-02,"One, Two",1999,https://boxd.it/x,4.5,Yes,Good,,2024-05-01`,
      "likes/films.csv": `${head}\n2024-01-01,"One, Two",1999,https://boxd.it/a`,
      "watchlist.csv": `${head}\n2024-01-01,Later,2020,https://boxd.it/c`,
      "deleted/diary.csv": `${head},Rating,Rewatch,Tags,Watched Date\n2024-05-02,Gone,1999,https://boxd.it/z,1,,,2024-05-01`,
    };
    const { source, rows } = await read(zip(files));
    expect(source).toBe("letterboxd");
    expect(new Map(rows.map((row) => [row.title, row.status]))).toEqual(
      new Map([
        ["Later", "next"],
        ["One, Two", "complete"],
        ["Plain", "complete"],
      ]),
    );
    expect(rows.find((row) => row.year === 1999)).toMatchObject({
      rating: 80,
      isFavorite: true,
      note: "Good",
      times: [
        { done: true, finishedOn: "2020-05-01", rating: 60 },
        { done: true, finishedOn: "2024-05-01", rating: 80 },
      ],
    });
  });

  it("reads one list by itself, by its name", async () => {
    const { rows } = await read(
      `${head}\n2024-01-01,Later,2020,https://boxd.it/c`,
      "watchlist.csv",
    );
    expect(rows).toMatchObject([{ title: "Later", status: "next" }]);
    const reviews = `${head},Review\n2024-01-01,Seen,2020,https://boxd.it/c,Good`;
    expect((await read(reviews, "reviews.csv")).rows).toMatchObject([
      { status: "complete", note: "Good" },
    ]);
  });
});

describe("a Goodreads file", () => {
  const head =
    "Book Id,Title,Author,ISBN,ISBN13,My Rating,Original Publication Year,Date Read,Exclusive Shelf,My Review,Private Notes,Read Count";
  it("reads books by ISBN, never by its own edition ids", async () => {
    const { source, rows } = await read(
      [
        head,
        '42,"Gideon (Tomb #1)",Tam Muir,"=""1250313198""","=""9781250313195""",3,2019,2020/10/25,read,"a<br/>b &amp; c",,2',
        '43,Later,X,"=""""","=""""",0,,,to-read,,,0',
        '44,Left,X,"=""""","=""""",0,,,did-not-finish,,,0',
      ].join("\n"),
    );
    expect(source).toBe("goodreads");
    expect(rows[0]).toMatchObject({
      title: "Gideon",
      by: "Tam Muir",
      year: 2019,
      ids: [
        { source: "isbn", value: "9781250313195" },
        { source: "isbn", value: "1250313198" },
      ],
      rating: 60,
      times: [{ done: true }, { done: true, finishedOn: "2020-10-25", rating: 60 }],
      note: "a\nb & c",
    });
    expect(rows.map((row) => row.status)).toEqual(["complete", "next", "archive"]);
    expect(rows[1].ids).toEqual([]);
  });
});

describe("a StoryGraph file", () => {
  it("reads quarter stars and each reading's days", async () => {
    const { source, rows } = await read(
      [
        "Title,Authors,ISBN/UID,Read Status,Last Date Read,Dates Read,Read Count,Star Rating,Review",
        'Home,"U. Guin, T. Barton",9780520227354,read,2022/05/10,"2021/01/01, 2022/05/01-2022/05/10",3,4.25,',
        "Now,A,,currently-reading,,2022/06/01-,1,,",
      ].join("\n"),
    );
    expect(source).toBe("storygraph");
    expect(rows[0]).toMatchObject({
      by: "U. Guin",
      rating: 85,
      times: [
        { done: true },
        { done: true, finishedOn: "2021-01-01" },
        { done: true, startedOn: "2022-05-01", finishedOn: "2022-05-10", rating: 85 },
      ],
    });
    expect(rows[1].times).toEqual([{ done: false, startedOn: "2022-06-01" }]);
  });
});

describe("a Spotify file", () => {
  it("reads saved albums and shows, and no single tracks", async () => {
    const library = {
      tracks: [{ artist: "A", album: "B", track: "C", uri: "spotify:track:1" }],
      albums: [{ artist: "Miles", album: "Blue", uri: "spotify:album:abc" }],
      shows: [{ name: "Talk", publisher: "P", uri: "spotify:show:def" }],
    };
    const { source, rows } = await read(
      zip({
        "Spotify Account Data/YourLibrary.json": JSON.stringify(library),
        "Spotify Account Data/StreamingHistory_music_0.json": "[]",
      }),
    );
    expect(source).toBe("spotify");
    expect(rows).toMatchObject([
      { title: "Blue", by: "Miles", ids: [{ source: "spotify_album", value: "abc" }] },
      { title: "Talk", ids: [{ source: "spotify_show", value: "def" }], status: "current" },
    ]);
  });
});
