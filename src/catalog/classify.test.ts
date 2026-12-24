import { describe, expect, it } from "vitest";
import {
  type ClassifiedCollection,
  type ClassifiedSeason,
  type ClassifiedWork,
  classify,
  isCollection,
  isSeason,
  isWork,
  type Refs,
} from "./classify";
import entitiesJson from "./fixtures/entities.json";
import refsJson from "./fixtures/refs.json";
import { type Claim, durationMinutes, earliestDate, P, type WikidataEntity } from "./wikidata";

// Real entities, trimmed to the properties the classifier reads (see fixtures/README.md).
const entities = entitiesJson as unknown as Record<string, WikidataEntity>;
const refs = refsJson as Refs;

function accepted(id: string, change?: (entity: WikidataEntity) => void): ClassifiedWork {
  const result = run(id, change);
  if (!result.ok) throw new Error(`${id} was rejected by ${result.rule}`);
  if (!isWork(result.item)) throw new Error(`${id} is not a work`);
  return result.item;
}

function season(id: string, change?: (entity: WikidataEntity) => void): ClassifiedSeason {
  const result = run(id, change);
  if (!result.ok) throw new Error(`${id} was rejected by ${result.rule}`);
  if (!isSeason(result.item)) throw new Error(`${id} is not a season`);
  return result.item;
}

function collection(id: string, change?: (entity: WikidataEntity) => void): ClassifiedCollection {
  const result = run(id, change);
  if (!result.ok) throw new Error(`${id} was rejected by ${result.rule}`);
  if (!isCollection(result.item)) throw new Error(`${id} is not a collection`);
  return result.item;
}

function rejectedBy(id: string, change?: (entity: WikidataEntity) => void): string {
  const result = run(id, change);
  if (result.ok) throw new Error(`${id} was accepted`);
  return result.rule;
}

function run(id: string, change?: (entity: WikidataEntity) => void) {
  const entity = structuredClone(entities[id]);
  change?.(entity);
  return classify(entity, refs);
}

const item = (id: string): Claim => ({
  rank: "normal",
  mainsnak: { snaktype: "value", datavalue: { type: "wikibase-entityid", value: { id } } },
});
const quantity = (amount: string, unit = "1", rank: Claim["rank"] = "normal"): Claim => ({
  rank,
  mainsnak: {
    snaktype: "value",
    datavalue: {
      type: "quantity",
      value: { amount, unit: `http://www.wikidata.org/entity/${unit}` },
    },
  },
});
const time = (value: string, precision: number, rank: Claim["rank"] = "normal"): Claim => ({
  rank,
  mainsnak: { snaktype: "value", datavalue: { type: "time", value: { time: value, precision } } },
});
const set = (entity: WikidataEntity, property: string, claims: Claim[]) => {
  entity.claims = { ...entity.claims, [property]: claims };
};

describe("movies: real entities", () => {
  it("accepts a feature film with its ids, countries, date and runtime", () => {
    const work = accepted("Q25188");
    expect(work).toMatchObject({
      kind: "movie",
      format: null,
      type: "movie",
      title: "Inception",
      originalLanguage: "en",
      releaseDate: "2010-07-08",
      releasePrecision: "day",
      runtimeMinutes: 148,
    });
    expect(work.countries.sort()).toEqual(["GB", "US"]);
    expect(work.externalIds).toContainEqual({ source: "imdb", value: "tt1375666" });
    expect(work.externalIds).toContainEqual({ source: "tmdb_movie", value: "27205" });
  });

  it("flags an anime film and keeps its original title", () => {
    expect(accepted("Q155653")).toMatchObject({
      kind: "movie",
      type: "anime",
      title: "Spirited Away",
      originalTitle: "千と千尋の神隠し",
      originalLanguage: "ja",
      countries: ["JP"],
    });
  });

  it("keeps short films, marked as a format", () => {
    expect(accepted("Q1070468")).toMatchObject({ format: "short", runtimeMinutes: 24 });
  });

  it("marks television films", () => {
    expect(accepted("Q106639064").format).toBe("tv_film");
  });

  it("keeps a film series as a collection, not a film", () => {
    expect(collection("Q216930")).toMatchObject({ kind: "collection", type: "series" });
  });

  it("stores each title once, labels before aliases", () => {
    const { titles } = accepted("Q155653");
    const lower = titles.map((t) => t.title.toLowerCase());
    expect(new Set(lower).size).toBe(lower.length);
    expect(titles[0]).toEqual({ language: "en", title: "Spirited Away", isAlias: false });
    expect(titles).toContainEqual({ language: "ja", title: "千と千尋の神隠し", isAlias: false });
    const firstAlias = titles.findIndex((t) => t.isAlias);
    expect(titles.slice(firstAlias).every((t) => t.isAlias)).toBe(true);
  });
});

