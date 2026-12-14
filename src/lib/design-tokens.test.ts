import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The design tokens are set in one place, design/tokens.css, which app.css imports. A few
 * static files cannot read a CSS variable and write a color out; these tests say which ones
 * to touch when a token changes.
 */
const read = (path: string) => readFileSync(path, "utf8");
const tokens: { color: { tokens: { name: string; value: { dark: string } }[] } } = JSON.parse(
  read("design/tokens.json"),
);
const color = Object.fromEntries(tokens.color.tokens.map((t) => [t.name, t.value.dark]));
const hexes = (text: string) => [...text.matchAll(/#[0-9a-f]{6}\b/gi)].map((m) => m[0]);

describe("design tokens", () => {
  it("has the same colors in tokens.css as in tokens.json", () => {
    const css = read("design/tokens.css");
    for (const [name, value] of Object.entries(color)) {
      expect(css).toContain(`--color-${name}: ${value};`);
    }
  });

  it("gives the browser bar, the installed app and the splash screens the page ground", () => {
    expect(read("src/routes/__root.tsx")).toContain(
      `<meta name="theme-color" content="${color.bg}" />`,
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
      // The browser bar's color is a meta tag; the test above holds it to the bg token.
      "src/routes/__root.tsx": /<meta name="theme-color" content="#[0-9a-f]{6}" \/>/,
      // The old rating color, computed. It goes when the rating knob is rebuilt on the grade tokens.
      "src/features/entries/entries.tracking.ts": /return `hsl\(.*`;/,
    };
    // The poster generator draws with colors it computes: that is its job.
    const skipped = /\.test\.tsx?$|\/poster(\.ts|-glyphs\.json)$|^src\/fonts\.css$|\.gen\.ts$/;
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
