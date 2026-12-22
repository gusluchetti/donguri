/** Genres as a page says them, in the reader's language. The names are in catalog/genre-names.ts. */
import { GENRE_NAMES } from "~/catalog/genre-names";
import type { WorkKind } from "~/db/schema";
import { getLocale } from "~/paraglide/runtime";

const LETTERS: Record<WorkKind, string> = {
  movie: "m",
  tv: "t",
  game: "g",
  book: "b",
  manga: "n",
  comic: "c",
  album: "a",
  podcast: "p",
};

export const genreName = (slug: string): string =>
  GENRE_NAMES[slug]?.[getLocale() === "pt" ? 2 : 0] ?? slug;

/** Stored slugs as the chips a page draws. */
export function genreRows(slugs: readonly string[]): { id: string; name: string }[] {
  return slugs.flatMap((slug) => (GENRE_NAMES[slug] ? [{ id: slug, name: genreName(slug) }] : []));
}

/** The genres found in one of these kinds (in any, with none given), by name. */
export function genresOfKinds(kinds: readonly WorkKind[]): { id: string; name: string }[] {
  const letters = kinds.map((kind) => LETTERS[kind]);
  const slugs = Object.keys(GENRE_NAMES).filter(
    (slug) => !letters.length || letters.some((letter) => GENRE_NAMES[slug][1].includes(letter)),
  );
  return genreRows(slugs).sort((a, b) => a.name.localeCompare(b.name));
}
