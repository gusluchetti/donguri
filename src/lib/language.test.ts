import { afterEach, describe, expect, it } from "vitest";
import { genreRows } from "~/features/works/genre-words";
import { countryName, kindPlural, mediaTypeLabel } from "~/features/works/works.format";
import { m } from "~/paraglide/messages";
import { extractLocaleFromRequest, overwriteGetLocale } from "~/paraglide/runtime";
import en from "../../messages/en.json";
import pt from "../../messages/pt.json";
import { formatPartialDate, monthName } from "./partial-date";
import { howLong, relativeDay } from "./relative-day";

describe("the words", () => {
  const holes = (words: unknown) =>
    [...new Set(JSON.stringify(words).match(/\{\w+\}/g) ?? [])].sort().join(" ");

  it("are there in both languages, with the same holes to fill", () => {
    expect(Object.keys(pt)).toEqual(Object.keys(en));
    const differ = Object.entries(en).filter(
      ([key, words]) => holes(words) !== holes(pt[key as keyof typeof pt]),
    );
    expect(differ).toEqual([]);
  });
});

describe("a request's language", () => {
  const of = (languages: string, cookie = "") =>
    extractLocaleFromRequest(
      new Request("https://donguri.test/", {
        headers: { "accept-language": languages, cookie },
      }),
    );

  it("is Portuguese for any Portuguese browser, and English for the rest", () => {
    expect(of("pt-BR,pt;q=0.9,en;q=0.8")).toBe("pt");
    expect(of("pt")).toBe("pt");
    expect(of("pt-PT")).toBe("pt");
    expect(of("en-US,pt;q=0.5")).toBe("en");
    expect(of("fr-FR")).toBe("en");
    expect(of("")).toBe("en");
  });

  it("is the one picked, whatever the browser speaks", () => {
    expect(of("pt-BR", "donguri-language=en")).toBe("en");
    expect(of("en-US", "donguri-language=pt")).toBe("pt");
    expect(of("pt-BR", "donguri-language=nonsense")).toBe("pt");
  });
});

describe("in Portuguese", () => {
  afterEach(() => overwriteGetLocale(() => "en"));
  const portuguese = () => overwriteGetLocale(() => "pt");

  it("dates, spans, countries, kinds and genres are said its way", () => {
    // Read once in English first: nothing may keep the language it was first asked in.
    expect([monthName(2), countryName("BR"), kindPlural("movie")]).toEqual([
      "Feb",
      "Brazil",
      "Movies",
    ]);
    portuguese();
    expect(formatPartialDate("2008-02-17", "day")).toBe("17 de fev. de 2008");
    expect(formatPartialDate("2008-01-01", "year")).toBe("2008");
    const now = new Date("2026-12-22T12:00:00Z");
    expect(relativeDay("2026-12-21T12:00:00Z", now)).toBe("ontem");
    expect(relativeDay("2026-12-17T12:00:00Z", now)).toBe("há 5 dias");
    expect(howLong("2024-06-22T12:00:00Z", now)).toBe("2 anos");
    expect([countryName("BR"), kindPlural("movie"), mediaTypeLabel("game")]).toEqual([
      "Brasil",
      "Filmes",
      "Jogo",
    ]);
    expect(genreRows(["horror"])).toEqual([{ id: "horror", name: "Terror" }]);
  });

  it("counts take the right form", () => {
    portuguese();
    expect(m.titles_n({ count: 1 })).toBe("1 título");
    expect(m.titles_n({ count: 12 })).toBe("12 títulos");
    // Portuguese has a form of its own for whole millions, which these words do without.
    expect(m.titles_n({ count: 1_000_000 })).toBe("1000000 títulos");
  });
});