describe("movies: traps", () => {
  it("typed as film and TV series: episodes decide", () => {
    const both = (e: WikidataEntity) => set(e, P.INSTANCE_OF, [item("Q11424"), item("Q5398426")]);
    expect(accepted("Q25188", both).kind).toBe("movie");
    expect(
      accepted("Q25188", (e) => {
        both(e);
        set(e, P.EPISODE_COUNT, [quantity("+12")]);
      }).kind,
    ).toBe("tv");
    expect(
      accepted("Q25188", (e) => {
        both(e);
        set(e, P.SEASON_COUNT, [quantity("+1")]);
      }).kind,
    ).toBe("tv");
  });

  it("generic 'anime' is a film only when nothing says it has episodes", () => {
    const generic = (e: WikidataEntity) => set(e, P.INSTANCE_OF, [item("Q1107")]);
    expect(accepted("Q155653", generic)).toMatchObject({ kind: "movie", type: "anime" });
    expect(
      accepted("Q155653", (e) => {
        generic(e);
        set(e, P.EPISODE_COUNT, [quantity("+26")]);
      }),
    ).toMatchObject({ kind: "tv", type: "anime", episodeCount: 26 });
  });

  it("an OVA is not a movie even without an episode count", () => {
    expect(
      accepted("Q155653", (e) => set(e, P.INSTANCE_OF, [item("Q1107"), item("Q220898")])),
    ).toMatchObject({ kind: "tv", format: "ova", type: "anime" });
  });

  it("a television special is a television film, unless it is an episode or runs for several", () => {
    expect(accepted("Q111426635")).toMatchObject({
      kind: "movie",
      format: "tv_film",
      title: "Werewolf by Night",
    });
    expect(rejectedBy("Q3239412")).toBe("not_alone"); // Treehouse of Horror, The Simpsons
    // The Office's "A Benihana Christmas": only typed as a special, but of a season.
    expect(rejectedBy("Q111426635", (e) => set(e, "P4908", [item("Q1")]))).toBe("not_alone");
    // The Grammys: a special and an award ceremony.
    expect(
      rejectedBy("Q111426635", (e) => set(e, P.INSTANCE_OF, [item("Q1261214"), item("Q4504495")])),
    ).toBe("not_alone");
    // The Macy's parade: a special in its 97th edition.
    expect(rejectedBy("Q111426635", (e) => set(e, P.EPISODE_COUNT, [quantity("+97")]))).toBe(
      "is_series",
    );
  });

  it("an anime special is a film, or a series when it has episodes", () => {
    const special = (e: WikidataEntity) => set(e, P.INSTANCE_OF, [item("Q104775758")]);
    expect(accepted("Q155653", special)).toMatchObject({
      kind: "movie",
      format: "tv_film",
      type: "anime",
    });
    expect(
      accepted("Q155653", (e) => {
        special(e);
        set(e, P.EPISODE_COUNT, [quantity("+4")]);
      }),
    ).toMatchObject({ kind: "tv", type: "anime" });
  });

  it("an anime id marks a plain 'film' as anime", () => {
    expect(accepted("Q155653", (e) => set(e, P.INSTANCE_OF, [item("Q11424")])).type).toBe("anime");
  });

  it("an Anime News Network id alone does not: that site lists live-action and western films too", () => {
    const film = accepted("Q155653", (e) => {
      set(e, P.INSTANCE_OF, [item("Q11424")]);
      for (const property of ["P4086", "P8729", "P5646"]) set(e, property, []);
    });
    expect(film.type).toBe("movie");
    expect(film.externalIds.map((id) => id.source)).toContain("ann");
  });

  it("with no English label, a work is titled in its own language, then in a kept one", () => {
    const label = (language: string, value: string) => ({ language, value });
    const russian = accepted("Q25188", (e) => {
      e.labels = { fr: label("fr", "Mazeppa"), ru: label("ru", "Мазепа") };
      set(e, P.TITLE, []);
      set(e, P.ORIGINAL_LANGUAGE, [item("Q7737")]);
    });
    expect(russian.title).toBe("Мазепа");
    expect(russian.originalTitle).toBeNull();

    // No language stated: the first kept language that has a label, Japanese before French.
    const kept = accepted("Q25188", (e) => {
      e.labels = { fr: label("fr", "Mazeppa"), ja: label("ja", "マゼッパ") };
      set(e, P.TITLE, []);
      set(e, P.ORIGINAL_LANGUAGE, []);
    });
    expect(kept.title).toBe("マゼッパ");

    // English still wins when it is there.
    expect(accepted("Q155653").title).toBe("Spirited Away");
  });

  it("rejects works with no title and works nothing else knows about", () => {
    expect(
      rejectedBy("Q25188", (e) => {
        e.labels = {};
        set(e, P.TITLE, []);
      }),
    ).toBe("no_title");
    expect(
      rejectedBy("Q25188", (e) => {
        e.sitelinks = {};
        set(e, "P345", []);
        set(e, "P4947", []);
      }),
    ).toBe("no_presence");
  });

  it("falls back to the language-neutral label, then the title claim", () => {
    expect(
      accepted("Q155653", (e) => {
        e.labels = { mul: { language: "mul", value: "Sen to Chihiro" } };
      }).title,
    ).toBe("Sen to Chihiro");
    expect(
      accepted("Q155653", (e) => {
        e.labels = {};
      }).title,
    ).toBe("千と千尋の神隠し");
  });

  it("reports countries it cannot map instead of dropping them silently", () => {
    const work = accepted("Q25188", (e) => set(e, P.COUNTRY_OF_ORIGIN, [item("Q30"), item("Q0")]));
    expect(work.countries).toEqual(["US"]);
    expect(work.unresolved).toEqual(["Q0"]);
  });
});

