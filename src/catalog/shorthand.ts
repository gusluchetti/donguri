/**
 * What people type instead of a title: "lotr", "gta", "cs", "got", "ff7", "mcu".
 *
 * Wikidata does not list these (checked: "LOTR" is on no film, "GTA" on no game), so they are
 * made here, from three sources:
 *   1. initials of the work's own title and of its parts around a colon or dash;
 *   2. the names and initials of the series, franchises and universes it belongs to;
 *   3. a short hand list for what neither produces.
 *
 * They are stored in `work_search` marked as shorthand: matched only when typed in full, and
 * never counted as an exact title, so the film "It" stays above "In Time".
 */
import { searchKey } from "~/lib/search";

const ARTICLES = new Set(["the", "a", "an"]);
const ROMAN: Record<string, string> = {
  ii: "2",
  iii: "3",
  iv: "4",
  v: "5",
  vi: "6",
  vii: "7",
  viii: "8",
  ix: "9",
  x: "10",
  xi: "11",
  xii: "12",
  xiii: "13",
  xiv: "14",
  xv: "15",
  xvi: "16",
};
const MAX_WORDS = 6;
const LATIN = /^[a-z0-9]+$/;
/** Where a title splits into a name and a subtitle. */
const PART_BREAK = /:| [-–—] /;

/** Shorthand by Wikidata id, for works and for collections (whose members inherit it). */
const BY_HAND: Record<string, string[]> = {
  Q18515944: ["ow"], // Overwatch
  Q73163646: ["ow2"], // Overwatch 2
  Q73398918: ["ow"], // Overwatch, the series
  Q99569678: ["ow"], // Overwatch, the franchise
};

/** A number as typed: the digits, and for a Roman numeral after the first word, both forms. */
function numeral(word: string, index: number): string[] | null {
  if (/^\d+$/.test(word)) return [word];
  if (index > 0 && ROMAN[word]) return [word, ROMAN[word]];
  return null;
}

/** Initials of a run of words; numbers stay whole ("final fantasy vii" gives ffvii and ff7). */
function initialsOf(words: string[]): string[] {
  if (words.length < 2 || words.length > MAX_WORDS) return [];
  let forms = [""];
  for (const [index, word] of words.entries()) {
    const pieces = numeral(word, index) ?? [word[0]];
    forms = forms.flatMap((form) => pieces.map((piece) => form + piece));
  }
  const last = numeral(words[words.length - 1], words.length - 1);
  // "gta v" and "gta 5": the initials of a name, then its number, the way sequels are typed.
  if (last && words.length > 2) {
    const name = words.slice(0, -1).map((word) => word[0]);
    forms.push(...last.map((piece) => `${name.join("")} ${piece}`));
  }
  return forms;
}

/** Every way a name is shortened to its initials. Empty for one word or a non-Latin script. */
export function initialisms(name: string): string[] {
  const words = searchKey(name).split(" ").filter(Boolean);
  if (words.length < 2 || !words.every((word) => LATIN.test(word))) return [];
  const forms = initialsOf(words);
  if (ARTICLES.has(words[0])) forms.push(...initialsOf(words.slice(1)));
  return [...new Set(forms)].filter((form) => form.length >= 2 && !/^[\d ]+$/.test(form));
}

/**
 * Extra titles that can be typed from the start like any other: the name before a colon as
 * initials, followed by the rest ("gta san andreas", "lotr the two towers").
 */
export function shortenedTitles(title: string): string[] {
  const [head, ...rest] = title.split(PART_BREAK);
  const tail = searchKey(rest.join(" "));
  if (!tail) return [];
  return initialisms(head)
    .filter((form) => !form.includes(" "))
    .map((form) => `${form} ${tail}`);
}

/**
 * Shorthand for one work: its own initials, and the names and initials of what it is part of.
 * `groups` are its collections: Wikidata id, then title first and aliases after it.
 */
export function shorthandFor(
  work: { wikidataId: string; title: string },
  groups: { wikidataId: string; names: string[] }[] = [],
): string[] {
  const [head, ...subtitles] = work.title.split(PART_BREAK);
  const terms = [
    ...initialisms(work.title),
    ...(subtitles.length > 0 ? initialisms(head) : []),
    // A subtitle's two initials say too little ("tt" for "The Two Towers"); three or more do.
    ...subtitles.flatMap(initialisms).filter((form) => form.length >= 3),
    ...(BY_HAND[work.wikidataId] ?? []),
  ];
  for (const group of groups) {
    terms.push(...(BY_HAND[group.wikidataId] ?? []));
    const [title, ...aliases] = group.names;
    const name = searchKey(title ?? "").slice(0, 200);
    if (name.length >= 2) terms.push(name);
    terms.push(...initialisms(title ?? ""));
    // Aliases come in every language; only the ones that are abbreviations already are kept
    // ("MCU", "LotR"), since initials of a translated name mean nothing to type.
    terms.push(...aliases.map(searchKey).filter((key) => /^[a-z0-9]{2,6}$/.test(key)));
  }
  return [...new Set(terms)];
}
