import { describe, expect, it } from "vitest";
import { movedTo } from "./moved";

describe("addresses the site used to have", () => {
  it("sends both old title addresses to the title page", () => {
    expect(movedTo("/catalog/Q83495")).toBe("/title/Q83495");
    expect(movedTo("/media/Q83495")).toBe("/title/Q83495");
  });

  it("sends the old search address to search", () => {
    expect(movedTo("/catalog")).toBe("/search");
    expect(movedTo("/catalog/")).toBe("/search");
  });

  it("leaves current addresses alone", () => {
    for (const path of ["/", "/search", "/title/Q83495", "/collection/Q1", "/catalogs"]) {
      expect(movedTo(path)).toBeNull();
    }
  });
});