describe("series: real entities", () => {
  it("accepts a TV series with its run, counts and ids", () => {
    const work = accepted("Q1079");
    expect(work).toMatchObject({
      kind: "tv",
      format: null,
      type: "tv",
      title: "Breaking Bad",
      releaseDate: "2008-01-20",
      releasePrecision: "day",
      endDate: "2013-09-29",
      episodeCount: 62,
      seasonCount: 5,
      countries: ["US"],
    });
    expect(work.externalIds).toEqual(
      expect.arrayContaining([
        { source: "imdb", value: "tt0903747" },
        { source: "tmdb_tv", value: "1396" },
      ]),
    );
  });

  it("flags an anime series and marks a miniseries", () => {
    expect(accepted("Q101244908")).toMatchObject({ kind: "tv", type: "anime", episodeCount: 26 });
    expect(accepted("Q48741246")).toMatchObject({
      kind: "tv",
      format: "miniseries",
      episodeCount: 5,
    });
  });

  it("leaves films without series fields", () => {
    expect(accepted("Q25188")).toMatchObject({
      kind: "movie",
      endDate: null,
      episodeCount: null,
      seasonCount: null,
    });
  });
});

describe("series: traps", () => {
  it("a television program is kept, marked as one unless it is also a series", () => {
    const program = (e: WikidataEntity) => set(e, P.INSTANCE_OF, [item("Q15416")]);
    expect(accepted("Q1079", program)).toMatchObject({ kind: "tv", format: "program" });
    expect(
      accepted("Q1079", (e) => set(e, P.INSTANCE_OF, [item("Q15416"), item("Q5398426")])).format,
    ).toBeNull();
    expect(
      accepted("Q1079", (e) => set(e, P.INSTANCE_OF, [item("Q15416"), item("Q1259759")])).format,
    ).toBe("miniseries");
  });

  it("a web anime series is taken, with its MyAnimeList id", () => {
    const risingImpact = accepted("Q128795805");
    expect(risingImpact).toMatchObject({
      kind: "tv",
      format: "ona",
      type: "anime",
      title: "Rising Impact",
      releaseDate: "2024-06-22",
    });
    expect(risingImpact.externalIds).toContainEqual({ source: "mal", value: "57487" });
  });

  it("a single episode is not a series", () => {
    expect(
      rejectedBy("Q1079", (e) => set(e, P.INSTANCE_OF, [item("Q5398426"), item("Q21191270")])),
    ).toBe("tv_episode");
  });

  it("ignores counts that are not whole positive numbers", () => {
    const work = accepted("Q1079", (e) => {
      set(e, P.EPISODE_COUNT, [quantity("+0")]);
      set(e, P.SEASON_COUNT, [quantity("+2.5")]);
    });
    expect(work).toMatchObject({ episodeCount: null, seasonCount: null });
  });

  it("uses the publication date when a series has no start time", () => {
    const work = accepted("Q1079", (e) => {
      set(e, P.START_TIME, []);
      set(e, P.PUBLICATION_DATE, [time("+2008-00-00T00:00:00Z", 9)]);
    });
    expect(work).toMatchObject({ releaseDate: "2008-01-01", releasePrecision: "year" });
  });
});

