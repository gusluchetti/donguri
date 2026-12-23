import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sparql } from "./api";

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
