import { describe, expect, it } from "vitest";
import type { EntryStatus } from "~/db/words";
import { nextStep, STARTED } from "./next-step";

const entry = (status: EntryStatus, rating: number | null = null) => ({ status, rating });

describe("nextStep", () => {
  it("asks for a first rating, then for something current, then nothing", () => {
    const done = entry("done");
    expect(nextStep([entry("next"), done])).toEqual({ rate: done });
    expect(nextStep([entry("done", 80), done])).toBe("current");
    expect(nextStep([entry("done", 80), entry("current")])).toBeNull();
  });

  it("does not ask to rate what is not done", () => {
    expect(nextStep([entry("next")])).toBe("current");
    expect(nextStep([entry("current")])).toBeNull();
  });

  it("says nothing to an empty catalog, which has its own page, nor to one under way", () => {
    expect(nextStep([])).toBeNull();
    expect(nextStep(Array.from({ length: STARTED }, () => entry("done")))).toBeNull();
  });
});
