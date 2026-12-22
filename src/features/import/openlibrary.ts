/**
 * Open Library (openlibrary.org), asked which book an ISBN is an edition of: a file from
 * Goodreads or StoryGraph names editions, and the catalog holds books. This file is all that
 * knows of it. Without an answer books are found by title and author. How to take it out is in
 * docs/outside-services.md.
 */
import * as z from "zod/mini";
import { USER_AGENT } from "~/catalog/api";

const answer = z.record(
  z.string(),
  z.object({
    details: z.object({
      key: z.string(),
      works: z.optional(z.array(z.object({ key: z.string() }))),
    }),
  }),
);
const AT_ONCE = 50;
const lastPart = (key: string) => key.split("/").at(-1) ?? key;

/** ISBN -> its Open Library ids, the book's before the edition's. Those not known are left out. */
export async function booksByIsbn(isbns: readonly string[]): Promise<Map<string, string[]>> {
  const books = new Map<string, string[]>();
  for (let at = 0; at < isbns.length; at += AT_ONCE) {
    const keys = isbns.slice(at, at + AT_ONCE).map((isbn) => `ISBN:${isbn}`);
    const query = new URLSearchParams({ bibkeys: keys.join(), jscmd: "details", format: "json" });
    try {
      const response = await fetch(`https://openlibrary.org/api/books?${query}`, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error(`Open Library answered ${response.status}`);
      for (const [key, { details }] of Object.entries(answer.parse(await response.json()))) {
        const ids = [...(details.works ?? []).map((work) => work.key), details.key];
        books.set(key.replace("ISBN:", ""), ids.map(lastPart));
      }
    } catch (error) {
      // Not worth failing an import for, nor asking again now: the rest go by title and author.
      console.error("[import] Open Library:", error);
      break;
    }
  }
  return books;
}
