/**
 * What is new on a title since its owner last opened its page: a season, episodes, a volume, a
 * date that was not known. The catalog's counts then are kept on the entry (`entries.seen`)
 * and compared with today's; a count that went down was a correction, and is not news.
 */

/** What the catalog knows of a title that comes in parts. */
export interface Known {
  seasons: number;
  episodes: number;
  volumes: number;
  /** How many of its first and last day are filled in. */
  dates: number;
}

export type News = "New season" | "New episodes" | "New volume" | "New date";

export function newsOf(seen: Known | null, now: Known | undefined): News | null {
  if (!seen || !now) return null;
  if (now.seasons > seen.seasons) return "New season";
  if (now.episodes > seen.episodes) return "New episodes";
  if (now.volumes > seen.volumes) return "New volume";
  return now.dates > seen.dates ? "New date" : null;
}
