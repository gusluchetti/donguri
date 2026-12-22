import { afterEach, expect, it, vi } from "vitest";
import { booksByIsbn } from "./openlibrary";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("gives the book's id before the edition's, and leaves out what is not known", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({
      "ISBN:9780441172719": {
        details: { key: "/books/OL1M", works: [{ key: "/works/OL893414W" }] },
      },
    }),
  );
  expect(await booksByIsbn(["9780441172719", "9780000000000"])).toEqual(
    new Map([["9780441172719", ["OL893414W", "OL1M"]]]),
  );
});

it("stops asking once it does not answer, and keeps what it had", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const fetch = vi.fn(async () => new Response("", { status: 503 }));
  vi.stubGlobal("fetch", fetch);
  expect((await booksByIsbn(Array.from({ length: 120 }, (_, i) => `${i}`))).size).toBe(0);
  expect(fetch).toHaveBeenCalledTimes(1);
});