describe("seasons", () => {
  it("reads a season's series, number, episodes and start", () => {
    expect(season("Q1582890")).toMatchObject({
      kind: "season",
      wikidataId: "Q1582890",
      seriesWikidataId: "Q1079",
      number: 1,
      title: "Breaking Bad, season 1",
      episodeCount: 7,
      startDate: "2008-01-20",
    });
  });

  it("finds the number on the item or in its English name when the link has none", () => {
    const bare = (e: WikidataEntity) => set(e, P.PART_OF_SERIES, [item("Q1079")]);
    expect(
      season("Q1582890", (e) => {
        bare(e);
        set(e, P.SERIES_ORDINAL, [
          {
            rank: "normal",
            mainsnak: { snaktype: "value", datavalue: { type: "string", value: "3" } },
          },
        ]);
      }).number,
    ).toBe(3);
    expect(season("Q1582890", bare).number).toBe(1);
  });

  it("rejects a season it cannot place", () => {
    // A real anime season item with no number and no English name.
    expect(rejectedBy("Q71711995")).toBe("season_without_number");
    expect(rejectedBy("Q1582890", (e) => set(e, P.PART_OF_SERIES, []))).toBe(
      "season_without_series",
    );
  });
});

describe("games", () => {
  it("accepts a game with its platforms, ids and release date", () => {
    // Overwatch has no English label on Wikidata, only the language-neutral one.
    expect(accepted("Q18515944")).toMatchObject({
      kind: "game",
      format: null,
      title: "Overwatch",
      releaseDate: "2016-05-24",
      platforms: ["windows", "ps4", "xbox-one", "switch"],
      episodeCount: null,
    });
    const cs = accepted("Q163628");
    expect(cs).toMatchObject({
      title: "Counter-Strike",
      platforms: ["windows", "macos", "linux", "xbox-original"],
    });
    expect(cs.externalIds).toEqual(
      expect.arrayContaining([
        { source: "igdb", value: "counter-strike" },
        { source: "steam", value: "10" },
      ]),
    );
  });

  it("keeps expansions and downloadable content, marked as such", () => {
    expect(accepted("Q24807230")).toMatchObject({ kind: "game", format: "expansion" });
    expect(accepted("Q1593353", (e) => set(e, P.INSTANCE_OF, [item("Q1066707")]))).toMatchObject({
      kind: "game",
      format: "dlc",
      platforms: ["xbox-360", "ps3", "windows"],
    });
  });

  it("accepts two games sold as a pair as one game", () => {
    // Pokémon Brilliant Diamond and Shining Pearl is typed only as a paired remake.
    for (const type of ["Q116774927", "Q116774997"]) {
      expect(accepted("Q18515944", (e) => set(e, P.INSTANCE_OF, [item(type)]))).toMatchObject({
        kind: "game",
        format: null,
      });
    }
  });

  it("rejects a canceled game and a mod; a game series is a collection", () => {
    const typed =
      (...types: string[]) =>
      (e: WikidataEntity) =>
        set(e, P.INSTANCE_OF, types.map(item));
    expect(collection("Q18515944", typed("Q7889", "Q7058673")).type).toBe("series");
    expect(rejectedBy("Q18515944", typed("Q7889", "Q61475894"))).toBe("cancelled_game");
    expect(rejectedBy("Q18515944", typed("Q865493"))).toBe("no_accepted_type");
  });

  it("reports a platform it has no name for, and lists each platform once", () => {
    const work = accepted("Q18515944", (e) =>
      set(e, P.PLATFORM, [item("Q1406"), item("Q23882"), item("Q14116"), item("Q43627")]),
    );
    expect(work.platforms).toEqual(["windows", "macos"]);
    expect(work.unresolved).toContain("Q23882");
  });

  it("films and series have no platforms", () => {
    expect(accepted("Q25188").platforms).toEqual([]);
    expect(accepted("Q1079", (e) => set(e, P.PLATFORM, [item("Q1406")])).platforms).toEqual([]);
  });
});

