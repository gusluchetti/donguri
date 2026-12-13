import { describe, expect, it } from "vitest";
import { posterArt, posterInitials } from "./poster-art";

describe("posterInitials", () => {
  it("takes one letter per word and drops a leading article", () => {
    expect(posterInitials("The Lord of the Rings")).toEqual(["L", "O", "T", "R"]);
    expect(posterInitials("Titanic")).toEqual(["T"]);
    expect(posterInitials("A")).toEqual(["A"]);
  });

  it("keeps numbers, and stops at six", () => {
    expect(posterInitials("Toy Story 3")).toEqual(["T", "S", "3"]);
    expect(posterInitials("2001: A Space Odyssey")).toEqual(["20", "A", "S", "O"]);
    expect(posterInitials("One Two Three Four Five Six Seven Eight")).toHaveLength(6);
  });

  it("handles other scripts and titles with no letters", () => {
    expect(posterInitials("千と千尋の神隠し")).toEqual(["千"]);
    expect(posterInitials("???")).toEqual(["?"]);
  });
});

describe("posterArt", () => {
  it("draws the same poster for the same title, whatever its case", () => {
    expect(posterArt("Titanic", 1997)).toEqual(posterArt("TITANIC", 1997));
    expect(posterArt("Titanic", 1997).background).not.toBe(posterArt("Avatar", 1997).background);
  });

  it("lays the initials out in rows that hold every letter", () => {
    for (const title of ["A", "A B", "A B C", "A B C D", "A B C D E", "A B C D E F"]) {
      const { rows } = posterArt(title.replace(/^A/, "X"));
      expect(rows.flat()).toHaveLength(title.split(" ").length);
    }
    expect(posterArt("The Lord of the Rings").rows).toEqual([
      ["L", "O"],
      ["T", "R"],
    ]);
  });

  it("is quieter for old titles than for new ones", () => {
    expect(posterArt("Metropolis", 1927).background).toContain(" 16% ");
    expect(posterArt("Metropolis", 1987).background).toContain(" 68% ");
  });
});
