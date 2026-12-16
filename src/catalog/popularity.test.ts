import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { afterAll, describe, expect, it } from "vitest";
import { WORK_KINDS } from "~/db/schema";
import { readViews, SIGNALS, searchRank } from "./popularity";

const dir = mkdtempSync(join(tmpdir(), "qrank-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function qrankFile(name: string, text: string): string {
  const path = join(dir, name);
  writeFileSync(path, gzipSync(text));
  return path;
}

describe("popularity", () => {
  it("gives every kind shares that add up to 1", () => {
    for (const kind of WORK_KINDS) {
      const total = Object.values(SIGNALS).reduce((sum, signal) => sum + signal.share[kind], 0);
      expect(total).toBeCloseTo(1, 9);
    }
  });

  it("stores a score for search as a whole number, an unscored work last", () => {
    expect(searchRank(1)).toBe(1_000_000_000);
    expect(searchRank(0.999_997_1)).toBe(999_997_100);
    expect(searchRank(null)).toBe(0);
    // Neighbors in a kind of a million works stay apart.
    expect(searchRank(1 - 1e-6)).toBeLessThan(searchRank(1));
  });

  it("reads the views of the wanted items and counts every item in the file", async () => {
    const path = qrankFile("good.csv.gz", "Entity,QRank\nQ1,500\nQ2,40\nQ3,7\nQ4,0\nQ5,many\n");
    const { views, items } = await readViews(path, new Set(["Q1", "Q3", "Q4", "Q5", "Q9"]));
    expect(items).toBe(5);
    expect([...views]).toEqual([
      ["Q1", 500],
      ["Q3", 7],
    ]);
  });

  it("refuses a file that is not a QRank file", async () => {
    const path = qrankFile("other.csv.gz", "<html>Not found</html>\n");
    await expect(readViews(path, new Set(["Q1"]))).rejects.toThrow("not a QRank file");
  });
});
