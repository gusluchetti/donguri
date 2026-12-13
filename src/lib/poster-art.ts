/**
 * A stand-in poster drawn from what is known about a title: five colors and where they pool,
 * and its initials laid out in rows that fill the frame. The same title always gets the same
 * poster; nothing is stored.
 */

export type PosterArt = {
  /** CSS `background` value: soft pools of color over a two-color base. */
  background: string;
  /** Initials, row by row. Every row is as tall as the others and as wide as the poster. */
  rows: string[][];
};

const ARTICLES = new Set(["the", "a", "an"]);
const MAX_LETTERS = 6;
/** How many letters sit in each row, by how many letters there are. */
const ROWS: Record<number, number[]> = {
  1: [1],
  2: [1, 1],
  3: [1, 2],
  4: [2, 2],
  5: [2, 3],
  6: [3, 3],
};

/** FNV-1a: small, even, and the same on server and browser. */
function hash(text: string): number {
  let h = 0x81_1c_9d_c5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01_00_01_93);
  }
  return h >>> 0;
}

/** A repeatable stream of numbers in [0, 1) from one seed (mulberry32). */
function stream(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d_2b_79_f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** One letter or number per word, without a leading article; a one-word title gives one letter. */
export function posterInitials(title: string): string[] {
  const words = title.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const kept = words.length > 1 && ARTICLES.has(words[0].toLowerCase()) ? words.slice(1) : words;
  const letters = kept.map((word) =>
    /^\p{N}+$/u.test(word) ? word.slice(0, 2) : [...word][0].toUpperCase(),
  );
  return letters.length > 0 ? letters.slice(0, MAX_LETTERS) : ["?"];
}

function intoRows(letters: string[]): string[][] {
  const rows: string[][] = [];
  let at = 0;
  for (const size of ROWS[letters.length]) {
    rows.push(letters.slice(at, at + size));
    at += size;
  }
  return rows;
}

/** Older titles are quieter: a film from 1931 is close to sepia, one from 1987 is loud. */
function saturation(year: number | null): number {
  if (year == null) return 50;
  if (year < 1950) return 16;
  if (year < 1970) return 36;
  if (year < 2000) return 68;
  return 56;
}

export function posterArt(title: string, year?: number | null): PosterArt {
  // The title alone picks the colors, so a title looks the same wherever it is shown.
  const next = stream(hash(title.toLowerCase()));
  const hue = Math.floor(next() * 360);
  const sat = saturation(year ?? null);
  // Neighbours of one hue, plus its opposite as the accent that keeps it from going flat.
  const hues = [hue, hue + 28, hue - 36, hue + 62, hue + 180];
  const color = (i: number, light: number) =>
    `hsl(${((hues[i] % 360) + 360) % 360} ${sat}% ${light}%)`;

  const pools = [1, 2, 3, 4].map((i) => {
    const x = Math.round(next() * 100);
    const y = Math.round(next() * 100);
    const reach = 55 + Math.round(next() * 35);
    return `radial-gradient(circle at ${x}% ${y}%, ${color(i, 38 + Math.round(next() * 24))} 0%, transparent ${reach}%)`;
  });
  const angle = Math.round(next() * 360);
  const base = `linear-gradient(${angle}deg, ${color(0, 30)}, ${color(2, 46)})`;

  return { background: [...pools, base].join(", "), rows: intoRows(posterInitials(title)) };
}
