import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getCodes, sparql } from "./api";
import { strings } from "./wikidata";

const WHOLE = '{"results":{"bindings":[{"item":{"value":"Q1"}}]}}';
const CUT = WHOLE.slice(0, 30);

/** Answer each request with the next of these bodies, all with status 200. */
function answers(...bodies: string[]) {
  const fetchMock = vi.fn(async () => new Response(bodies.shift()));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("sparql", () => {
  it("asks again when Wikidata cuts its answer short", async () => {
    const fetchMock = answers(CUT, CUT, WHOLE);
    const rows = expect(sparql("SELECT")).resolves.toEqual([{ item: "Q1" }]);
    await vi.runAllTimersAsync();
    await rows;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("gives up after its tries, and says why", async () => {
    const fetchMock = answers(CUT, CUT, CUT, WHOLE);
    const failed = expect(sparql("SELECT")).rejects.toThrow("Wikidata cut its answer short");
    await vi.runAllTimersAsync();
    await failed;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

describe("getCodes", () => {
  it("reads as the whole items would, preferred codes first", async () => {
    const row = (property: string, code: string, rank: string) => ({
      item: { value: "http://www.wikidata.org/entity/Q9288" },
      property: { value: `http://www.wikidata.org/prop/${property}` },
      code: { value: code },
      rank: { value: `http://wikiba.se/ontology#${rank}Rank` },
    });
    const bindings = [
      row("P218", "he", "Preferred"),
      row("P218", "iw", "Normal"),
      row("P220", "old", "Deprecated"),
    ].reverse();
    answers(JSON.stringify({ results: { bindings } }));
    const asked = getCodes(["Q9288"]);
    await vi.runAllTimersAsync();
    const [hebrew] = (await asked).entities;
    expect(hebrew.id).toBe("Q9288");
    expect(strings(hebrew, "P218")).toEqual(["he", "iw"]);
    expect(strings(hebrew, "P220")).toEqual([]);
    expect(hebrew.claims?.P220[0].rank).toBe("deprecated");
  });
});
