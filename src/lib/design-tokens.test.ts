import { readFileSync } from "node:fs";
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

  it("names no raw color in the stylesheet", () => {
    const css = read("src/app.css");
    expect(hexes(css)).toEqual([]);
    expect(css).not.toMatch(/\b(rgba?|hsla?)\(/);
  });
});
