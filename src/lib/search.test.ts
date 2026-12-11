import { describe, expect, it } from "vitest";
import { searchKey } from "./search";

describe("searchKey", () => {
  it("lowercases, strips accents and collapses punctuation", () => {
    expect(searchKey("Amélie")).toBe("amelie");
    expect(searchKey("WALL·E")).toBe("wall e");
    expect(searchKey("  Spider-Man:  No Way Home ")).toBe("spider man no way home");
    expect(searchKey("Se7en")).toBe("se7en");
  });

  it("keeps non-Latin scripts", () => {
    expect(searchKey("千と千尋の神隠し")).toBe("千と千尋の神隠し");
    expect(searchKey("기생충")).toBe("기생충");
    expect(searchKey("Брат 2")).toBe("брат 2");
  });

  it("keeps kana voicing marks and folds width variants", () => {
    expect(searchKey("ガンダム")).toBe("ガンダム");
    expect(searchKey("ｶﾞﾝﾀﾞﾑ")).toBe("ガンダム");
    expect(searchKey("ＡＫＩＲＡ")).toBe("akira");
  });

  it("returns an empty string for punctuation only", () => {
    expect(searchKey("…!?")).toBe("");
  });
});
