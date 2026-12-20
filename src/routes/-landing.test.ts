import { describe, expect, it } from "vitest";
import { kindsPerRow } from "./-landing";

describe("kindsPerRow", () => {
  it("never leaves one figure alone on the last row", () => {
    for (let count = 2; count <= 24; count++) {
      expect(count % kindsPerRow(count), `${count} kinds`).not.toBe(1);
    }
  });

  it("puts nine kinds three to a row", () => {
    expect(kindsPerRow(9)).toBe(3);
  });
});
