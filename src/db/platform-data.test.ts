import { describe, expect, it } from "vitest";
import { CANONICAL_PLATFORMS, PLATFORM_MAPPINGS, platformRows } from "./platform-data";

describe("platform data", () => {
  const slugs = new Set(CANONICAL_PLATFORMS.map((p) => p.slug));

  it("maps each Wikidata id once, to a platform that exists", () => {
    const ids = PLATFORM_MAPPINGS.map((m) => m.wikidataId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const mapping of PLATFORM_MAPPINGS) expect(slugs.has(mapping.canonicalSlug)).toBe(true);
  });

  it("gives every platform a family that exists", () => {
    for (const platform of CANONICAL_PLATFORMS) {
      if (platform.parentSlug) expect(slugs.has(platform.parentSlug)).toBe(true);
    }
  });

  it("presents slugs as rows under their family, skipping unknown ones", () => {
    expect(platformRows(["ps5", "windows", "nope"])).toEqual([
      {
        id: "ps5",
        slug: "ps5",
        name: "PS5",
        parentId: "playstation",
        sortOrder: 0,
        parentName: "PlayStation",
      },
      {
        id: "windows",
        slug: "windows",
        name: "Windows",
        parentId: "pc",
        sortOrder: 0,
        parentName: "PC",
      },
    ]);
  });
});
