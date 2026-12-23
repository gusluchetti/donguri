import { describe, expect, it } from "vitest";
import { introOf } from "./summaries";

describe("the opening of an article", () => {
  it("keeps the first three sentences", () => {
    const text = "One is a 1999 film. Two follows it. Three ends it. Four is left out.";
    expect(introOf(text)).toBe("One is a 1999 film. Two follows it. Three ends it.");
  });

  it("does not end a sentence at an abbreviation or an initial", () => {
    const text =
      "Mr. & Mrs. Smith is a 2005 U.S. film by Doug Liman. It stars Brad Pitt. It was a hit. More.";
    expect(introOf(text)).toBe(
      "Mr. & Mrs. Smith is a 2005 U.S. film by Doug Liman. It stars Brad Pitt. It was a hit.",
    );
    expect(introOf("It is based on a book by J. R. R. Tolkien. Two. Three. Four.")).toBe(
      "It is based on a book by J. R. R. Tolkien. Two. Three.",
    );
    expect(introOf("Dr. Strangelove is a 1964 film. Two. Three. Four.")).toBe(
      "Dr. Strangelove is a 1964 film. Two. Three.",
    );
  });

  it("knows the abbreviations of Portuguese too", () => {
    const text =
      "Dona Flor é um livro sobre a Sra. Guimarães. Passa-se no séc. XX. Saiu no vol. 3. Fim.";
    expect(introOf(text)).toBe(
      "Dona Flor é um livro sobre a Sra. Guimarães. Passa-se no séc. XX. Saiu no vol. 3.",
    );
  });

  it("does not end a sentence inside brackets", () => {
    const text = "Go, Dog. Go! (bra: Vai, Cachorro. Vai!) é um livro. Dois. Três.";
    expect(introOf(text)).toBe("Go, Dog. Go! (bra: Vai, Cachorro. Vai!) é um livro. Dois.");
  });

  it("does not take a title's exclamation marks for sentence ends", () => {
    const text = "Tora! Tora! Tora! is a 1970 war film. Two. Three. Four.";
    expect(introOf(text)).toBe("Tora! Tora! Tora! is a 1970 war film. Two. Three.");
  });

  it("stops before the text grows past the limit", () => {
    const long = `Then ${"word ".repeat(60).trim()} ending.`;
    const intro = introOf(`First sentence here. ${long} ${long}`) as string;
    expect(intro).toBe(`First sentence here. ${long}`);
    expect(intro.length).toBeLessThanOrEqual(500);
  });

  it("cuts a first sentence that is too long at a word, and says so", () => {
    const intro = introOf(`${"word ".repeat(200).trim()}.`) as string;
    expect(intro.length).toBeLessThanOrEqual(501);
    expect(intro.endsWith("word…")).toBe(true);
  });

  it("removes the empty brackets Wikipedia's plain text leaves, and joins paragraphs", () => {
    expect(introOf("Amélie ( ; ) is a 2001 film.\n\nIt is set in Paris.")).toBe(
      "Amélie is a 2001 film. It is set in Paris.",
    );
  });

  it("has nothing to show for an empty introduction", () => {
    expect(introOf("")).toBeNull();
    expect(introOf("  \n ")).toBeNull();
    expect(introOf(undefined)).toBeNull();
  });
});
