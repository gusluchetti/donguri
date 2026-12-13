import { describe, expect, it } from "vitest";
import { fitTitle, growDots, hash, oklch, posterSpec } from "./poster";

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
    expect([dark.dotsBlend, light.dotsBlend]).toEqual(["screen", "multiply"]);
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

describe("fitTitle", () => {
  it("draws every letter of the title, accents removed", () => {
    const outlines = (path: string) => path.split("M").length - 1;
    // Each of these letters is one closed outline.
    expect(outlines(fitTitle("Up", 80, 120, 0))).toBe(outlines(fitTitle("UP", 80, 120, 0)));
    expect(outlines(fitTitle("Pokémon", 80, 120, 6))).toBe(
      outlines(fitTitle("Pokemon", 80, 120, 6)),
    );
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
    // At half the pitch neighbours touch.
    expect(Math.max(...radii)).toBeGreaterThan(4);
  });
});
