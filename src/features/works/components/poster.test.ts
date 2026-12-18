import { afterEach, describe, expect, it } from "vitest";
import { GENRE_SLUGS } from "~/catalog/genres";
import {
  fitTitle,
  growScreen,
  hash,
  oklch,
  POSTER,
  POSTER_GENRES,
  posterSpec,
  SHAPES,
  seriesOf,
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
    expect(dark.letters).toBe(light.letters);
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
    expect(weak.letters).toBe(usual.letters);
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

  it("colors the screen by the second genre, and by the kind when there is none", () => {
    const one = posterSpec({ title: "Dune", genre: "sci-fi" }, "dark", MOVIE, 80);
    const two = posterSpec({ title: "Dune", genre: "sci-fi romance" }, "dark", MOVIE, 80);
    // With no second genre the screen is the kind's own color, whatever the first genre did.
    expect(hue(one.screenFill)).toBe(Math.round(oklch(MOVIE)[2]));
    expect(hue(two.screenFill)).not.toBe(hue(one.screenFill));
    // The second genre touches nothing else.
    expect({ ...two, screenFill: "" }).toEqual({ ...one, screenFill: "" });
  });

  it("gives each kind its own screen, shared by every title of that kind", () => {
    const of = (kind: "movie" | "tv" | "anime" | "game", title = "Dune") =>
      posterSpec({ title, kind, year: 1984 }, "dark", MOVIE, 80);
    const screens = (["movie", "tv", "anime", "game"] as const).map((kind) => of(kind).screen);
    expect(new Set(screens).size).toBe(4);
    expect(of("movie").letters).toBe(of("game").letters);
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

  it("sets the letters' temperament by genre", () => {
    const of = (genre: string) => posterSpec({ title: "Blade Runner", genre }, "dark", MOVIE, 80);
    // A comedy leans; a thriller stands straight and tight.
    expect(of("comedy").letters).not.toBe(of("thriller").letters);
    POSTER.temperament = false;
    expect(of("comedy").letters).toBe(of("thriller").letters);
  });
});

describe("fitTitle", () => {
  it("draws every letter of the title, accents removed", () => {
    const outlines = (path: string) => path.split("M").length - 1;
    // Each of these letters is one closed outline.
    expect(outlines(fitTitle("Up", 80, 120, 0))).toBe(outlines(fitTitle("UP", 80, 120, 0)));
    expect(outlines(fitTitle("Pokémon", 80, 120, 6))).toBe(
      outlines(fitTitle("Pokemon", 80, 120, 6)),
    );
  });

  it("keeps a title's punctuation", () => {
    const outlines = (path: string) => path.split("M").length - 1;
    const plain = outlines(fitTitle("Go Dog Go", 80, 120, 6));
    // A comma, a period and an exclamation mark: one outline, one, and two.
    expect(outlines(fitTitle("Go, Dog. Go!", 80, 120, 6))).toBe(plain + 4);
    // Curly quotes and long dashes are set as the plain marks.
    expect(outlines(fitTitle("Go’s – Dog", 80, 120, 6))).toBe(
      outlines(fitTitle("Go's - Dog", 80, 120, 6)),
    );
    // A mark the face is not cut for is left out.
    expect(outlines(fitTitle("Go§Dog§Go", 80, 120, 6))).toBe(plain);
  });

  it("sets a punctuation mark smaller than a letter", () => {
    const widest = (path: string) =>
      Math.max(...[...path.matchAll(/[ML](-?[\d.]+) /g)].map((m) => Number(m[1])));
    // One row, never stretched: the row is as wide as its letters and gaps.
    Object.assign(POSTER, { rows: 1, stretch: 1, margin: 0, markSize: 1 });
    const full = widest(fitTitle("A.A.A", 400, 120, 0));
    POSTER.markSize = 0.5;
    expect(widest(fitTitle("A.A.A", 400, 120, 0))).toBeLessThan(full);
    // Letters alone are untouched by it.
    const letters = fitTitle("AAA", 400, 120, 0);
    POSTER.markSize = 1;
    expect(fitTitle("AAA", 400, 120, 0)).toBe(letters);
  });

  it("sets ordinal signs, superscripts and fractions small, where they belong", () => {
    const outlines = (path: string) => path.split("M").length - 1;
    const ys = (path: string) =>
      [...path.matchAll(/[ML]-?[\d.]+ (-?[\d.]+)/g)].map((m) => Number(m[1]));
    Object.assign(POSTER, { rows: 1, stretch: 1, margin: 0 });
    // "1ª" is a 1 and a small A; the A is the same outlines, drawn another size.
    expect(outlines(fitTitle("1ª", 400, 120, 0))).toBe(outlines(fitTitle("1A", 400, 120, 0)));
    expect(fitTitle("1ª", 400, 120, 0)).not.toBe(fitTitle("1A", 400, 120, 0));
    expect(outlines(fitTitle("Alien³", 400, 120, 0))).toBe(
      outlines(fitTitle("Alien3", 400, 120, 0)),
    );
    // A half is a 1, a slash and a 2.
    expect(outlines(fitTitle("8½", 400, 120, 0))).toBe(outlines(fitTitle("81/2", 400, 120, 0)));
    // Alone on a sheet, a raised sign keeps to the top half and a lowered one to the lower.
    const row = ys(fitTitle("H", 400, 120, 0));
    const middle = (Math.min(...row) + Math.max(...row)) / 2;
    const raised = ys(fitTitle("Hª", 400, 120, 0).split(" M").slice(-2).join(" M"));
    expect(Math.max(...raised)).toBeLessThanOrEqual(middle + 1);
    const lowered = ys(fitTitle("H₂", 400, 120, 0).split(" M").slice(-1)[0]);
    expect(Math.min(...lowered)).toBeGreaterThanOrEqual(middle - 1);
    // With punctuation off they are left out, as before.
    POSTER.marks = false;
    expect(outlines(fitTitle("8½", 400, 120, 0))).toBe(outlines(fitTitle("8", 400, 120, 0)));
  });

  it("sets Latin letters that have no accent to take off as the plain ones", () => {
    const outlines = (path: string) => path.split("M").length - 1;
    expect(outlines(fitTitle("Søren Kudłatek", 80, 120, 0))).toBe(
      outlines(fitTitle("Soren Kudlatek", 80, 120, 0)),
    );
    expect(outlines(fitTitle("Füße", 80, 120, 0))).toBe(outlines(fitTitle("Fusse", 80, 120, 0)));
    expect(outlines(fitTitle("Spy × Family", 80, 120, 0))).toBe(
      outlines(fitTitle("Spy X Family", 80, 120, 0)),
    );
    expect(outlines(fitTitle("[REC]", 80, 120, 0))).toBe(outlines(fitTitle("(REC)", 80, 120, 0)));
  });

  it("leaves the punctuation out when that is turned off", () => {
    POSTER.marks = false;
    expect(fitTitle("Go, Dog. Go!", 80, 120, 0)).not.toBe("");
    expect(fitTitle("Go, Dog. Go!", 80, 120, 0).split("M").length).toBe(
      fitTitle("Go Dog Go", 80, 120, 0).split("M").length,
    );
  });

  it("leaves a space between two words that share a row", () => {
    // How wide the row is: it is centered, so a wider one grows on both sides.
    const widest = (path: string) => {
      const xs = [...path.matchAll(/[ML](-?[\d.]+) /g)].map((m) => Number(m[1]));
      return Math.max(...xs) - Math.min(...xs);
    };
    // One row, never stretched: the row is as wide as its letters, gaps and spaces.
    Object.assign(POSTER, { rows: 1, stretch: 1, margin: 0, wordGap: 0 });
    const shut = widest(fitTitle("A B", 400, 120, 0));
    POSTER.wordGap = 0.05;
    expect(widest(fitTitle("A B", 400, 120, 0)) - shut).toBeCloseTo(20, 0);
    // One word has no space to leave.
    POSTER.wordGap = 0;
    const word = fitTitle("AB", 400, 120, 0);
    POSTER.wordGap = 0.05;
    expect(fitTitle("AB", 400, 120, 0)).toBe(word);
  });

  it("keeps words whole when asked to, at the cost of smaller letters", () => {
    POSTER.wholeWords = 1;
    const designed = fitTitle("Hello, World!", 80, 120, 0);
    const oneRow = fitTitle("Up", 80, 120, 0);
    POSTER.wholeWords = 20;
    // The design splits both words to fill the sheet; whole words set it another way.
    expect(fitTitle("Hello, World!", 80, 120, 0)).not.toBe(designed);
    // A title that was never split is drawn as before.
    expect(fitTitle("Up", 80, 120, 0)).toBe(oneRow);
  });

  it("cuts the sides alike, and the same small share of the first row as of the last", () => {
    const points = (path: string) =>
      [...path.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    // The rows, top to foot, as [top, foot]: outlines whose heights overlap share a row.
    const rowsOf = (path: string) => {
      const spans = path
        .split("M")
        .map((outline) => points(outline).map((p) => p[1]))
        .filter((ys) => ys.length > 1)
        .map((ys) => [Math.min(...ys), Math.max(...ys)])
        .sort((a, b) => a[0] - b[0]);
      const rows: number[][] = [];
      for (const span of spans) {
        const last = rows[rows.length - 1];
        if (last && span[0] < last[1] - 0.3) last[1] = Math.max(last[1], span[1]);
        else rows.push([...span]);
      }
      return rows;
    };
    for (const title of [
      "The Fast and the Furious",
      "Night at the Museum",
      "The Elder Scrolls V Skyrim",
      "The Witcher 3 Wild Hunt",
      "Up",
    ]) {
      for (const [pw, ph] of [
        [80, 120],
        [36, 54],
      ]) {
        const path = fitTitle(title, pw, ph, 0);
        const xs = points(path).map((p) => p[0]);
        // Off the left by as much as off the right. A round letter reaches a hair past its
        // row, so the two sides may differ by that hair.
        expect(Math.abs(Math.min(...xs) + Math.max(...xs) - pw)).toBeLessThan(0.03 * pw);
        // Off the top and the foot, each row loses the same share of itself and no more than
        // the setting: a short last row is not cut in half beside a tall first one.
        const rows = rowsOf(path);
        const [top, topEnd] = rows[0];
        const [foot, footEnd] = rows[rows.length - 1];
        const lostTop = Math.max(0, -top) / (topEnd - top);
        const lostFoot = Math.max(0, footEnd - ph) / (footEnd - foot);
        expect(Math.abs(lostTop - lostFoot)).toBeLessThan(0.04);
        expect(Math.max(lostTop, lostFoot)).toBeLessThan(POSTER.bleedRow + 0.04);
      }
    }
  });

  it("returns nothing for a title with no Latin letters or digits", () => {
    expect(fitTitle("千と千尋の神隠し", 80, 120, 6)).toBe("");
    expect(fitTitle("???", 80, 120, 6)).toBe("");
  });

  it("handles one letter and very long titles", () => {
    expect(fitTitle("M", 36, 54, 6)).not.toBe("");
    const long = "Dr. Strangelove or: How I Learned to Stop Worrying and Love the Bomb";
    expect(fitTitle(long, 36, 54, 6)).not.toContain("NaN");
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
