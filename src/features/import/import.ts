/** Bringing a catalog in from elsewhere: what every source's file is turned into. */

import type { WorkKind } from "~/db/schema";
import type { StatusValue, Time, WatchedEpisodes } from "~/features/entries/entries.tracking";

export const IMPORT_SOURCES = [
  "myanimelist",
  "imdb",
  "letterboxd",
  "trakt",
  "goodreads",
  "storygraph",
  "steam",
  "spotify",
  "podcasts",
] as const;
export type ImportSource = (typeof IMPORT_SOURCES)[number];

/** One title as a file has it. A reader (import.files.ts) makes these and nothing else. */
export interface ImportRow {
  title: string;
  /** Who made it, for a kind whose titles are often alike: an author, an artist. */
  by?: string;
  year: number | null;
  /** The kinds it can be here. MyAnimeList lists manga and light novels together. */
  kinds: WorkKind[];
  /** Its ids, as `work_external_ids` names their sources, the surest first; or an "isbn". */
  ids: { source: string; value: string }[];
  status: StatusValue;
  rating: number | null;
  /** Each time through, oldest first, without its episodes. */
  times: Pick<Time, "done" | "startedOn" | "finishedOn" | "rating">[];
  /** Episodes watched or volumes read, where the file only counts them, and how many there are. */
  watched?: number;
  length?: number;
  /** The episodes watched, where the file names them. */
  episodes?: WatchedEpisodes;
  isFavorite?: boolean;
  note?: string;
  /** How long a game was played, and the last day something was done in it. */
  minutesPlayed?: number;
  lastOn?: string;
}

/** A title of the catalog a row may be. `season` when the row is one season of it. */
export interface Candidate {
  id: string;
  title: string;
  year: number | null;
  mediaType: string;
  animationOrigin: string | null;
  season: number | null;
}

/**
 * What a row was found to be: one candidate is a match when `sure`; otherwise the person picks
 * from them. None means the catalog does not have it.
 */
export interface Match {
  sure: boolean;
  candidates: Candidate[];
}

/** What of a row is sent to find its title: nothing of what the person did with it. */
export const toFind = (row: ImportRow): ImportRow => ({
  ...row,
  status: "planned",
  rating: null,
  times: [],
  episodes: undefined,
  note: undefined,
  minutesPlayed: undefined,
  lastOn: undefined,
});

/** The most times through one title that are kept: the latest. */
const MOST_TIMES = 100;

/** What of a row is sent to be written: its note only when notes are to be brought. */
export const toWrite = (row: ImportRow, notes: boolean): ImportRow => ({
  ...row,
  times: row.times.slice(-MOST_TIMES),
  note: notes ? row.note : undefined,
});

/** Rows sent to the server in one request. */
export const ROWS_A_REQUEST = 250;
/** More than this in one file is not somebody's catalog. */
export const MOST_ROWS = 20_000;

/**
 * Lists of about `size` rows, never parting rows of the same title: several can be the seasons
 * of one show, and are put together where they are written.
 */
export function inRequests<T extends { id: string }>(picks: T[], size = ROWS_A_REQUEST): T[][] {
  const byTitle = Map.groupBy(picks, (pick) => pick.id);
  const requests: T[][] = [];
  for (const rows of byTitle.values()) {
    const last = requests.at(-1);
    if (last && last.length + rows.length <= size) last.push(...rows);
    else requests.push([...rows]);
  }
  return requests;
}
