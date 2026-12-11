import { describe, expect, it } from "vitest";
import { type ClassifiedWork, classify, type Refs } from "./classify";
import entitiesJson from "./fixtures/entities.json";
import refsJson from "./fixtures/refs.json";
import { type Claim, durationMinutes, earliestDate, P, type WikidataEntity } from "./wikidata";

// Real entities, trimmed to the properties the classifier reads (see fixtures/README.md).
const entities = entitiesJson as unknown as Record<string, WikidataEntity>;
const refs = refsJson as Refs;

function accepted(id: string, change?: (entity: WikidataEntity) => void): ClassifiedWork {
  const result = run(id, change);
  if (!result.ok) throw new Error(`${id} was rejected by ${result.rule}`);
  return result.work;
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
      subkind: null,
      isAnime: false,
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
      isAnime: true,
      title: "Spirited Away",
      originalTitle: "千と千尋の神隠し",
      originalLanguage: "ja",
      countries: ["JP"],
    });
  });

  it("keeps short films, marked as a subkind", () => {
    expect(accepted("Q1070468")).toMatchObject({ subkind: "short", runtimeMinutes: 24 });
  });

  it("marks television films", () => {
    expect(accepted("Q106639064").subkind).toBe("tv_film");
  });

  it("rejects a TV series, a film series and a book series", () => {
    expect(rejectedBy("Q1079")).toBe("no_accepted_type");
    expect(rejectedBy("Q216930")).toBe("film_series");
    expect(rejectedBy("Q8337")).toBe("no_accepted_type");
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
      rejectedBy("Q25188", (e) => {
        both(e);
        set(e, P.EPISODE_COUNT, [quantity("+12")]);
      }),
    ).toBe("is_series");
    expect(
      rejectedBy("Q25188", (e) => {
        both(e);
        set(e, P.SEASON_COUNT, [quantity("+1")]);
      }),
    ).toBe("is_series");
  });

  it("generic 'anime' is a film only when nothing says it has episodes", () => {
    const generic = (e: WikidataEntity) => set(e, P.INSTANCE_OF, [item("Q1107")]);
    expect(accepted("Q155653", generic)).toMatchObject({ kind: "movie", isAnime: true });
    expect(
      rejectedBy("Q155653", (e) => {
        generic(e);
        set(e, P.EPISODE_COUNT, [quantity("+26")]);
      }),
    ).toBe("is_series");
  });

  it("an OVA is not a movie even without an episode count", () => {
    expect(
      rejectedBy("Q155653", (e) => set(e, P.INSTANCE_OF, [item("Q1107"), item("Q220898")])),
    ).toBe("is_series");
  });

  it("an anime id marks a plain 'film' as anime", () => {
    expect(accepted("Q155653", (e) => set(e, P.INSTANCE_OF, [item("Q11424")])).isAnime).toBe(true);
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
