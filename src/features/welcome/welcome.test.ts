import { describe, expect, it } from "vitest";
import { WORK_TYPES } from "~/db/words";
import { inTurn, parseKinds, WELCOME_KINDS } from "./welcome";

describe("the welcome's kinds", () => {
  it("offers every kind the search page filters by, once", () => {
    expect(WELCOME_KINDS.map((kind) => kind.type).sort()).toEqual([...WORK_TYPES].sort());
  });

  it("reads the picked kinds from the address in its own order, and drops the rest", () => {
    expect(parseKinds("game,movie,nonsense")).toEqual(["movie", "game"]);
    expect(parseKinds(undefined)).toEqual([]);
  });
});

describe("inTurn", () => {
  it("takes one of each list in turn and stops at the most", () => {
    expect(inTurn([["a1", "a2", "a3"], ["b1"], ["c1", "c2"]], 5)).toEqual([
      "a1",
      "b1",
      "c1",
      "a2",
      "c2",
    ]);
  });
});
