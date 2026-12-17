/**
 * Sharing a profile: a small public card with a person's handle and four figures, at /u/<name>.
 * Nobody has one until they ask for it, and it is gone when they stop (issue 291).
 */

/** What a shared card shows, and all it shows: no titles, nothing else of the catalog. */
export type SharedCard = {
  /** The name in the card's address. */
  name: string;
  handle: string;
  /** The year they joined, or null for an account older than the record of it. */
  since: number | null;
  titles: number;
  done: number;
  /** The mean of the ratings given, or null when nothing is rated. */
  average: number | null;
  /** Done in `year`, the year the card was read in (UTC). */
  thisYear: number;
  year: number;
};

/** A handle as its owner reads it: Bluesky's own ending is left off. */
export const shortHandle = (handle: string) => handle.replace(/\.bsky\.social$/, "");

/**
 * The name a handle gets in an address: lower-case letters, digits and hyphens. No dots, so no
 * server on the way takes the address for a file.
 */
export function shareNameFrom(handle: string): string {
  const name = shortHandle(handle.toLowerCase())
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return name || "someone";
}

export const sharePath = (name: string) => `/u/${name}`;
export const sharePicturePath = (name: string) => `/u/${name}/card.png`;
/** The picture's address, or nothing for an address that could not be a card's. */
export const SHARE_PICTURE_PATH = /^\/u\/([a-z0-9-]+)\/card\.png$/;
