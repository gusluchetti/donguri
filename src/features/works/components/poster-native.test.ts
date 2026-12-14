import { describe, expect, it } from "vitest";
import { nativeLetters } from "./poster-native";

describe("nativeLetters", () => {
  it("sets kana and han one character at a time, in columns from the right", () => {
    const title = "千と千尋の神隠し";
    const parts = nativeLetters(title, 80, 120);
    expect(parts.map((part) => part.text).join("")).toBe(title);
    expect(parts.every((part) => part.centered)).toBe(true);
    const x = (transform: string) => Number(transform.match(/translate\(([\d.]+)/)?.[1]);
    // The first character is in the rightmost column.
    expect(x(parts[0].transform)).toBeGreaterThan(x(parts.at(-1)?.transform ?? ""));
  });

  it("lays the long-vowel mark along its column", () => {
    const [, mark] = nativeLetters("スー", 80, 120);
    const turn = Number(mark.transform.match(/rotate\((-?\d+)\)/)?.[1]);
    expect(turn).toBeGreaterThanOrEqual(84);
  });

  it("sets hangul on a grid, reading left to right", () => {
    const parts = nativeLetters("기생충", 80, 120);
    expect(parts.map((part) => part.text)).toEqual(["기", "생", "충"]);
  });

  it("sets Cyrillic in upper-case rows stretched across the sheet", () => {
    const parts = nativeLetters("Сталкер", 80, 120);
    expect(parts.map((part) => part.text).join("")).toBe("СТАЛКЕР");
    expect(parts.every((part) => !part.centered && part.textLength === 80 * 1.03)).toBe(true);
  });

  it("keeps Arabic words whole and leans a row as one piece", () => {
    const parts = nativeLetters("ألف ليلة وليلة", 80, 120);
    expect(parts.flatMap((part) => part.text.split(" "))).toEqual(["ألف", "ليلة", "وليلة"]);
    expect(parts.every((part) => part.rotate === undefined)).toBe(true);
  });

  it("returns nothing for an empty title", () => {
    expect(nativeLetters("", 80, 120)).toEqual([]);
  });
});
