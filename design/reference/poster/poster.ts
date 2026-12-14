/**
 * The drawn poster a title wears until the catalog has images: its whole title in heavy
 * letters, a halftone screen over it, and colors taken from the stamp color of its kind.
 * Everything is a pure function of the inputs; nothing is stored.
 *
 * Ported from the design handoff's reference; the numbers are the design.
 */
import glyphData from "./poster-glyphs.json";

/** One glyph: width, height, and its outline with the top-left corner at 0,0. */
type Glyph = [number, number, string];
type GlyphSet = Record<string, Glyph>;
/** Archivo weight 900 at four widths, narrowest first. */
const GLYPH_SETS = [glyphData.n, glyphData.m1, glyphData.m2, glyphData.w] as unknown as GlyphSet[];
/** Letter faces by name. Archivo ships with the app; others are registered by whoever carries their outlines. */
const FACES: Record<string, GlyphSet[]> = { archivo: GLYPH_SETS };
export function addFace(name: string, data: { n?: GlyphSet; m1?: GlyphSet; m2: GlyphSet; w?: GlyphSet }): void {
  // A face cut at one width gets its narrow and wide cuts by squeezing and stretching that one.
  const scaled = (k: number): GlyphSet => {
    const out: GlyphSet = {};
    for (const c of Object.keys(data.m2)) {
      const g = data.m2[c];
      let n = 0;
      out[c] = [Math.round(g[0] * k), g[1], g[2].replace(/-?\d+/g, (v) => (n++ % 2 === 0 ? String(Math.round(Number(v) * k)) : v))];
    }
    return out;
  };
  FACES[name] = [data.n ?? scaled(0.72), data.m1 ?? scaled(0.86), data.m2, data.w ?? scaled(1.2)];
}

