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

  it("fades old titles and moves the hue by genre", () => {
    const chroma = (color: string) => Number(color.split(" ")[1]);
    const old = posterSpec({ title: "Metropolis", year: 1927 }, "dark", MOVIE, 80);
    const recent = posterSpec({ title: "Metropolis", year: 2025 }, "dark", MOVIE, 80);
    expect(chroma(old.ground)).toBeLessThan(chroma(recent.ground));
    const plain = posterSpec({ title: "Dune" }, "dark", MOVIE, 80);
    const sciFi = posterSpec({ title: "Dune", genre: "sci-fi" }, "dark", MOVIE, 80);
    const unknown = posterSpec({ title: "Dune", genre: "no such genre" }, "dark", MOVIE, 80);
    expect(sciFi.ground).not.toBe(plain.ground);
    expect(unknown.ground).toBe(plain.ground);
  });
});

describe("the two screens and old paper", () => {
  it("runs the ground's screen the other way from the letters'", () => {
    const spec = posterSpec({ title: "Jaws", year: 1975 }, "dark", MOVIE, 80);
    expect(spec.groundDots).not.toBe(spec.lettersDots);
    // The same screen, as many dots or nearly, from the opposite corner.
    const dots = (path: string) => path.split("M").length - 1;
    expect(Math.abs(dots(spec.groundDots) - dots(spec.lettersDots))).toBeLessThan(40);
  });

  it("yellows the ground of a title from before 1960, and no other", () => {
    const hue = (color: string) => Number(color.split(" ")[2].replace(")", ""));
    const silent = posterSpec({ title: "Metropolis", year: 1927 }, "dark", "#6699ff", 80);
    const sixties = posterSpec({ title: "Metropolis", year: 1965 }, "dark", "#6699ff", 80);
    // A blue ground moves toward paper (hue 88); a later one keeps the kind's hue.
    expect(Math.abs(hue(silent.ground) - 88)).toBeLessThan(Math.abs(hue(sixties.ground) - 88));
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
    const designed = fitTitle("Hello, World!", 80, 120, 0);
    const oneRow = fitTitle("Up", 80, 120, 0);
    POSTER.wholeWords = 20;
    try {
      // The design splits both words to fill the sheet; whole words set it another way.
      expect(fitTitle("Hello, World!", 80, 120, 0)).not.toBe(designed);
      // A title that was never split is drawn as before.
      expect(fitTitle("Up", 80, 120, 0)).toBe(oneRow);
    } finally {
      POSTER.wholeWords = 1;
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
