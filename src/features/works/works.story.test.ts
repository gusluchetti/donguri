import { describe, expect, it } from "vitest";
import { storyIds, storyOrder } from "./works.story";

const NEW_HOPE = "Q17738";
const PHANTOM_MENACE = "Q165713";
const ROGUE_ONE = "Q19590955";
const works = (...ids: string[]) => ids.map((wikidataId) => ({ wikidataId }));

describe("storyOrder", () => {
  it("puts what a collection has of a story in the story's order, and leaves out the rest", () => {
    expect(storyOrder(works(NEW_HOPE, "Q1", PHANTOM_MENACE, ROGUE_ONE))).toEqual(
      works(PHANTOM_MENACE, ROGUE_ONE, NEW_HOPE),
    );
  });

  it("is null for a collection with no known story, or one title of it", () => {
    expect(storyOrder(works("Q1", "Q2", "Q3"))).toBeNull();
    expect(storyOrder(works(NEW_HOPE, "Q2"))).toBeNull();
    expect(storyOrder([])).toBeNull();
  });

  it("lists no title twice, in one story or in two", () => {
    const all = storyIds.flat();
    expect(new Set(all).size).toBe(all.length);
    expect(all.every((id) => /^Q\d+$/.test(id))).toBe(true);
  });
});
