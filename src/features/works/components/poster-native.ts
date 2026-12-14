/**
 * The letters of a poster whose title has no Latin letters: set in the title's own script and
 * direction, as live text (design/README.md, "Posters"). The app's own face has no such
 * letters, so the browser draws them with whatever the reader's system has for the script. Ported from design/reference/poster/draw.js; the numbers are the design.
 */
import { hash } from "./poster";

/** One `<text>` of a poster, in the poster's own units. */
export type NativeText = {
  text: string;
  size: number;
  transform: string;
  /** Set around its own middle (one character), or from `x` across `textLength` (a row). */
  centered: boolean;
  x?: number;
  textLength?: number;
  /** Degrees each letter leans, one per letter. */
  rotate?: string;
};

const HAN_KANA = /[぀-ヿ㐀-鿿]/;
const HANGUL = /[가-힯]/;
const RIGHT_TO_LEFT = /[֐-ࣿיִ-﷿ﹰ-ﻼ]/;
/** The long-vowel mark and dashes, which lie along a column. */
const ALONG_COLUMN = /[ー〜～—―]/;

/** `n` items in `k` groups as even as they can be, larger groups first. */
function split(n: number, k: number): number[] {
  const out: number[] = [];
  let left = n;
  for (let i = 0; i < k; i++) {
    const size = Math.ceil(left / (k - i));
    out.push(size);
    left -= size;
  }
  return out;
}

const lean = (title: string, at: number | string) => (hash(`${title}~${at}`) % 13) - 6;

function character(
  text: string,
  size: number,
  cx: number,
  cy: number,
  turn: number,
  sx: number,
  sy: number,
): NativeText {
  return {
    text,
    size: size * 1.07,
    centered: true,
    transform: `translate(${cx.toFixed(1)} ${cy.toFixed(1)}) rotate(${turn}) scale(${sx.toFixed(3)} ${sy.toFixed(3)})`,
  };
}

/** Kana and han, the traditional way: columns read top to bottom, the first on the right. */
function columns(title: string, W: number, H: number): NativeText[] {
  const chars = Array.from(title.replace(/\s+/g, ""));
  let best: { cols: number[]; sx: number; cost: number } | null = null;
  for (let c = 1; c <= Math.min(chars.length, 6); c++) {
    const cols = split(chars.length, c);
    const sum = cols.reduce((total, n) => total + H / n, 0);
    const cost = Math.abs(Math.log(W / sum / 0.95));
    if (!best || cost < best.cost) best = { cols, sx: W / sum, cost };
  }
  if (!best) return [];
  const out: NativeText[] = [];
  let x = W;
  let k = 0;
  for (const n of best.cols) {
    const size = H / n;
    const width = size * best.sx;
    for (let i = 0; i < n; i++, k++) {
      const turn = lean(title, k) + (ALONG_COLUMN.test(chars[k]) ? 90 : 0);
      out.push(character(chars[k], size, x - width / 2, (i + 0.5) * size, turn, best.sx, 1));
    }
    x -= width;
  }
  return out;
}

/** Hangul: rows read left to right, the characters on a grid. */
function grid(title: string, W: number, H: number): NativeText[] {
  const chars = Array.from(title.replace(/\s+/g, ""));
  let best: { rows: number[]; sy: number; cost: number } | null = null;
  for (let r = 1; r <= Math.min(chars.length, 8); r++) {
    const rows = split(chars.length, r);
    const sum = rows.reduce((total, n) => total + W / n, 0);
    const cost = Math.abs(Math.log(H / sum / 1.1));
    if (!best || cost < best.cost) best = { rows, sy: H / sum, cost };
  }
  if (!best) return [];
  const out: NativeText[] = [];
  let y = 0;
  let k = 0;
  for (const n of best.rows) {
    const size = W / n;
    const height = size * best.sy;
    for (let i = 0; i < n; i++, k++) {
      out.push(
        character(chars[k], size, (i + 0.5) * size, y + height / 2, lean(title, k), 1, best.sy),
      );
    }
    y += height;
  }
  return out;
}

/**
 * Scripts written in words: rows stretched to the edges. Left-to-right ones (Cyrillic, Greek)
 * go upper case and may break inside a word, as the Latin layout does. Right-to-left ones
 * (Arabic, Hebrew) keep their words whole, because Arabic letters join: the browser orders
 * each row, and the row leans as one piece.
 */
function rows(title: string, W: number, H: number, rtl: boolean): NativeText[] {
  const words = (rtl ? title : title.toUpperCase()).split(/\s+/).filter(Boolean);
  const text = words.join(" ");
  const letters = words.join("");
  let best: { lines: string[]; cost: number } | null = null;
  const consider = (lines: string[], penalty: number) => {
    const rowHeight = H / lines.length;
    let cost = penalty;
    for (const line of lines) {
      cost += Math.abs(Math.log(W / (line.length * 0.62 * rowHeight * 1.36))) / lines.length;
    }
    if (!best || cost < best.cost) best = { lines, cost };
  };
  for (let r = 1; r <= 6; r++) {
    if (r <= words.length) {
      const lines: string[] = [];
      let current = "";
      for (const word of words) {
        if (
          current &&
          lines.length < r - 1 &&
          current.length + 1 + word.length > (text.length / r) * 1.15
        ) {
          lines.push(current);
          current = word;
        } else current = current ? `${current} ${word}` : word;
      }
      lines.push(current);
      consider(lines, 0);
    }
    if (!rtl && r <= letters.length) {
      let at = 0;
      consider(
        split(letters.length, r).map((n) => {
          at += n;
          return letters.slice(at - n, at);
        }),
        0.2,
      );
    }
  }
  const lines = (best as { lines: string[] } | null)?.lines ?? [];
  const rowHeight = H / lines.length;
  return lines.map((line, i) => {
    // A row whose letters would be squeezed past 60% is set smaller, stretched tall by at
    // most 1.7, and centered in what is left.
    const size = Math.min(rowHeight * 1.36, (W * 1.03) / (line.length * 0.62 * 0.6));
    const tall = Math.min(1.7, (rowHeight * 1.36) / size);
    const slack = (rowHeight * 1.36 - size * tall) * 0.36;
    const turn = rtl
      ? ` rotate(${(hash(`${title}~${i}`) % 5) - 2} ${W / 2} ${((-rowHeight * 0.4) / tall).toFixed(1)})`
      : "";
    return {
      text: line,
      size,
      centered: false,
      transform: `translate(0 ${((i + 1) * rowHeight - rowHeight * 0.05 - slack).toFixed(1)}) scale(1 ${tall.toFixed(3)})${turn}`,
      x: -0.015 * W,
      textLength: W * 1.03,
      rotate: rtl
        ? undefined
        : Array.from(line, (_, j) => (hash(`${title}~${i}~${j}`) % 9) - 4).join(" "),
    };
  });
}

export function nativeLetters(title: string, W: number, H: number): NativeText[] {
  if (HAN_KANA.test(title)) return columns(title, W, H);
  if (HANGUL.test(title)) return grid(title, W, H);
  return rows(title, W, H, RIGHT_TO_LEFT.test(title));
}