describe("dates and durations", () => {
  const blank: WikidataEntity = { id: "Q1", type: "item" };
  const withClaims = (property: string, claims: Claim[]): WikidataEntity => ({
    ...blank,
    claims: { [property]: claims },
  });

  it("takes the earliest release date and records its precision", () => {
    const entity = withClaims(P.PUBLICATION_DATE, [
      time("+1999-06-11T00:00:00Z", 11),
      time("+1999-03-31T00:00:00Z", 11),
      time("+2000-00-00T00:00:00Z", 9),
    ]);
    expect(earliestDate(entity, P.PUBLICATION_DATE)).toEqual({
      date: "1999-03-31",
      precision: "day",
    });
  });

  it("stores year- and month-only dates on the first day", () => {
    expect(
      earliestDate(
        withClaims(P.PUBLICATION_DATE, [time("+1927-00-00T00:00:00Z", 9)]),
        P.PUBLICATION_DATE,
      ),
    ).toEqual({ date: "1927-01-01", precision: "year" });
    expect(
      earliestDate(
        withClaims(P.PUBLICATION_DATE, [time("+1927-03-00T00:00:00Z", 10)]),
        P.PUBLICATION_DATE,
      ),
    ).toEqual({ date: "1927-03-01", precision: "month" });
  });

  it("ignores decade-level dates and deprecated claims, and prefers preferred rank", () => {
    expect(
      earliestDate(
        withClaims(P.PUBLICATION_DATE, [time("+1920-00-00T00:00:00Z", 8)]),
        P.PUBLICATION_DATE,
      ),
    ).toBeNull();
    const entity = withClaims(P.PUBLICATION_DATE, [
      time("+1990-01-01T00:00:00Z", 11, "deprecated"),
      time("+1995-01-01T00:00:00Z", 11),
      time("+1998-05-05T00:00:00Z", 11, "preferred"),
    ]);
    expect(earliestDate(entity, P.PUBLICATION_DATE)?.date).toBe("1998-05-05");
  });

  it("converts runtimes to minutes from seconds and hours", () => {
    expect(durationMinutes(withClaims(P.DURATION, [quantity("+148", "Q7727")]), P.DURATION)).toBe(
      148,
    );
    expect(durationMinutes(withClaims(P.DURATION, [quantity("+5400", "Q11574")]), P.DURATION)).toBe(
      90,
    );
    expect(durationMinutes(withClaims(P.DURATION, [quantity("+2", "Q25235")]), P.DURATION)).toBe(
      120,
    );
  });

  it("skips runtimes in a unit it does not know", () => {
    expect(
      durationMinutes(withClaims(P.DURATION, [quantity("+3", "Q573")]), P.DURATION),
    ).toBeNull();
  });
});

