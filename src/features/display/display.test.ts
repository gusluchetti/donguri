import { describe, expect, it } from "vitest";
import { DEFAULT_DISPLAY, displayCookieIn, parseDisplay, serializeDisplay } from "./display";

describe("display choices", () => {
  it("reads back what it wrote", () => {
    const display = {
      catalog: "table",
      search: "posters",
      preview: "hidden",
      episodes: "oldest",
      theme: "paper",
      sounds: "retro",
    } as const;
    expect(parseDisplay(serializeDisplay(display))).toEqual(display);
  });

  it("keeps the usual view for anything missing or unknown", () => {
    expect(parseDisplay(undefined)).toEqual(DEFAULT_DISPLAY);
    expect(
      parseDisplay(
        "catalog-grid.search-posters.other-table.preview-gone.theme-neon.sounds-toString",
      ),
    ).toEqual({
      catalog: "posters",
      search: "posters",
      preview: "shown",
      episodes: "newest",
      theme: "dark",
      sounds: "default",
    });
    // A cookie written before a choice existed still reads.
    expect(parseDisplay("catalog-table.search-table").preview).toBe("shown");
  });

  it("finds its cookie among the others", () => {
    expect(displayCookieIn("a=1; donguri-display=catalog-table.search-table; b=2")).toBe(
      "catalog-table.search-table",
    );
    expect(displayCookieIn("a=1")).toBeUndefined();
  });
});
