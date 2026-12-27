/**
 * Sharing a profile: a small public card with a person's handle and four figures, at /u/<name>.
 * Nobody has one until they ask for it, and it is gone when they stop (issue 291).
 */
import type { YearFigures } from "~/features/stats/stats";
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

/** A shared year in review: whose it is, its figures, and its best rated titles. */
export type SharedYear = Pick<SharedCard, "name" | "handle"> &
  YearFigures & {
    year: number;
    best: {
      wikidataId: string;
      title: string;
      type: string;
      year: number | null;
      genre: string | null;
      posterUrl: string | null;
      rating: number | null;
    }[];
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
export const shareYearPath = (name: string, year: number) => `/u/${name}/${year}`;
export const shareYearPicturePath = (name: string, year: number) => `/u/${name}/${year}/card.png`;
/** The picture's address, of a card or of a year, or nothing for one that could not be either. */
export const SHARE_PICTURE_PATH = /^\/u\/([a-z0-9-]+)(?:\/(\d{4}))?\/card\.png$/;

/** The year people look back on: the one that just ended while it is January, else this one. */
export const yearToReview = (now: Date = new Date()) =>
  now.getUTCMonth() === 0 ? now.getUTCFullYear() - 1 : now.getUTCFullYear();
