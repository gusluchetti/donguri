/**
 * Sharing a profile: a small public card with a person's handle and four figures, at /u/<name>.
 * Nobody has one until they ask for it, and it is gone when they stop (issue 291).
 */
import { m } from "~/paraglide/messages";

/** What a shared card shows, and all it shows of a catalog. */
export type SharedCard = {
  /** The name in the card's address. */
  name: string;
  /**
   * Their handle at Bluesky or GitHub. Null for someone who signs in with Google alone: that
   * handle is the start of their email address, and is nobody else's to see.
   */
  handle: string | null;
  /** The year they joined, or null for an account older than the record of it. */
  since: number | null;
  /** The genre most of their titles have, by its name. */
  topGenre: string | null;
  /** The title they were done with last. */
  latest: string | null;
  /** Done in `year`, the year the card was read in (UTC). */
  thisYear: number;
  year: number;
  /** For the two graphs the profile has: titles of each kind, and titles at each rating. */
  types: Record<string, number>;
  ratings: number[];
};

/** What a card is called: the handle, or words for a person whose handle is not shown. */
export const cardName = (card: Pick<SharedCard, "handle">) =>
  card.handle ? shortHandle(card.handle) : m.a_donguri_catalog();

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
