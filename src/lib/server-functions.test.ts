import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Pages import these files for their server functions, whose bodies are taken out for the
 * browser along with the imports only they used. A plain function exported beside them stays,
 * and so do its imports: one brought the database client and Bluesky's server library into
 * every page of the dev site, 20 MB of it.
 */
describe("files of server functions", () => {
  const files = globSync("src/**/*.functions.ts");

  it("are found", () => expect(files.length).toBeGreaterThan(5));

  it.each(files)("%s exports server functions, types and constants, nothing else", (file) => {
    const exported = readFileSync(file, "utf8").match(/^export .*/gm) ?? [];
    const other = exported.filter(
      (line) => !/^export (type|interface) |^export const \w+ = (createServerFn\(|["[])/.test(line),
    );
    expect(other).toEqual([]);
  });
});