/** Per genre: hue offset (-1..1), chroma multiplier, lightness offset, hue of the dot ink. */
export const GENRE: Record<string, [number, number, number, number]> = {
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

/** Degrees of hue a genre may move the stamp color. Movie and anime stamps sit close. */
const SPREAD = 12;
/** How much of its color a 50-year-old title has lost, in percent of the full effect. */
const FADE = 60;
const SOFT = 10;
/** Degrees a letter may lean. */
const WOBBLE = 6;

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
export function growDots(pw: number, ph: number, pitch: number, h: number): string {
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
      const r = +(0.58 * pitch * Math.min(1, Math.max(0, (t - 0.04) / 0.84)) ** 1.25).toFixed(2);
      if (r < 0.28) continue;
      out += `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
    }
  }
  return out;
}

/** Variant of the screen: axis-aligned squares on a straight grid that grow until they tile. */
export function growSquares(pw: number, ph: number, pitch: number, h: number): string {
  const angle = (((h >>> 17) % 8) * Math.PI) / 4 + 0.5;
  const nx = Math.cos(angle);
  const ny = Math.sin(angle);
  const lo = Math.min(0, pw * nx) + Math.min(0, ph * ny);
  const hi = Math.max(0, pw * nx) + Math.max(0, ph * ny);
  const step = pitch * 0.8;
  let out = "";
  for (let y = 0; y <= ph + step; y += step) {
    for (let x = 0; x <= pw + step; x += step) {
      const t = (x * nx + y * ny - lo) / (hi - lo);
      const s = +(0.5 * step * Math.min(1, Math.max(0, (t - 0.04) / 0.8)) ** 1.1).toFixed(2);
      if (s < 0.3) continue;
      out += `M${(x - s).toFixed(1)} ${(y - s).toFixed(1)}h${2 * s}v${2 * s}h${-2 * s}z`;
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

/**
 * The whole title at natural letter proportions, as one path. Tries 1 to 8 rows, breaks on
 * word boundaries where it can, gives each row the font width that fits, lets rows overflow
 * by a sliver and slide, then leans each letter. Empty when the title has no Latin letters
 * or digits.
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: one layout search, kept in step with the design reference
export function fitTitle(title: string, pw: number, ph: number, wobble: number, face = "archivo"): string {
  const SETS = FACES[face] ?? GLYPH_SETS;
  const plain = title.normalize("NFD");
  if (!/[A-Za-z0-9]/.test(plain)) return "";
  const words = plain
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const letters = words.join("");
  const L = letters.length;
  const wordEnd = new Set<number>();
  let seen = 0;
  for (const word of words) {
    seen += word.length;
    wordEnd.add(seen);
  }
  const titleHash = hash(title);
  const W = pw;
  const H = ph;
  const gap = Math.max(1, pw * 0.035);
  const aspects = SETS.map((set) => [...letters].map((c) => set[c][0] / set[c][1]));

  let best: { cost: number; rows: Row[]; vy: number } | null = null;
  for (let R = 1; R <= Math.min(8, L); R++) {
    // Split into R rows of similar length, preferring word boundaries.
    const dp: number[][] = [[0]];
    const from: number[][] = [[0]];
    for (let q = 1; q <= L; q++) dp[0][q] = 1e9;
    for (let r = 1; r <= R; r++) {
      dp[r] = [];
      from[r] = [];
      for (let j = 0; j <= L; j++) {
        dp[r][j] = 1e9;
        for (let i = 0; i < j; i++) {
          const c = dp[r - 1][i] + (j - i - L / R) ** 2 + (j < L && !wordEnd.has(j) ? 2.5 : 0);
          if (c < dp[r][j]) {
            dp[r][j] = c;
            from[r][j] = i;
          }
        }
      }
    }
    const cuts = [L];
    for (let r = R, at = L; r > 0; r--) {
      at = from[r][at];
      cuts.unshift(at);
    }
    let breaks = 0;
    for (let b = 1; b < cuts.length - 1; b++) if (!wordEnd.has(cuts[b])) breaks++;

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
      const h = h0 * Math.min(1.35, Math.max(0.75, (1.03 * W - gaps) / (h0 * aspect)));
      rows.push({ from: cuts[k], to: cuts[k + 1], set, aspect, gaps, h, stretch: 1, w: 0 });
      total += h;
    }
    let widest = 0;
    for (const row of rows) widest = Math.max(widest, row.h * row.aspect + row.gaps);
    // Grow to fill the height, but never so far that a row loses more than a sliver off the sides.
    const scale =
      total < 1.01 * H
        ? Math.min((1.01 * H) / total, Math.max(1, (1.06 * W) / widest))
        : total > 1.05 * H
          ? (1.05 * H) / total
          : 1;
    let cost = 0.02 * R + (0.5 * breaks) / R;
    const vy = total * scale < H ? Math.min(1.15, H / (total * scale)) : 1;
    total = gap * (R - 1);
    for (const row of rows) {
      row.h *= scale;
      total += row.h;
      const w = row.h * row.aspect + row.gaps;
      row.stretch = w < 1.01 * W ? Math.min(1.22, (1.01 * W - row.gaps) / (row.h * row.aspect)) : 1;
      row.w = row.h * row.aspect * row.stretch + row.gaps;
      cost +=
        (2 * Math.max(0, row.w / W - 1.05) +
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
  let y = tall < H ? (H - tall) / 2 : (-(tall - H) * ((titleHash >>> 9) % 3)) / 2;
  let out = "";
  rows.forEach((row, rowNumber) => {
    let x = (-(row.w - W) * ((titleHash >>> (rowNumber * 2 + 11)) % 3)) / 2;
    for (let m = row.from; m < row.to; m++) {
      const glyph = SETS[row.set][letters[m]];
      const sx = (row.h / glyph[1]) * row.stretch;
      const sy = (row.h / glyph[1]) * vy;
      const letterHash = hash(`${title}~${m}`);
      const lean = ((wobble || 0) * (((letterHash % 13) - 6) / 6) * Math.PI) / 180;
      const cos = Math.cos(lean);
      const sin = Math.sin(lean);
      const cx = x + (glyph[0] * sx) / 2;
      const cy =
        y +
        (row.h * vy) / 2 +
        (wobble ? (row.h * 0.012 * wobble * (((letterHash >>> 5) % 5) - 2)) / 2 : 0);
      const halfW = glyph[0] / 2;
      const halfH = glyph[1] / 2;
      let n = 0;
      let px = 0;
      out += `${glyph[2]
        .replace(/-?\d+/g, (v) => {
          if (n++ % 2 === 0) {
            px = (Number(v) - halfW) * sx;
            return "";
          }
          const py = (Number(v) - halfH) * sy;
          return `${(cx + px * cos - py * sin).toFixed(1)} ${(cy + px * sin + py * cos).toFixed(1)}`;
        })
        .replace(/([MLQC]) /g, "$1")
        .replace(/ {2,}/g, " ")} `;
      x += glyph[0] * sx + gap;
    }
    y += row.h * vy + gap;
  });
  return out;
}

/**
 * A straight label for the poster concepts that set the title small: breaks only between
 * words, left-aligned, no lean. Picks the line count and font width that give the tallest
 * letters inside the box. Returns the path and the block's size.
 */
export function label(title: string, maxW: number, maxH: number, face = "archivo"): { d: string; w: number; h: number } {
  const SETS = FACES[face] ?? GLYPH_SETS;
  const words = title
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return { d: "", w: 0, h: 0 };
  const LEAD = 1.2;
  const GAP = 0.07;
  const SPACE = 0.32;
  let best: { cap: number; lines: string[]; set: number } | null = null;
  for (let set = 2; set >= 0; set--) {
    const aspect = (text: string) => {
      let a = 0;
      for (const c of text) a += c === " " ? SPACE : SETS[set][c][0] / SETS[set][c][1] + GAP;
      return a - GAP;
    };
    for (let n = 1; n <= Math.min(4, words.length); n++) {
      // Greedy wrap toward lines of similar length.
      const target = words.join(" ").length / n;
      const lines: string[] = [];
      let cur = "";
      for (const word of words) {
        if (cur && lines.length < n - 1 && cur.length + 1 + word.length > target * 1.15) {
          lines.push(cur);
          cur = word;
        } else cur = cur ? `${cur} ${word}` : word;
      }
      lines.push(cur);
      const widest = Math.max(...lines.map(aspect));
      const cap = Math.min(maxW / widest, maxH / (lines.length * LEAD - (LEAD - 1)));
      // Prefer the wider face unless the narrower one is clearly bigger.
      if (!best || cap > best.cap * 1.18) best = { cap, lines, set };
    }
  }
  if (!best) return { d: "", w: 0, h: 0 };
  const { cap, lines, set } = best;
  let d = "";
  let w = 0;
  lines.forEach((line, row) => {
    let x = 0;
    const y = row * cap * LEAD;
    for (const c of line) {
      if (c === " ") {
        x += cap * SPACE;
        continue;
      }
      const glyph = SETS[set][c];
      const k = cap / glyph[1];
      let n = 0;
      d += `${glyph[2].replace(/-?\d+/g, (v) => (n++ % 2 === 0 ? (x + Number(v) * k).toFixed(1) : (y + Number(v) * k).toFixed(1)))} `;
      x += glyph[0] * k + cap * GAP;
    }
    w = Math.max(w, x - cap * GAP);
  });
  return { d, w, h: lines.length * cap * LEAD - cap * (LEAD - 1) };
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
  /** Pitch of the halftone screen, for callers that draw a second screen to match. */
  pitch: number;
  ground: string;
  /** Same as ground unless the hue-drift variant is on. */
  ground2: string;
  ink: string;
  letters: string;
  lettersDots: string;
  groundDots: string;
  dots: string;
  dotsFill: string;
  dotsBlend: "screen" | "multiply";
  gradient: string;
};

/**
 * @param stampHex The stamp color of the title's kind in the active theme (`--color-dg-movie`
 *   and its siblings): every poster color is an offset from it.
 * @param width Poster width in px; the height is 1.5 times that.
 */
export function posterSpec(
  work: PosterWork,
  theme: "dark" | "light",
  stampHex: string,
  width: number,
  opts: { aged?: boolean; now?: number; wobble?: number; pitchScale?: number; square?: boolean; neutral?: boolean; drift?: boolean; face?: string } = {},
): PosterSpec {
  const height = Math.round(width * 1.5);
  const h = hash(work.title);
  const stamp = oklch(stampHex);
  const genre = (work.genre && GENRE[work.genre]) || [0, 1, 0, stamp[2]];
  const age = work.year ? Math.min(1, Math.max(0, ((opts.now ?? 2026) - work.year) / 50)) : 0;
  const hue = Math.round(stamp[2] + genre[0] * SPREAD + (h % 7) - 3);
  const chroma = Math.max(stamp[1], 0.11) * genre[1] * (1 - (0.5 * age * FADE) / 100);
  const dark = theme === "dark";
  const ok = (l: number, c: number, hh: number) => `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${hh})`;
  // Old titles get a coarser screen.
  const pitch = (width > 60 ? Math.max(5.5, 0.069 * width) : 3.6) * (1 + (0.7 * age * FADE) / 100) * 1.5 * (opts.pitchScale ?? 1);
  // Issue #210, "Age": titles from before about 1960 sit on slightly yellowed paper.
  const yellow = opts.aged && work.year ? Math.min(1, Math.max(0, (1962 - work.year) / 35)) : 0;
  const gL = (dark ? 0.29 : 0.81) + genre[2];
  const gC = chroma * 0.42;
  let ground = ok(gL, gC, hue);
  if (yellow > 0) {
    const mix = 0.62 * yellow;
    const rad = (hue * Math.PI) / 180;
    const pa = (dark ? 0.045 : 0.06) * Math.cos((88 * Math.PI) / 180);
    const pb = (dark ? 0.045 : 0.06) * Math.sin((88 * Math.PI) / 180);
    const a = gC * Math.cos(rad) * (1 - mix) + pa * mix;
    const b = gC * Math.sin(rad) * (1 - mix) + pb * mix;
    ground = ok(gL + (dark ? 0.015 : 0.03) * yellow, Math.sqrt(a * a + b * b), Math.round(((Math.atan2(b, a) * 180) / Math.PI + 360) % 360));
  }
  let ink = ok((dark ? 0.73 : 0.4) + genre[2], chroma * 0.66, hue);
  let dotsFill = dark ? ok(0.5, 0.1, genre[3]) : ok(0.74, 0.1, genre[3]);
  let ground2 = ground;
  if (opts.neutral) {
    // Variant: every poster on the same near-neutral stock; colour lives in the letters and the screen.
    ground = ok(dark ? 0.21 : 0.9, 0.012, hue);
    ground2 = ground;
    ink = ok(dark ? 0.78 : 0.38, chroma * 0.95, hue);
    dotsFill = dark ? ok(0.4, 0.1, genre[3]) : ok(0.8, 0.09, genre[3]);
  }
  if (opts.drift) {
    // Variant: the ground drifts to a neighbouring hue toward the bottom.
    ground2 = ok(gL - (dark ? 0.03 : 0.05), gC * 1.25, (hue + 32) % 360);
  }
  const soft = opts.drift ? 22 : SOFT;
  return {
    width,
    height,
    pitch,
    ground,
    ground2,
    ink,
    letters: fitTitle(work.title, width, height, opts.wobble ?? WOBBLE, opts.face),
    // The screen inside the letters: a darker neighbour of the letter ink, so the title reads as two tones of one colour.
    lettersDots: ok(dark ? 0.52 : 0.6, Math.max(chroma * 0.9, 0.12), (hue + 35) % 360),
    // The screen over the ground when the letters carry their own: quiet, in the genre's dot hue.
    groundDots: ok(dark ? 0.36 : 0.84, 0.09, genre[3]),
    dots: opts.square ? growSquares(width, height, pitch, h) : growDots(width, height, pitch, h),
    dotsFill,
    dotsBlend: dark ? "screen" : "multiply",
    gradient: `linear-gradient(180deg, rgba(255,255,255,${(soft * 0.007).toFixed(3)}) 0%, rgba(255,255,255,0) 45%, rgba(0,0,0,0) 55%, rgba(0,0,0,${(soft * 0.01).toFixed(3)}) 100%)`,
  };
}
