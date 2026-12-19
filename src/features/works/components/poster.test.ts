import { afterEach, describe, expect, it } from "vitest";
import { GENRE_SLUGS } from "~/catalog/genres";
import {
  growScreen,
  hash,
  MOODS,
  moodOf,
  oklch,
  POSTER,
  POSTER_GENRES,
  posterSpec,
  SHAPES,
  seriesOf,
  setTitle,
} from "./poster";

const MOVIE = "#d4662a";

// A test may turn any setting; the next one starts from the settings as shipped.
const SHIPPED = { ...POSTER };
afterEach(() => {
  Object.assign(POSTER, SHIPPED);
});

describe("posterSpec", () => {
  const hue = (color: string) => Number(color.split(" ")[2].replace(")", ""));
  const chroma = (color: string) => Number(color.split(" ")[1]);

  it("draws the same poster for the same inputs", () => {
    const work = { title: "Titanic", year: 1997 };
    expect(posterSpec(work, "dark", MOVIE, 36)).toEqual(posterSpec(work, "dark", MOVIE, 36));
  });

  it("puts light letters on a dark ground in the dark theme, and the reverse in the light one", () => {
    const lightness = (color: string) => Number(color.slice(6, 11));
    const dark = posterSpec({ title: "Jaws" }, "dark", MOVIE, 80);
    const light = posterSpec({ title: "Jaws" }, "light", MOVIE, 80);
    expect(lightness(dark.ink)).toBeGreaterThan(lightness(dark.ground));
    expect(lightness(light.ink)).toBeLessThan(lightness(light.ground));
    // The letters are laid out the same way; only the colors follow the theme.
    expect(dark.letters).toEqual(light.letters);
  });

  it("keeps an old title's colors, and turns the screen by the decade", () => {
    const of = (year?: number) => posterSpec({ title: "Metropolis", year }, "dark", MOVIE, 36);
    // Nothing fades: only the screen differs between 1927 and 2025.
    const but = (spec: ReturnType<typeof of>) => ({ ...spec, screen: "", screenId: "" });
    expect(but(of(1927))).toEqual(but(of(2025)));
    expect(of(1975).screen).toBe(of(1979).screen);
    expect(of(1975).screen).not.toBe(of(1985).screen);
    // Eight decades, eight directions.
    const turns = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020].map((y) => of(y).screen);
    expect(new Set(turns).size).toBe(8);
    expect(of(1927).screen).toBe(of(1950).screen);
  });

  it("makes every color stronger or weaker with one number", () => {
    const usual = posterSpec({ title: "Jaws" }, "dark", MOVIE, 80);
    POSTER.vivid = 0.5;
    const weak = posterSpec({ title: "Jaws" }, "dark", MOVIE, 80);
    for (const part of ["ground", "ink", "screenFill"] as const) {
      expect(chroma(weak[part])).toBeLessThan(chroma(usual[part]));
    }
    expect(weak.letters).toEqual(usual.letters);
  });

  it("moves the hue by the first genre", () => {
    const plain = posterSpec({ title: "Dune" }, "dark", MOVIE, 80);
    const sciFi = posterSpec({ title: "Dune", genre: "sci-fi" }, "dark", MOVIE, 80);
    const unknown = posterSpec({ title: "Dune", genre: "no such genre" }, "dark", MOVIE, 80);
    expect(sciFi.ground).not.toBe(plain.ground);
    expect(unknown.ground).toBe(plain.ground);
  });

  it("knows every genre the catalog has", () => {
    expect(GENRE_SLUGS.filter((slug) => !POSTER_GENRES.includes(slug))).toEqual([]);
  });

  it("leans the marks' hue to the second genre, and back to the kind when there is none", () => {
    const one = posterSpec({ title: "Dune", genre: "sci-fi" }, "dark", MOVIE, 80);
    const two = posterSpec({ title: "Dune", genre: "sci-fi fantasy" }, "dark", MOVIE, 80);
    // With no second genre the marks sit between the sheet's hue and the kind's own.
    const between = [hue(one.ground), Math.round(oklch(MOVIE)[2])].sort((a, b) => a - b);
    expect(hue(one.screenFill)).toBeGreaterThanOrEqual(between[0]);
    expect(hue(one.screenFill)).toBeLessThanOrEqual(between[1]);
    expect(hue(two.screenFill)).not.toBe(hue(one.screenFill));
    // The second genre touches nothing else.
    expect({ ...two, screenFill: "" }).toEqual({ ...one, screenFill: "" });
  });

  it("gives each kind its own screen, shared by every title of that kind", () => {
    const of = (kind: "movie" | "tv" | "anime" | "game", title = "Dune") =>
      posterSpec({ title, kind, year: 1984 }, "dark", MOVIE, 80);
    const screens = (["movie", "tv", "anime", "game"] as const).map((kind) => of(kind).screen);
    expect(new Set(screens).size).toBe(4);
    expect(of("movie").letters).toEqual(of("game").letters);
    // Two titles of a kind and a decade: one screen, under one name.
    expect(of("tv", "Twin Peaks").screenId).toBe(of("tv", "Twin Peaks 2").screenId);
    expect(of("tv", "Twin Peaks").screen).toBe(of("tv", "Twin Peaks 2").screen);
    expect(of("tv").screenId).not.toBe(of("game").screenId);
  });

  it("washes the ground from one corner, the same for a whole series", () => {
    const of = (title: string, kind: "movie" | "tv" | "anime" | "game" = "movie", genre = "") =>
      posterSpec({ title, kind, genre }, "dark", MOVIE, 80).wash;
    POSTER.wash = 0.14;
    POSTER.vivid = 1;
    expect(of("Dune")).toMatch(
      /^linear-gradient\(\d+deg, oklch\(0\.430 0\.120 \d+\), transparent 85%\)$/,
    );
    // A film and a show of one series, whatever their genres: one wash.
    expect(of("Star Wars: Episode IV – A New Hope", "movie", "sci-fi adventure")).toBe(
      of("Star Wars: Andor", "tv", "sci-fi thriller"),
    );
    expect(of("Toy Story")).toBe(of("Toy Story 3"));
    // Titles on their own each have their own.
    expect(new Set(["Alien", "Dune", "Solaris", "Akira"].map((t) => of(t))).size).toBe(4);
    POSTER.wash = 0;
    expect(of("Dune")).toBe("");
  });

  it("gives the titles of a series one tint", () => {
    const of = (title: string) => posterSpec({ title, genre: "sci-fi" }, "dark", MOVIE, 80);
    expect(of("Star Wars: Episode IV – A New Hope").ground).toBe(of("Star Wars: Andor").ground);
    expect(of("Toy Story").ink).toBe(of("Toy Story 3").ink);
    const tints = ["Alien", "Dune", "Solaris", "Akira", "Brazil", "Stalker"].map(
      (t) => of(t).ground,
    );
    expect(new Set(tints).size).toBeGreaterThan(3);
  });

  it("keeps the hue near the kind's own, so siblings stay apart", () => {
    const stamp = oklch(MOVIE)[2];
    for (const genre of POSTER_GENRES) {
      for (const title of ["Alien", "Dune", "Solaris", "Akira", "Brazil", "Stalker"]) {
        const spec = posterSpec({ title, genre }, "dark", MOVIE, 80);
        expect(Math.abs(hue(spec.ground) - stamp)).toBeLessThanOrEqual(
          POSTER.spread + POSTER.tint + 1,
        );
        expect(hue(spec.ink)).toBe(hue(spec.ground));
        const wash = Number(/oklch\([\d.]+ [\d.]+ (\d+)\)/.exec(spec.wash)?.[1]);
        expect(Math.abs(((wash - stamp + 540) % 360) - 180)).toBeLessThanOrEqual(
          POSTER.washSpread + 1,
        );
      }
    }
  });

  it("puts the marks on the ground, a step lighter than it", () => {
    const lightness = (color: string) => Number(color.slice(6, 11));
    const spec = posterSpec({ title: "Jaws", genre: "thriller" }, "dark", MOVIE, 80);
    expect(lightness(spec.screenFill) - lightness(spec.ground)).toBeCloseTo(0.04, 3);
    expect(lightness(spec.screenFill)).toBeLessThan(lightness(spec.ink));
  });
});

