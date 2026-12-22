import { FILTER_TYPES, type FilterType } from "~/features/works/works.view";

/** How many titles the welcome offers at a time, and the most it takes in one go. */
export const OFFERED = 12;
export const MOST_PICKS = 48;

/** The kinds in the order the welcome shows them, each with a well-known title for its poster. */
export const WELCOME_KINDS: readonly {
  type: FilterType;
  poster: { title: string; year: number; genre: string };
}[] = [
  {
    type: "movie",
    poster: { title: "The Godfather", year: 1972, genre: "crime drama" },
  },
  {
    type: "tv_series",
    poster: { title: "Breaking Bad", year: 2008, genre: "crime drama" },
  },
  {
    type: "anime",
    poster: { title: "Spirited Away", year: 2001, genre: "fantasy adventure" },
  },
  { type: "manga", poster: { title: "One Piece", year: 1997, genre: "adventure" } },
  { type: "book", poster: { title: "Dune", year: 1965, genre: "sci-fi" } },
  { type: "comic", poster: { title: "Watchmen", year: 1986, genre: "drama" } },
  { type: "album", poster: { title: "Kind of Blue", year: 1959, genre: "music" } },
  { type: "podcast", poster: { title: "Serial", year: 2014, genre: "crime" } },
  { type: "game", poster: { title: "Minecraft", year: 2011, genre: "adventure" } },
];

/** The kinds named in the address, in the welcome's order; anything else in it is dropped. */
export function parseKinds(value: string | undefined): FilterType[] {
  const named = new Set((value ?? "").split(","));
  return WELCOME_KINDS.map((kind) => kind.type).filter(
    (type) => named.has(type) && (FILTER_TYPES as readonly string[]).includes(type),
  );
}

/**
 * One list from several, a title of each kind in turn, so the first row has every picked kind
 * in it. Stops at `most`.
 */
export function inTurn<T>(lists: T[][], most: number): T[] {
  const out: T[] = [];
  for (let i = 0; out.length < most && lists.some((list) => i < list.length); i++) {
    for (const list of lists) {
      if (i < list.length && out.length < most) out.push(list[i]);
    }
  }
  return out;
}
