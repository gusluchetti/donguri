/**
 * The words the database keeps about titles and catalogs. Everything reads them from here: the
 * tables, the pages, the imports and the export. No imports, so a page can hold them too.
 */

/** How a title is tracked. Pages use it to decide what a log looks like; nobody is shown it. */
export const WORK_KINDS = ["movie", "tv", "game", "book", "comic", "album", "podcast"] as const;
export type WorkKind = (typeof WORK_KINDS)[number];

/**
 * What a title is to the people looking for it, in the order lists name them. The kind, except
 * that a series or a movie that is anime is anime, a comic that is manga is manga, and only that.
 */
export const WORK_TYPES = [
  "movie",
  "tv",
  "anime",
  "game",
  "book",
  "manga",
  "comic",
  "album",
  "podcast",
] as const;
export type WorkType = (typeof WORK_TYPES)[number];

/**
 * Where a title stands for its owner, the same four words for every kind: next (want to),
 * current (in the middle of it), complete (done with it, whether or not an ending was reached),
 * archive (set aside; kept, but out of the way).
 */
export const ENTRY_STATUSES = ["next", "current", "complete", "archive"] as const;
export type EntryStatus = (typeof ENTRY_STATUSES)[number];
/** The order statuses are listed in: what is under way first. */
export const STATUS_ORDER = [
  "current",
  "next",
  "complete",
  "archive",
] as const satisfies readonly EntryStatus[];

/** What an owner did with a title that its status cannot say, kept whatever the status is after. */
export const ENTRY_MARKS = [
  "story",
  "100%",
  "theater",
  "dub",
  "audiobook",
  "concert",
  "vinyl",
] as const;
export type EntryMark = (typeof ENTRY_MARKS)[number];
/** The marks each kind has. For a game, its story and all of it; for an album, its songs heard live. */
export const MARKS_OF: Partial<Record<WorkKind, readonly EntryMark[]>> = {
  movie: ["theater", "dub"],
  tv: ["dub"],
  game: ["story", "100%"],
  book: ["audiobook"],
  album: ["concert", "vinyl"],
};
