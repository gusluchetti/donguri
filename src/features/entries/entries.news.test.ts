import { describe, expect, it } from "vitest";
import { newsOf } from "./entries.news";

const seen = { seasons: 2, episodes: 20, volumes: 0, dates: 1 };

describe("newsOf", () => {
  it("names the biggest thing that arrived", () => {
    expect(newsOf(seen, { ...seen, seasons: 3, episodes: 30 })).toBe("New season");
    expect(newsOf(seen, { ...seen, episodes: 21 })).toBe("New episodes");
    expect(newsOf(seen, { ...seen, volumes: 1 })).toBe("New volume");
    expect(newsOf(seen, { ...seen, dates: 2 })).toBe("New date");
  });
  it("is nothing when nothing arrived, a count was put right, or the kind is not followed", () => {
    expect(newsOf(seen, seen)).toBeNull();
    expect(newsOf(seen, { ...seen, episodes: 18 })).toBeNull();
    expect(newsOf(null, seen)).toBeNull();
    expect(newsOf(seen, undefined)).toBeNull();
  });
});