describe("setTitle", () => {
  const rows = (title: string, genre?: string) =>
    setTitle(title, genre, 80, 120)?.rows.map((row) => row.text);

  it("gives every genre one mood, and an unknown one the plain face", () => {
    const mapped = Object.values(MOODS).flatMap((genres) => genres.split(" "));
    expect([...mapped].sort()).toEqual([...POSTER_GENRES].sort());
    expect(moodOf("horror thriller")).toBe("dark");
    expect(moodOf("no such genre")).toBe("plain");
    expect(moodOf(null)).toBe("plain");
    expect(setTitle("Jaws", "thriller", 80, 120)?.face).toBe("dark");
  });

  it("breaks a title into balanced rows of whole words", () => {
    expect(rows("Mad Max: Fury Road", "action")).toEqual(["MAD MAX:", "FURY ROAD"]);
    expect(rows("Calvin and Hobbes", "comedy")).toEqual(["CALVIN", "AND HOBBES"]);
    expect(rows("Fullmetal Alchemist: Brotherhood", "adventure")).toEqual([
      "FULLMETAL",
      "ALCHEMIST:",
      "BROTHERHOOD",
    ]);
    expect(rows("Jaws", "thriller")).toEqual(["JAWS"]);
  });

  it("keeps an accent, and a title's punctuation", () => {
    expect(rows("Amélie", "romance")).toEqual(["AMÉLIE"]);
    expect(rows("Go, Dog. Go!")?.join(" ")).toBe("GO, DOG. GO!");
    // Curly quotes and long dashes are set as the plain marks.
    expect(rows("Go’s – Dog")?.join(" ")).toBe("GO'S - DOG");
    // A sign no face has leaves a space.
    expect(rows("Go§Dog")?.join(" ")).toBe("GO DOG");
  });

  it("sets signs the faces lack as the letters they stand for", () => {
    expect(rows("Kudłatek")).toEqual(["KUDLATEK"]);
    expect(rows("Füße")).toEqual(["FÜSSE"]);
    expect(rows("Spy × Family")?.join(" ")).toBe("SPY X FAMILY");
    expect(rows("[REC]")).toEqual(["(REC)"]);
    expect(rows("8½")).toEqual(["81/2"]);
    expect(rows("Alien³")).toEqual(["ALIEN3"]);
    expect(rows("A 1ª Vez")?.join(" ")).toBe("A 1A VEZ");
  });

  it("centers the block, inside the margins and the tallest it may be", () => {
    for (const title of [
      "M",
      "The Fast and the Furious",
      "The Legend of Zelda: Breath of the Wild",
      "Dr. Strangelove or: How I Learned to Stop Worrying and Love the Bomb",
    ]) {
      for (const genre of [
        "romance",
        "fantasy",
        "sci-fi",
        "thriller",
        "comedy",
        "action",
        "news",
      ]) {
        for (const [pw, ph] of [
          [80, 120],
          [36, 54],
        ]) {
          const set = setTitle(title, genre, pw, ph);
          if (!set) throw new Error("not set");
          expect(set.size).toBeLessThanOrEqual(pw * POSTER.biggest + 0.01);
          const ys = set.rows.map((row) => row.y);
          expect(ys[ys.length - 1] - ys[0] + set.size).toBeLessThanOrEqual(
            ph * POSTER.tallest * 1.01,
          );
          for (const row of set.rows) {
            const first = Number(row.x.split(" ")[0]);
            expect(row.x.split(" ").length).toBe(row.text.length);
            expect(first).toBeGreaterThanOrEqual(pw * POSTER.margin - pw * 0.02);
            expect(row.x).not.toContain("NaN");
          }
        }
      }
    }
  });

  it("returns nothing for a title with no Latin letters or digits", () => {
    expect(setTitle("千と千尋の神隠し", "fantasy", 80, 120)).toBeNull();
    expect(setTitle("???", null, 80, 120)).toBeNull();
  });
});

