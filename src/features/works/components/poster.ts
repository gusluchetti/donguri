/**
 * The drawn poster a title wears until the catalog has images (design/README.md, "Posters"):
 * its whole title, punctuation and all, in heavy letters on a ground tinted with the color of its kind, and one
 * halftone screen in two colors, quiet over the ground and running the other way inside the
 * letters. Genre moves the hue, age fades it. Everything is a pure function of the inputs;
 * nothing is stored.
 *
 * Ported from design/reference/poster; the numbers are the design.
 */
import glyphData from "./poster-glyphs.json";

/** One glyph: width, height, and its outline with the top-left corner at 0,0. */
type Glyph = [number, number, string];
type GlyphSet = Record<string, Glyph>;
/**
 * A glyph cut ready to place: its size, its points, and the text of its outline between one
 * point and the next. Placing a letter is then arithmetic on the points and nothing else.
 */
type Cut = { w: number; h: number; xs: number[]; ys: number[]; between: string[] };
function cut([width, height, outline]: Glyph, k: number): Cut {
  const xs: number[] = [];
  const ys: number[] = [];
  const between: string[] = [];
  let last = 0;
  for (const point of outline.matchAll(/(-?\d+) (-?\d+)/g)) {
    between.push(outline.slice(last, point.index));
    xs.push(Math.round(Number(point[1]) * k));
    ys.push(Number(point[2]));
    last = point.index + point[0].length;
  }
  between.push(outline.slice(last));
  return { w: Math.round(width * k), h: height, xs, ys, between };
}
/**
 * Big Shoulders Display Black. The face has one width; a narrow or a wide row sets in it
 * squeezed or stretched sideways. Four widths, narrowest first.
 */
const GLYPH_SETS = [0.72, 0.86, 1, 1.2].map((k) => {
  const set: Record<string, Cut> = {};
  for (const [letter, glyph] of Object.entries(glyphData.m2 as unknown as GlyphSet)) {
    set[letter] = cut(glyph, k);
  }
  return set;
});
/** One decimal is a tenth of a pixel: finer than a poster is ever drawn. */
const tenth = (v: number) => Math.round(v * 10) / 10;

/** Per genre: hue offset (-1..1), chroma multiplier, lightness offset, hue of the dot ink. */
const GENRE: Record<string, [number, number, number, number]> = {
  comedy: [0.8, 1.15, 0.02, 95],
  family: [0.5, 1.1, 0.03, 135],
  sandbox: [0.3, 1, 0.01, 150],
  adventure: [0.6, 1.1, 0, 70],
  western: [-0.4, 0.85, -0.01, 55],
  drama: [-0.3, 0.8, -0.01, 255],
  romance: [-0.7, 1.05, 0.02, 5],
  fantasy: [-1, 1, -0.01, 305],
  "sci-fi": [1, 0.95, -0.02, 215],
  thriller: [-0.8, 0.7, -0.04, 25],
};

/** Every number a poster can be tuned by. A change here changes every poster. */
export const POSTER = {
  /** Degrees of hue a genre may move the stamp color. Movie and anime stamps sit close. */
  spread: 12,
  /** How much of its color a 50-year-old title has lost, in percent of the full effect. */
  fade: 60,
  /** The light from above: how strong the sheen at the top and the shade at the foot are. */
  soft: 10,
  /** Degrees a letter may lean. */
  wobble: 6,
  /** Keep a title's punctuation: "Go, Dog. Go!" and not "GO DOG GO". */
  marks: true,
  /** The space between letters and between rows, as a share of the sheet's width. */
  gap: 0.035,
  /** Clear space kept around the title, as a share of the sheet. 0 runs it to the edges. */
  margin: 0,
  /** How far a row may run off the sides, and the title off the top and foot, as a share. */
  bleedSide: 0.06,
  bleedTall: 0.05,
  /** The most rows a title is broken into. */
  rows: 8,
  /**
   * How much a row that ends inside a word costs. 1 is the design: a short title may split a
   * word to set bigger letters. Higher keeps words whole, and lets a row be as much shorter
   * than `rowShort` so that a long word shrinks to fit instead of running off the sides.
   */
  wholeWords: 1,
  /** How short and how tall a row may be beside its neighbors, and how far it may stretch. */
  rowShort: 0.75,
  rowTall: 1.35,
  stretch: 1.22,
  /** How big the dots of the screen in the letters and over the ground grow. 0 is no screen. */
  lettersScreen: 1,
  groundScreen: 1,
  /** The screen's coarseness. */
  pitch: 1,
  /** Pushes the letters lighter and the ground darker by this much lightness. */
  contrast: 0,
};
/** The hue old paper yellows toward. */
const PAPER_HUE = 88;
const rad = (degrees: number) => (degrees * Math.PI) / 180;

