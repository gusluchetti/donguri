/** Normalize text for fuzzy search: strip accents, lowercase, remove punctuation. */
export function normalizeForSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\w\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Search key for catalog v2: the form both stored titles and typed queries are reduced to.
 * Unlike `normalizeForSearch` it keeps every script (that one drops anything non-ASCII, so
 * Japanese and Korean titles became empty strings).
 */
export function searchKey(text: string): string {
  return (
    text
      .normalize("NFKD")
      // Latin-style accents only; kana voicing marks are recomposed below, not stripped.
      .replace(/[\u0300-\u036f]/g, "")
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim()
  );
}
