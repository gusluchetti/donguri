import { describe, expect, it } from "vitest";
import { MAX_REMOVAL_SHARE, planReconcile } from "./update";

const ids = (n: number, from = 1) => Array.from({ length: n }, (_, i) => `Q${from + i}`);

describe("planReconcile", () => {
  it("returns the stored works that are in no type list", () => {
    const stored = ids(1000);
    const listed = new Set([...ids(995), "Q5000"]);
    expect(planReconcile(stored, listed)).toEqual(["Q996", "Q997", "Q998", "Q999", "Q1000"]);
  });

  it("finds nothing to do when every stored work is still listed", () => {
    expect(planReconcile(ids(100), new Set(ids(300)))).toEqual([]);
  });

  it("refuses an answer far smaller than the catalog", () => {
    expect(() => planReconcile(ids(1000), new Set(ids(100)))).toThrow(/incomplete answer/);
    expect(() => planReconcile(ids(1000), new Set(ids(100)), { force: true })).toThrow(
      /incomplete answer/,
    );
  });

  it("refuses to remove an unusual share of the catalog unless forced", () => {
    const stored = ids(1000);
    const tooMany = 1000 * MAX_REMOVAL_SHARE + 1;
    const listed = new Set(stored.slice(tooMany));
    expect(() => planReconcile(stored, listed)).toThrow(/--force/);
    expect(planReconcile(stored, listed, { force: true }).length).toBe(tooMany);
  });

  it("has nothing to check in an empty catalog", () => {
    expect(planReconcile([], new Set())).toEqual([]);
  });
});