describe("collections and links between works", () => {
  it("reads a work's collections, with its position where the series link gives one", () => {
    const work = accepted("Q18515944", (e) => {
      // Franchise and universe links carry no position; a second link to the series adds nothing.
      set(e, "P8345", [item("Q99569678")]);
      set(e, "P1434", [item("Q56529315")]);
    });
    expect(work.collections).toEqual([
      { id: "Q99569678", ordinal: 1 },
      { id: "Q56529315", ordinal: null },
    ]);
  });

  it("reads expansion, sequel, source and spin-off links, and never a link to itself", () => {
    const work = accepted("Q24807230", (e) => {
      set(e, "P8646", [item("Q4267401")]);
      set(e, "P155", [item("Q24807225")]);
      set(e, "P156", [item("Q24807230")]);
      set(e, "P144", [item("Q11835640")]);
      set(e, "P2512", [item("Q1"), item("Q1")]);
    });
    expect(work.relations).toEqual([
      { type: "follows", to: "Q24807225" },
      { type: "based_on", to: "Q11835640" },
      { type: "expansion_of", to: "Q4267401" },
      { type: "spin_off", to: "Q1" },
    ]);
  });

  it("ignores deprecated links", () => {
    const work = accepted("Q25188", (e) =>
      set(e, "P155", [{ ...item("Q1"), rank: "deprecated" }, item("Q2")]),
    );
    expect(work.relations).toEqual([{ type: "follows", to: "Q2" }]);
  });

  it("keeps a collection's other names, which is where abbreviations live", () => {
    const series = collection("Q216930", (e) => {
      e.aliases = { en: [{ language: "en", value: "HP films" }] };
    });
    expect(series.title).toBe("Harry Potter");
    expect(series.aliases).toContain("HP films");
    expect(series.aliases).not.toContain("Harry Potter");
  });

  it("a franchise or universe is a collection of its own type", () => {
    const typed = (type: string) => (e: WikidataEntity) => set(e, P.INSTANCE_OF, [item(type)]);
    expect(collection("Q216930", typed("Q196600")).type).toBe("franchise");
    expect(collection("Q216930", typed("Q559618")).type).toBe("universe");
  });
});

describe("adult works", () => {
  it("marks pornography by genre or by type, and nothing else", () => {
    expect(accepted("Q25188").isAdult).toBe(false);
    expect(accepted("Q25188", (e) => set(e, "P136", [item("Q16254232")])).isAdult).toBe(true);
    expect(
      accepted("Q25188", (e) => set(e, "P31", [item("Q11424"), item("Q185529")])).isAdult,
    ).toBe(true);
    // Erotic film is a genre of mainstream cinema too.
    expect(accepted("Q25188", (e) => set(e, "P136", [item("Q599558")])).isAdult).toBe(false);
  });
});

describe("people, places, subjects and companies", () => {
  it("keeps what a work points at, by role, in Wikidata's order", () => {
    const work = accepted("Q25188", (e) => {
      set(e, "P57", [item("Q1"), item("Q2")]);
      set(e, "P921", [item("Q3")]);
    });
    expect(work.entities).toEqual(
      expect.arrayContaining([
        { role: "director", to: "Q1" },
        { role: "director", to: "Q2" },
        { role: "subject", to: "Q3" },
      ]),
    );
  });

  it("stops at ten per role", () => {
    const many = Array.from({ length: 30 }, (_, i) => item(`Q${i + 1}`));
    const work = accepted("Q25188", (e) => set(e, "P57", many));
    expect(work.entities.filter((e) => e.role === "director")).toHaveLength(10);
  });

  it("keeps on-screen and voice cast apart, twenty of each", () => {
    const many = Array.from({ length: 30 }, (_, i) => item(`Q${i + 1}`));
    const work = accepted("Q25188", (e) => {
      set(e, "P161", many);
      set(e, "P725", [item("Q99")]);
    });
    expect(work.entities.filter((e) => e.role === "cast")).toHaveLength(20);
    expect(work.entities).toContainEqual({ role: "voice", to: "Q99" });
  });
});

