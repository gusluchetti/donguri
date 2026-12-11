import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import entitiesJson from "./fixtures/entities.json";
import type { WikidataEntity } from "./wikidata";

// The stages read DATA_DIR when first imported, so it is set before they load.
const dir = vi.hoisted(() => {
  const { mkdtempSync } = require("node:fs") as typeof import("node:fs");
  const { tmpdir } = require("node:os") as typeof import("node:os");
  const { join } = require("node:path") as typeof import("node:path");
  const made = mkdtempSync(join(tmpdir(), "donguri-dump-"));
  process.env.DATA_DIR = made;
  return made;
});

const { dumpEntities, parseDumpLine } = await import("./dump");
const { acceptedTypes } = await import("./stages");
const { Ingest } = await import("./ingest");
const { paths, readJsonl } = await import("./files");

const fixtures = Object.values(entitiesJson as unknown as Record<string, WikidataEntity>);
const film = fixtures.find((e) => e.id === "Q155653") as WikidataEntity; // Spirited Away
const types = new Set(acceptedTypes());

/** A dump is a JSON array with one entity per line. */
function writeDump(entities: unknown[]): string {
  const body = `[\n${entities.map((e) => JSON.stringify(e)).join(",\n")}\n]\n`;
  const file = join(mkdtempSync(join(tmpdir(), "donguri-dumpfile-")), "dump.json.gz");
  writeFileSync(file, gzipSync(body));
  return file;
}

const person = {
  id: "Q55400",
  type: "item",
  labels: { en: { language: "en", value: "Hayao Miyazaki" } },
  claims: {
    P31: [claim("Q5")],
    // Mentions a film type without being one: grep lets it through, the P31 check does not.
    P106: [claim("Q11424")],
  },
};
function claim(id: string) {
  return {
    rank: "normal",
    mainsnak: { snaktype: "value", datavalue: { type: "wikibase-entityid", value: { id } } },
  };
}

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("parseDumpLine", () => {
  it("reads an entity line with or without its trailing comma", () => {
    expect(parseDumpLine(`${JSON.stringify(film)},`, types)?.id).toBe("Q155653");
    expect(parseDumpLine(JSON.stringify(film), types)?.id).toBe("Q155653");
  });

  it("ignores the array brackets", () => {
    expect(parseDumpLine("[", types)).toBeNull();
    expect(parseDumpLine("]", types)).toBeNull();
  });

  it("drops an entity that only mentions an accepted type", () => {
    expect(parseDumpLine(JSON.stringify(person), types)).toBeNull();
  });
});

describe("dumpEntities", () => {
  it("streams a compressed dump and yields only entities of an accepted type", async () => {
    const noise = Array.from({ length: 200 }, (_, i) => ({
      id: `Q9${i}`,
      type: "item",
      claims: { P31: [claim("Q5")] },
    }));
    const file = writeDump([...noise, person, ...fixtures]);
    const progress = { matched: 0, bytes: 0 };
    const ids: string[] = [];
    for await (const entity of dumpEntities(file, types, progress)) ids.push(entity.id);

    const expected = fixtures
      .filter((e) =>
        (e.claims?.P31 ?? []).some((c) => {
          const dv = c.mainsnak.datavalue;
          return dv?.type === "wikibase-entityid" && types.has(dv.value.id);
        }),
      )
      .map((e) => e.id);
    expect(expected.length).toBeGreaterThan(3);
    expect(ids.sort()).toEqual(expected.sort());
    // grep discarded the noise before any JSON was parsed.
    expect(progress.matched).toBeLessThan(fixtures.length + 2);
    expect(progress.bytes).toBeGreaterThan(0);
  });

  it("can be stopped early", async () => {
    const file = writeDump(fixtures);
    let seen = 0;
    for await (const _ of dumpEntities(file, types)) {
      if (++seen === 2) break;
    }
    expect(seen).toBe(2);
  });
});

describe("Ingest", () => {
  const lookups: string[][] = [];
  const lookup = async (ids: string[]) => {
    lookups.push(ids);
    return {
      entities: ids.map((id) => ({
        id,
        type: "item",
        claims: {
          P297: [
            {
              rank: "normal",
              mainsnak: { snaktype: "value", datavalue: { type: "string", value: "jp" } },
            },
          ],
          P218: [
            {
              rank: "normal",
              mainsnak: { snaktype: "value", datavalue: { type: "string", value: "ja" } },
            },
          ],
        },
      })) as unknown as WikidataEntity[],
      redirects: {},
      missing: [],
    };
  };

  beforeAll(() => {
    lookups.length = 0;
  });

  it("slims entities, resolves each reference once, and resumes without duplicates", async () => {
    const first = await Ingest.open({ lookup });
    expect((await first.add([film])).length).toBe(1);
    expect((await first.add([film])).length).toBe(0);
    first.close();
    const asked = lookups.flat();
    expect(new Set(asked).size).toBe(asked.length);

    const [stored] = readJsonl<WikidataEntity>(paths.entities);
    expect(stored.id).toBe("Q155653");
    // References and qualifiers are gone; the Japanese label is kept.
    expect(JSON.stringify(stored)).not.toContain("references");
    expect(stored.labels?.ja).toBeDefined();
    expect(stored.labels?.sv).toBeUndefined();

    const before = lookups.length;
    const resumed = await Ingest.open({ resume: true, lookup });
    expect(resumed.written.has("Q155653")).toBe(true);
    const other = fixtures.find((e) => e.id === "Q25188") as WikidataEntity;
    expect((await resumed.add([film, other])).map((e) => e.id)).toEqual(["Q25188"]);
    resumed.close();
    expect(readJsonl<WikidataEntity>(paths.entities).map((e) => e.id)).toEqual([
      "Q155653",
      "Q25188",
    ]);
    // Codes saved by the first run are not asked for again.
    const again = lookups.slice(before).flat();
    expect(again.some((id) => asked.includes(id))).toBe(false);
  });
});
