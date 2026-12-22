import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { THEMES } from "~/features/display/themes";

/**
 * The design tokens are set in one place, design/tokens.css, which app.css imports. A few
 * static files cannot read a CSS variable and write a color out; these tests say which ones
 * to touch when a token changes.
 */
const read = (path: string) => readFileSync(path, "utf8");
type Values = Record<string, string>;
const tokens: {
  color: { themes: { id: string; name: string }[]; tokens: { name: string; value: Values }[] };
} = JSON.parse(read("design/tokens.json"));
const themes = tokens.color.themes;
const colorsOf = (theme: string): Values =>
  Object.fromEntries(tokens.color.tokens.map((t) => [t.name, t.value[theme]]));
const color = colorsOf("dark");
const hexes = (text: string) => [...text.matchAll(/#[0-9a-f]{6}\b/gi)].map((m) => m[0]);

/** How far two colors stand apart, from 1 to 21. */
function contrast(a: string, b: string): number {
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.040_45 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

describe("design tokens", () => {
  it("has the same colors in tokens.css as in tokens.json, in every theme", () => {
    const css = read("design/tokens.css");
    const usual = css.slice(0, css.indexOf("[data-theme"));
    expect(themes.length).toBeGreaterThan(1);
    for (const { id } of themes) {
      const block = css.split(`[data-theme="${id}"] {`)[1]?.split("}")[0] ?? "";
      for (const [name, value] of Object.entries(colorsOf(id))) {
        expect(block, id).toContain(`--color-${name}: ${value};`);
      }
    }
    for (const [name, value] of Object.entries(color)) {
      expect(usual).toContain(`--color-${name}: ${value};`);
    }
  });

  it("keeps its contrast in every theme", () => {
    const all = ["bg", "surface", "raised-top", "raised-bottom"];
    const flat = ["bg", "surface"];
    const kinds = "movie tv anime manga book comic music podcast game".split(" ");
    // What is written or drawn on what, and how strong it must stand out (WCAG 2.2).
    const rules: [marks: string[], grounds: string[], least: number][] = [
      [["ink"], all, 7],
      [["ink-2"], all, 4.5],
      [["ink-3", "link", "link-seen"], flat, 4.5],
      [["line-strong"], all, 3],
      [["accent", "accent-bottom", "focus"], ["bg"], 3],
      [["on-accent"], ["accent-top", "accent-bottom"], 4.5],
      [kinds, flat, 3],
      [["bg"], ["grade-low", "grade-mid", "grade-high"], 4.5],
    ];
    const weak = themes.flatMap(({ id }) => {
      const colors = colorsOf(id);
      return rules.flatMap(([marks, grounds, least]) =>
        marks.flatMap((mark) =>
          grounds
            .map((ground) => ({ mark, ground, ratio: contrast(colors[mark], colors[ground]) }))
            .filter(({ ratio }) => ratio < least)
            .map(({ mark, ground, ratio }) => `${id}: ${mark} on ${ground} ${ratio.toFixed(2)}`),
        ),
      );
    });
    expect(weak).toEqual([]);
  });

  it("gives the browser bar, the installed app and the splash screens the page ground", () => {
    expect(THEMES.map(({ id, name, ground }) => [id, name, ground])).toEqual(
      themes.map(({ id, name }) => [id, name, colorsOf(id).bg]),
    );
    const manifest = JSON.parse(read("public/manifest.json"));
    expect([manifest.background_color, manifest.theme_color]).toEqual([color.bg, color.bg]);
    const [r, g, b] = [1, 3, 5].map((i) => `0x${color.bg.slice(i, i + 2)}`);
    expect(read("scripts/generate-splash-screens.mjs")).toContain(`r: ${r}, g: ${g}, b: ${b}`);
  });

  it("uses only token colors on the offline page", () => {
    const known = new Set(Object.values(color));
    expect(hexes(read("public/offline.html")).filter((hex) => !known.has(hex))).toEqual([]);
  });

  it("names no raw color or typeface anywhere in src/", () => {
    // What may write a color out, and why. Add to this list only with a reason.
    const allowed: Record<string, RegExp> = {
      // The browser bar's color is a meta tag; the test above holds these to the bg tokens.
      "src/features/display/themes.ts": /#[0-9a-f]{6}/g,
    };
    // The poster generator draws with colors it computes: that is its job.
    const skipped = /\.test\.tsx?$|\/poster\.ts$|^src\/fonts\.css$|\.gen\.ts$/;
    const rawColor =
      /#[0-9a-f]{6}(?:[0-9a-f]{2})?\b|#(?=\d*[a-f])[0-9a-f]{3,4}\b|["'`]#\d{3}\b|\b(?:rgba?|hsla?|oklch|oklab)\(/i;
    const rawFont = /fontFamily|font-family:\s*(?!\s|var\(|inherit)|\bfont-\[/;

    const files = (readdirSync("src", { recursive: true }) as string[])
      .map((name) => `src/${name.replaceAll("\\", "/")}`)
      .filter((path) => /\.(tsx?|css)$/.test(path) && !skipped.test(path));
    expect(files.length).toBeGreaterThan(50);

    const found = files.flatMap((path) => {
      const text = allowed[path] ? read(path).replace(allowed[path], "") : read(path);
      return text
        .split("\n")
        .flatMap((line, i) =>
          rawColor.test(line) || rawFont.test(line) ? [`${path}:${i + 1}: ${line.trim()}`] : [],
        );
    });
    expect(found).toEqual([]);
  });
});
