import { describe, expect, it } from "vitest";
import { fitTitle, growDots, hash, oklch, POSTER, posterSpec } from "./poster";

const MOVIE = "#d4662a";

describe("posterSpec", () => {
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
    // The ground's screen is laid on it: lighter than the ground in the dark, darker in the light.
    const sum = (rgb: string) => rgb.match(/\d+/g)?.reduce((total, v) => total + Number(v), 0) ?? 0;
    expect(sum(dark.groundDotsFill)).toBeGreaterThan(sum(light.groundDotsFill) / 3);
    expect(dark.groundDotsFill).toMatch(/^rgb\(\d+ \d+ \d+\)$/);
    // The letters are laid out the same way; only the colors follow the theme.
    expect(dark.letters).toBe(light.letters);
  });

  it("keeps an old title's colors, and turns the screen by the decade", () => {
    const of = (year?: number) => posterSpec({ title: "Metropolis", year }, "dark", MOVIE, 80);
    // Nothing fades: only the screen differs between 1927 and 2025.
    expect({ ...of(1927), lettersDots: "" }).toEqual({ ...of(2025), lettersDots: "" });
    expect(of(1975).lettersDots).toBe(of(1979).lettersDots);
    expect(of(1975).lettersDots).not.toBe(of(1985).lettersDots);
    // Eight decades, eight directions.
    const turns = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020].map((y) => of(y).lettersDots);
    expect(new Set(turns).size).toBe(8);
    expect(of(1927).lettersDots).toBe(of(1950).lettersDots);
  });

  it("makes every color stronger or weaker with one number", () => {
    const chroma = (color: string) => Number(color.split(" ")[1]);
    const usual = posterSpec({ title: "Jaws" }, "dark", MOVIE, 80);
    POSTER.vivid = 0.5;
    try {
      const weak = posterSpec({ title: "Jaws" }, "dark", MOVIE, 80);
      for (const part of ["ground", "ink", "lettersDotsFill"] as const) {
        expect(chroma(weak[part])).toBeLessThan(chroma(usual[part]));
      }
      expect(weak.letters).toBe(usual.letters);
    } finally {
      POSTER.vivid = 1;
    }
  });

  it("moves the hue by genre", () => {
    const plain = posterSpec({ title: "Dune" }, "dark", MOVIE, 80);
    const sciFi = posterSpec({ title: "Dune", genre: "sci-fi" }, "dark", MOVIE, 80);
    const unknown = posterSpec({ title: "Dune", genre: "no such genre" }, "dark", MOVIE, 80);
    expect(sciFi.ground).not.toBe(plain.ground);
    expect(unknown.ground).toBe(plain.ground);
  });
});

describe("the two screens", () => {
  it("draws no screen over the ground", () => {
    expect(posterSpec({ title: "Jaws" }, "dark", MOVIE, 80).groundDots).toBe("");
  });

  it("runs the ground's screen, when it has one, the other way from the letters'", () => {
    POSTER.groundScreen = POSTER.lettersScreen;
    try {
      const spec = posterSpec({ title: "Jaws" }, "dark", MOVIE, 80);
      expect(spec.groundDots).not.toBe(spec.lettersDots);
      // The same screen, as many dots or nearly, from the opposite corner.
      const dots = (path: string) => path.split("M").length - 1;
      expect(Math.abs(dots(spec.groundDots) - dots(spec.lettersDots))).toBeLessThan(40);
    } finally {
      POSTER.groundScreen = 0;
    }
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
    expect(outlines(fitTitle("Go·Dog·Go", 80, 120, 6))).toBe(plain);
  });

  it("leaves the punctuation out when that is turned off", () => {
    POSTER.marks = false;
    try {
      expect(fitTitle("Go, Dog. Go!", 80, 120, 0)).not.toBe("");
      expect(fitTitle("Go, Dog. Go!", 80, 120, 0).split("M").length).toBe(
        fitTitle("Go Dog Go", 80, 120, 0).split("M").length,
      );
    } finally {
      POSTER.marks = true;
    }
  });

  it("keeps words whole when asked to, at the cost of smaller letters", () => {
    const kept = POSTER.wholeWords;
    POSTER.wholeWords = 1;
    const designed = fitTitle("Hello, World!", 80, 120, 0);
    const oneRow = fitTitle("Up", 80, 120, 0);
    POSTER.wholeWords = 20;
    try {
      // The design splits both words to fill the sheet; whole words set it another way.
      expect(fitTitle("Hello, World!", 80, 120, 0)).not.toBe(designed);
      // A title that was never split is drawn as before.
      expect(fitTitle("Up", 80, 120, 0)).toBe(oneRow);
    } finally {
      POSTER.wholeWords = kept;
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

  it("grows dots from nothing to a solid field", () => {
    const radii = [...growDots(80, 120, 8, 0).matchAll(/a([\d.]+) /g)].map((m) => Number(m[1]));
    expect(Math.min(...radii)).toBeGreaterThanOrEqual(0.28);
    // At half the pitch neighbors touch.
    expect(Math.max(...radii)).toBeGreaterThan(4);
  });
});