export function hash(text: string): number {
  let h = 2_166_136_261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16_777_619);
  }
  return h >>> 0;
}

/** `#rrggbb` to lightness, chroma and hue in OKLCH. */
export function oklch(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.040_45 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.412_221_470_8 * r + 0.536_332_536_3 * g + 0.051_445_992_9 * b);
  const m = Math.cbrt(0.211_903_498_2 * r + 0.680_699_545_1 * g + 0.107_396_956_6 * b);
  const s = Math.cbrt(0.088_302_461_9 * r + 0.281_718_837_6 * g + 0.629_978_700_5 * b);
  const L = 0.210_454_255_3 * l + 0.793_617_785 * m - 0.004_072_046_8 * s;
  const A = 1.977_998_495_1 * l - 2.428_592_205 * m + 0.450_593_709_9 * s;
  const B = 0.025_904_037_1 * l + 0.782_771_766_2 * m - 0.808_675_766 * s;
  return [L, Math.sqrt(A * A + B * B), ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360];
}

/** A staggered grid of dots that grow along one direction until they merge into a solid field. */
type Oklch = [lightness: number, chroma: number, hue: number];

/** OKLCH to sRGB, each channel from 0 to 1, as a browser paints it. */
function srgb([L, C, H]: Oklch): number[] {
  const a = C * Math.cos(rad(H));
  const b = C * Math.sin(rad(H));
  const l = (L + 0.396_337_777_4 * a + 0.215_803_757_3 * b) ** 3;
  const m = (L - 0.105_561_345_8 * a - 0.063_854_172_8 * b) ** 3;
  const s = (L - 0.089_484_177_5 * a - 1.291_485_548 * b) ** 3;
  return [
    4.076_741_662_1 * l - 3.307_711_591_3 * m + 0.230_969_929_2 * s,
    -1.268_438_004_6 * l + 2.609_757_401_1 * m - 0.341_319_396_5 * s,
    -0.004_196_086_3 * l - 0.703_418_614_7 * m + 1.707_614_701 * s,
  ].map((linear) => {
    const v = Math.min(1, Math.max(0, linear));
    return v <= 0.003_130_8 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
  });
}

export function growDots(pw: number, ph: number, pitch: number, h: number, size = 1): string {
  if (size <= 0) return "";
  const angle = (((h >>> 17) % 8) * Math.PI) / 4 + 0.5;
  const nx = Math.cos(angle);
  const ny = Math.sin(angle);
  const lo = Math.min(0, pw * nx) + Math.min(0, ph * ny);
  const hi = Math.max(0, pw * nx) + Math.max(0, ph * ny);
  const shift = 0.06 * (((h >>> 20) % 3) - 1);
  let out = "";
  let row = 0;
  for (let y = -pitch; y <= ph + pitch; y += pitch / 2, row++) {
    for (let x = ((row % 2) * pitch) / 2 - pitch; x <= pw + pitch; x += pitch) {
      const t = (x * nx + y * ny - lo) / (hi - lo) + shift;
      const r =
        Math.round(58 * size * pitch * Math.min(1, Math.max(0, (t - 0.04) / 0.84)) ** 1.25) / 100;
      if (r < 0.28) continue;
      // A dot that lies wholly off the sheet is never seen: leave it out of the path.
      if (x + r <= 0 || x - r >= pw || y + r <= 0 || y - r >= ph) continue;
      const across = Math.round(r * 200) / 100;
      out += `M${tenth(x - r)} ${tenth(y)}a${r} ${r} 0 1 0 ${across} 0a${r} ${r} 0 1 0 ${-across} 0`;
    }
  }
  return out;
}