describe("the small parts", () => {
  it("hashes like FNV-1a", () => {
    expect(hash("")).toBe(2_166_136_261);
    expect(hash("a")).toBe(0xe4_0c_29_2c);
  });

  it("converts a hex color to OKLCH", () => {
    const [l, c] = oklch("#ffffff");
    expect(l).toBeCloseTo(1, 3);
    expect(c).toBeCloseTo(0, 3);
  });

  it("grows a screen from nothing to a solid field, in each shape", () => {
    const radii = [...growScreen(80, 120, 8, 0).matchAll(/a([\d.]+) /g)].map((m) => Number(m[1]));
    expect(Math.min(...radii)).toBeGreaterThanOrEqual(0.28);
    // At half the pitch neighbors touch.
    expect(Math.max(...radii)).toBeGreaterThan(4);
    const shapes = SHAPES.map((shape) => growScreen(80, 120, 8, 0, 1, shape));
    expect(new Set(shapes).size).toBe(SHAPES.length);
    for (const screen of shapes) {
      expect(screen).not.toBe("");
      expect(screen).not.toMatch(/NaN|undefined|e-/);
    }
    expect(growScreen(80, 120, 8, 0, 0)).toBe("");
  });

  it("finds the part of a title its sequels share", () => {
    expect(seriesOf("Star Wars: Episode IV – A New Hope")).toBe("star wars");
    expect(seriesOf("Toy Story 3")).toBe("toy story");
    expect(seriesOf("Rocky IV")).toBe("rocky");
    expect(seriesOf("Harry Potter and the Goblet of Fire")).toBe("harry potter");
    expect(seriesOf("Alien")).toBe("alien");
    expect(seriesOf("2001: A Space Odyssey")).toBe("2001");
    expect(seriesOf("9")).toBe("9");
  });
});