describe("what the second enrichment reads", () => {
  const text = (value: string): Claim => ({
    rank: "normal",
    mainsnak: { snaktype: "value", datavalue: { type: "string", value } },
  });

  it("keeps how exact a series' end date is", () => {
    expect(accepted("Q1079").endPrecision).toBe("day");
    const yearOnly = accepted("Q1079", (e) =>
      set(e, P.END_TIME, [time("+2013-00-00T00:00:00Z", 9)]),
    );
    expect(yearOnly).toMatchObject({ endDate: "2013-01-01", endPrecision: "year" });
    expect(accepted("Q25188")).toMatchObject({ endDate: null, endPrecision: null });
  });

  it("reads a game's age ratings, each board from its own property", () => {
    const game = accepted("Q18515944", (e) => {
      set(e, "P852", [item("Q14864329"), item("Q14864333")]); // E10+, Rating Pending
      set(e, "P908", [item("Q14915514"), item("Q14864330")]); // PEGI 7, and an ESRB item misfiled
    });
    expect(game.ageRatings).toEqual(["esrb:e10+", "pegi:7"]);
  });

  it("reads the logo file, the composer and the new link ids", () => {
    const film = accepted("Q25188", (e) => {
      set(e, P.LOGO_IMAGE, [text("Inception logo.svg")]);
      set(e, "P86", [item("Q76364")]);
      set(e, "P6127", [text("inception")]);
      set(e, "P1258", [text("m/inception")]);
    });
    expect(film.logo).toBe("Inception logo.svg");
    expect(film.entities).toContainEqual({ role: "composer", to: "Q76364" });
    expect(film.externalIds).toEqual(
      expect.arrayContaining([
        { source: "letterboxd", value: "inception" },
        { source: "rotten_tomatoes", value: "m/inception" },
      ]),
    );
  });

  it("tags animation from the work's type", () => {
    const film = accepted("Q25188", (e) => set(e, P.INSTANCE_OF, [item("Q202866")]));
    expect(film.tags).toContain("animation");
  });

  describe("books, comics, albums and podcasts", () => {
    it("takes a literary work whose form is novel as a book", () => {
      const dune = accepted("Q190192");
      expect(dune).toMatchObject({ kind: "book", format: null, title: "Dune", volumeCount: null });
      expect(dune.releaseDate?.slice(0, 4)).toBe("1965");
      expect(dune.genres).toContain("sci-fi");
      expect(dune.entities).toContainEqual({ role: "author", to: "Q7934" });
      expect(dune.externalIds.map((id) => id.source)).toEqual(
        expect.arrayContaining(["goodreads", "openlibrary", "isfdb"]),
      );
    });

    it("keeps a story collection with its place in its series", () => {
      const lastWish = accepted("Q2414756");
      expect(lastWish).toMatchObject({ kind: "book", format: "story_collection" });
      expect(lastWish.collections).toContainEqual({ id: "Q11835640", ordinal: 1 });
    });

    it("takes a book series as a collection, not a book", () => {
      expect(collection("Q11835640")).toMatchObject({ type: "series", title: "The Witcher" });
      expect(collection("Q8337").type).toBe("series");
    });

    it("leaves out single short stories, poems and works with no form stated", () => {
      expect(rejectedBy("Q11784264")).toBe("form_not_accepted");
      expect(rejectedBy("Q22726")).toBe("form_not_accepted");
      expect(rejectedBy("Q190192", (e) => set(e, P.FORM_OF_CREATIVE_WORK, []))).toBe(
        "form_not_accepted",
      );
    });

    it("leaves out editions and translations", () => {
      expect(rejectedBy("Q190192", (e) => e.claims?.P31.push(item("Q3331189")))).toBe("edition");
    });

    it("takes a light novel series as one book counted in volumes", () => {
      const sao = accepted("Q27863");
      expect(sao).toMatchObject({ kind: "book", format: "light_novel" });
      expect(sao.volumeCount).toBeGreaterThan(20);
      expect(sao.externalIds.map((id) => id.source)).toContain("mal_manga");
    });

    it("counts volumes only where Wikidata's count is in volumes", () => {
      const verse = "Q1661";
      const volume = "Q1238720";
      const counted = (claims: Claim[]) =>
        accepted("Q190192", (e) => set(e, P.PART_COUNT, claims)).volumeCount;
      expect(counted([quantity("+12109", verse)])).toBeNull();
      expect(counted([quantity("+48")])).toBeNull();
      expect(counted([quantity("+135", verse), quantity("+3", volume)])).toBe(3);
    });

    it("takes a manga series as a manga with its volumes and the years it ran", () => {
      const kuroko = accepted("Q482715");
      expect(kuroko).toMatchObject({
        kind: "comic",
        format: null,
        volumeCount: 30,
        type: "manga",
      });
      expect(kuroko.releaseDate?.slice(0, 4)).toBe("2008");
      expect(kuroko.endDate?.slice(0, 4)).toBe("2014");
      expect(kuroko.externalIds).toContainEqual({ source: "mal_manga", value: "11652" });
    });

    it("dates a comic book series from when it started", () => {
      const walkingDead = accepted("Q340181");
      expect(walkingDead).toMatchObject({ kind: "comic", format: null });
      expect(walkingDead.releaseDate?.slice(0, 4)).toBe("2003");
    });

    it("a manhwa is a manga, even when it is a webcomic too; a graphic novel is a comic", () => {
      expect(accepted("Q106588507")).toMatchObject({ type: "manga", format: "manhwa" });
      expect(accepted("Q107801214")).toMatchObject({ type: "manga", format: "one_shot" });
      // Maus is typed a limited series as well.
      expect(accepted("Q59696")).toMatchObject({ type: "comic", format: "graphic_novel" });
      const limited = accepted("Q340181", (e) => set(e, P.INSTANCE_OF, [item("Q3297186")]));
      expect(limited).toMatchObject({ kind: "comic", type: "comic", format: "limited_series" });
    });

    it("takes a newspaper strip, but not one numbered drawing of a webcomic", () => {
      const strip = (type: string) =>
        accepted("Q340181", (e) => set(e, P.INSTANCE_OF, [item(type)]));
      expect(strip("Q838795")).toMatchObject({ kind: "comic", type: "comic", format: "strip" });
      expect(strip("Q21191134").format).toBe("strip");
      const drawing = (e: WikidataEntity, ...types: string[]) => {
        set(
          e,
          P.INSTANCE_OF,
          types.map((id) => item(id)),
        );
        set(e, P.PART_OF_SERIES, [item("Q13915")]);
        const [claim] = e.claims?.[P.PART_OF_SERIES] ?? [];
        claim.qualifiers = {
          [P.SERIES_ORDINAL]: [
            {
              snaktype: "value",
              datavalue: { type: "string", value: "1175" },
            },
          ],
        };
      };
      expect(rejectedBy("Q340181", (e) => drawing(e, "Q838795"))).toBe("numbered_part");
      // A type that is taken by itself still is.
      const album = accepted("Q340181", (e) => drawing(e, "Q838795", "Q725377"));
      expect(album.format).toBe("graphic_novel");
    });

    it("takes an album with who made it, and an EP as its own format", () => {
      const inRainbows = accepted("Q223295");
      expect(inRainbows).toMatchObject({ kind: "album", format: null, volumeCount: null });
      expect(inRainbows.entities).toContainEqual({ role: "performer", to: "Q44190" });
      expect(inRainbows.externalIds.map((id) => id.source)).toContain("musicbrainz");
      expect(inRainbows.genres).toEqual(["rock"]);
      const ep = accepted("Q223295", (e) => set(e, P.INSTANCE_OF, [item("Q169930")]));
      expect(ep.format).toBe("ep");
    });

    it("reads that an album is live or a compilation from its form", () => {
      const formed = (...forms: string[]) =>
        accepted("Q223295", (e) =>
          set(
            e,
            P.FORM_OF_CREATIVE_WORK,
            forms.map((id) => item(id)),
          ),
        );
      expect(formed("Q209939").format).toBe("live");
      expect(formed("Q208569", "Q222910").format).toBe("compilation");
      expect(formed("Q222910", "Q4176708").format).toBe("soundtrack");
      const film = accepted("Q25188", (e) => set(e, P.FORM_OF_CREATIVE_WORK, [item("Q209939")]));
      expect(film.format).toBeNull();
    });

    it("leaves out singles", () => {
      expect(rejectedBy("Q223295", (e) => set(e, P.INSTANCE_OF, [item("Q134556")]))).toBe(
        "no_accepted_type",
      );
    });

    it("takes a podcast show with its feed", () => {
      const yard = accepted("Q109943806");
      expect(yard).toMatchObject({ kind: "podcast", title: "The Yard" });
      expect(yard.externalIds).toContainEqual({
        source: "feed",
        value: "https://feeds.megaphone.fm/theyard",
      });
      expect(yard.episodeCount).toBeGreaterThan(100);
      expect(yard.genres).toEqual(["comedy", "gaming", "news"]);
      expect(yard.releaseDate?.slice(0, 4)).toBe("2021");
    });

    it("leaves out a podcast with no feed: there would be no episodes to follow", () => {
      expect(rejectedBy("Q109943806", (e) => set(e, "P1019", []))).toBe("no_feed");
    });
  });
});