type Row = {
  from: number;
  to: number;
  set: number;
  /** Sum of the letters' width-to-height ratios. */
  aspect: number;
  gaps: number;
  h: number;
  stretch: number;
  w: number;
};

const NOT_LETTERS = /[^A-Z0-9 ]/g;
/** Everything the face is not cut for here: letters, digits and the common marks are. */
const NOT_SET = /[^A-Z0-9 :'\-.!,&?()/+";#*]/g;

/**
 * The whole title at natural letter proportions, as one path. Tries 1 to 8 rows, breaks on
 * word boundaries where it can, gives each row the font width that fits, lets rows overflow
 * by a sliver and slide, then leans each letter. A punctuation mark is a letter of the word it
 * stands with. Empty when the title has no Latin letters or digits.
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: one layout search, kept in step with the design reference
export function fitTitle(title: string, pw: number, ph: number, wobble: number): string {
  const plain = title.normalize("NFD");
  if (!/[A-Za-z0-9]/.test(plain)) return "";
  const words = plain
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/[‘’`´]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐‑‒–—]/g, "-")
    .replace(/…/g, "...")
    .replace(POSTER.marks ? NOT_SET : NOT_LETTERS, " ")
    .split(/\s+/)
    .filter(Boolean);
  const letters = words.join("");
  const L = letters.length;
  // 1 where a word ends after that many letters.
  const wordEnd = new Uint8Array(L + 1);
  let seen = 0;
  for (const word of words) {
    seen += word.length;
    wordEnd[seen] = 1;
  }
  const titleHash = hash(title);
  const inset = pw * POSTER.margin;
  const W = pw - 2 * inset;
  const H = ph - 2 * inset;
  const gap = Math.max(1, pw * POSTER.gap);
  const { bleedSide, bleedTall } = POSTER;
  const shortest = POSTER.rowShort / Math.max(1, POSTER.wholeWords);
  const aspects = GLYPH_SETS.map((set) => [...letters].map((c) => set[c].w / set[c].h));

  const side = L + 1;
  const dp = new Float64Array(9 * side);
  const from = new Uint16Array(9 * side);
  let best: { cost: number; rows: Row[]; vy: number } | null = null;
  for (let R = 1; R <= Math.min(POSTER.rows, L); R++) {
    // Split into R rows of similar length, preferring word boundaries.
    // Row r can only end after at least r letters, and must leave one for each row below
    // it: nothing else is worth working out.
    const even = L / R;
    dp.fill(1e9, 0, (R + 1) * side);
    dp[0] = 0;
    for (let r = 1; r <= R; r++) {
      const last = r === R ? L : L - (R - r);
      for (let j = r === R ? L : r; j <= last; j++) {
        const broken = j < L && !wordEnd[j] ? 2.5 * POSTER.wholeWords : 0;
        let least = 1e9;
        let at = 0;
        for (let i = r - 1; i < j; i++) {
          const c = dp[(r - 1) * side + i] + (j - i - even) ** 2 + broken;
          if (c < least) {
            least = c;
            at = i;
          }
        }
        dp[r * side + j] = least;
        from[r * side + j] = at;
      }
    }
    const cuts = [L];
    for (let r = R, at = L; r > 0; r--) {
      at = from[r * side + at];
      cuts.unshift(at);
    }
    let breaks = 0;
    for (let b = 1; b < cuts.length - 1; b++) if (!wordEnd[cuts[b]]) breaks++;

    const h0 = (1.02 * H - gap * (R - 1)) / R;
    const rows: Row[] = [];
    let total = gap * (R - 1);
    for (let k = 0; k < R; k++) {
      const gaps = gap * (cuts[k + 1] - cuts[k] - 1);
      let set = 3;
      let aspect = 0;
      for (let v = 0; v < 4; v++) {
        let a = 0;
        for (let m = cuts[k]; m < cuts[k + 1]; m++) a += aspects[v][m];
        if (h0 * a + gaps >= 1.01 * W || v === 3) {
          set = v;
          aspect = a;
          break;
        }
      }
      const h =
        h0 * Math.min(POSTER.rowTall, Math.max(shortest, (1.03 * W - gaps) / (h0 * aspect)));
      rows.push({ from: cuts[k], to: cuts[k + 1], set, aspect, gaps, h, stretch: 1, w: 0 });
      total += h;
    }
    let widest = 0;
    for (const row of rows) widest = Math.max(widest, row.h * row.aspect + row.gaps);
    // Grow to fill the height, but never so far that a row loses more than a sliver off the sides.
    const scale =
      total < 1.01 * H
        ? Math.min((1.01 * H) / total, Math.max(1, ((1 + bleedSide) * W) / widest))
        : total > (1 + bleedTall) * H
          ? ((1 + bleedTall) * H) / total
          : 1;
    let cost = 0.02 * R + (0.5 * breaks * POSTER.wholeWords) / R;
    const vy = total * scale < H ? Math.min(1.15, H / (total * scale)) : 1;
    total = gap * (R - 1);
    for (const row of rows) {
      row.h *= scale;
      total += row.h;
      const w = row.h * row.aspect + row.gaps;
      row.stretch =
        w < 1.01 * W ? Math.min(POSTER.stretch, (1.01 * W - row.gaps) / (row.h * row.aspect)) : 1;
      row.w = row.h * row.aspect * row.stretch + row.gaps;
      cost +=
        (2 * Math.max(0, row.w / W - (bleedSide + 0.99)) +
          6 * (row.stretch - 1) +
          (row.w < W - 0.5 ? 30 : 0) +
          (row.h < 0.1 * H ? 2 : 0)) /
        R;
    }
    cost += 3 * (vy - 1) + 4 * Math.max(0, 1 - (total * vy) / H);
    if (!best || cost < best.cost) best = { cost, rows, vy };
  }
  if (!best) return "";

  const { rows, vy } = best;
  let tall = gap * (rows.length - 1);
  for (const row of rows) tall += row.h * vy;
  let y = inset + (tall < H ? (H - tall) / 2 : (-(tall - H) * ((titleHash >>> 9) % 3)) / 2);
  let out = "";
  rows.forEach((row, rowNumber) => {
    let x = inset - ((row.w - W) * ((titleHash >>> (rowNumber * 2 + 11)) % 3)) / 2;
    for (let m = row.from; m < row.to; m++) {
      const glyph = GLYPH_SETS[row.set][letters[m]];
      const sx = (row.h / glyph.h) * row.stretch;
      const sy = (row.h / glyph.h) * vy;
      const letterHash = hash(`${title}~${m}`);
      const lean = ((wobble || 0) * (((letterHash % 13) - 6) / 6) * Math.PI) / 180;
      const cos = Math.cos(lean);
      const sin = Math.sin(lean);
      const cx = x + (glyph.w * sx) / 2;
      const cy =
        y +
        (row.h * vy) / 2 +
        (wobble ? (row.h * 0.012 * wobble * (((letterHash >>> 5) % 5) - 2)) / 2 : 0);
      const halfW = glyph.w / 2;
      const halfH = glyph.h / 2;
      out += glyph.between[0];
      for (let p = 0; p < glyph.xs.length; p++) {
        const px = (glyph.xs[p] - halfW) * sx;
        const py = (glyph.ys[p] - halfH) * sy;
        out += `${tenth(cx + px * cos - py * sin)} ${tenth(cy + px * sin + py * cos)}${glyph.between[p + 1]}`;
      }
      out += " ";
      x += glyph.w * sx + gap;
    }
    y += row.h * vy + gap;
  });
  return out;
}

export type PosterWork = {
  title: string;
  year?: number | null;
  /** A key of the genre table; anything else leaves the stamp color as it is. */
  genre?: string | null;
};

export type PosterSpec = {
  width: number;
  height: number;
  ground: string;
  ink: string;
  /** The title's outlines; empty when it has no Latin letters or digits. */
  letters: string;
  /** The screen inside the letters, and its color. */
  lettersDots: string;
  lettersDotsFill: string;
  /**
   * The screen over the ground, growing the other way. Its color is its ink already laid on
   * the ground (screened in the dark theme, multiplied in the light), so drawing it needs no
   * blend mode.
   */
  groundDots: string;
  groundDotsFill: string;
  gradient: string;
};

/**
 * @param stampHex The stamp color of the title's kind in the active theme (`--color-movie`
 *   and its siblings): every poster color is an offset from it.
 * @param width Poster width in px; the height is 1.5 times that.
 */
export function posterSpec(
  work: PosterWork,
  theme: "dark" | "light",
  stampHex: string,
  width: number,
): PosterSpec {
  const height = Math.round(width * 1.5);
  const h = hash(work.title);
  const stamp = oklch(stampHex);
  const genre = (work.genre && GENRE[work.genre]) || [0, 1, 0, stamp[2]];
  const age = work.year ? Math.min(1, Math.max(0, (new Date().getFullYear() - work.year) / 50)) : 0;
  const hue = Math.round(stamp[2] + genre[0] * POSTER.spread + (h % 7) - 3);
  const chroma = Math.max(stamp[1], 0.11) * genre[1] * (1 - (0.5 * age * POSTER.fade) / 100);
  const dark = theme === "dark";
  const ok = (l: number, c: number, hh: number) => `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${hh})`;
  // Old titles get a coarser screen.
  const pitch =
    (width > 60 ? Math.max(5.5, 0.069 * width) : 3.6) *
    (1 + (0.7 * age * POSTER.fade) / 100) *
    1.5 *
    POSTER.pitch;
  // Titles from before about 1960 sit on slightly yellowed paper.
  const yellow = work.year ? Math.min(1, Math.max(0, (1962 - work.year) / 35)) : 0;
  const groundL = (dark ? 0.29 - POSTER.contrast : 0.81 + POSTER.contrast) + genre[2];
  const groundC = chroma * 0.42;
  let ground: Oklch = [groundL, groundC, hue];
  if (yellow > 0) {
    const mix = 0.62 * yellow;
    const tint = dark ? 0.045 : 0.06;
    const a = groundC * Math.cos(rad(hue)) * (1 - mix) + tint * Math.cos(rad(PAPER_HUE)) * mix;
    const b = groundC * Math.sin(rad(hue)) * (1 - mix) + tint * Math.sin(rad(PAPER_HUE)) * mix;
    ground = [
      groundL + (dark ? 0.015 : 0.03) * yellow,
      Math.sqrt(a * a + b * b),
      Math.round(((Math.atan2(b, a) * 180) / Math.PI + 360) % 360),
    ];
  }
  const paper = srgb(ground);
  const quiet = srgb([dark ? 0.36 : 0.84, 0.09, genre[3]]);
  const laid = paper.map((under, i) =>
    Math.round(255 * (dark ? 1 - (1 - under) * (1 - quiet[i]) : under * quiet[i])),
  );
  return {
    width,
    height,
    ground: ok(...ground),
    ink: ok((dark ? 0.73 + POSTER.contrast : 0.4 - POSTER.contrast) + genre[2], chroma * 0.66, hue),
    letters: fitTitle(work.title, width, height, POSTER.wobble),
    lettersDots: growDots(width, height, pitch, h, POSTER.lettersScreen),
    // A darker neighbor of the letter ink, so the title reads as two tones of one color.
    lettersDotsFill: ok(dark ? 0.52 : 0.6, Math.max(chroma * 0.9, 0.12), (hue + 35) % 360),
    // The same screen from another corner: quiet, in the genre's dot hue.
    groundDots: growDots(width, height, pitch, h ^ (1 << 19), POSTER.groundScreen),
    groundDotsFill: `rgb(${laid.join(" ")})`,
    gradient: `linear-gradient(180deg, rgba(255,255,255,${(POSTER.soft * 0.007).toFixed(3)}) 0%, rgba(255,255,255,0) 45%, rgba(0,0,0,0) 55%, rgba(0,0,0,${(POSTER.soft * 0.01).toFixed(3)}) 100%)`,
  };
}
