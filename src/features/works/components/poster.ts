/**
 * The drawn poster a title wears until the catalog has images (design/README.md, "Posters"):
 * its whole title, punctuation and all, in heavy letters on a ground tinted with the color of its kind, and one
 * screen inside the letters. What the sheet says about the title:
 *
 * - its kind: the color, and the shape of the screen (dots, lines, slashes, squares and so on);
 * - its first genre: how far the color moves from the kind's, and the letters' temperament;
 * - its second genre: the color of the screen. With none, the screen is the kind's own color;
 * - its decade: the side the screen grows from;
 * - its series: titles that start alike ("Star Wars: …", "Toy Story 2") share a tint and the
 *   wash across the ground (its color and its corner, on a film and a show alike).
 *
 * Everything is a pure function of the inputs; nothing is stored, and nothing is looked up.
 * A screen does not depend on the title, so each is worked out once and shared.
 *
 * Ported from design/reference/poster. The numbers in `POSTER` are Gustavo's, tuned on the
 * poster bench on 2026-12-14; where they differ from the design's, the designed value is noted.
 */
import glyphData from "./poster-glyphs.json";

/** One glyph: width, height, and its outline with the top-left corner at 0,0. */
type Glyph = [number, number, string];
type GlyphSet = Record<string, Glyph>;
/**
 * A glyph cut ready to place: its size, its points, and the text of its outline between one
 * point and the next. Placing a letter is then arithmetic on the points and nothing else.
 */
type Cut = {
  w: number;
  h: number;
  xs: number[];
  ys: number[];
  between: string[];
  /**
   * Where a smaller copy holds on, as a share of the height: a mark as tall as a letter stays
   * on the baseline, any other stays where its ink is.
   */
  hold: number;
};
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
  const top = Math.min(...ys);
  const foot = Math.max(...ys);
  const hold = top < 0.3 * height && foot > 0.7 * height ? 1 : (top + foot) / 2 / height;
  return { w: Math.round(width * k), h: height, xs, ys, between, hold };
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

/**
 * Per genre: hue offset (-1..1), chroma multiplier, lightness offset, hue of its screen, how
 * much the letters lean (times the usual), how tight they sit (times the usual gap).
 * Every slug of catalog/genres.ts has a row; a test holds the two lists together.
 */
const GENRE: Record<string, [number, number, number, number, number, number]> = {
  drama: [-0.3, 0.8, -0.01, 255, 0.5, 1],
  comedy: [0.8, 1.15, 0.02, 95, 2.5, 1.1],
  action: [0.4, 1.15, 0, 30, 1.5, 0.8],
  adventure: [0.6, 1.1, 0, 70, 1.3, 1],
  thriller: [-0.8, 0.7, -0.04, 25, 0, 0.6],
  fantasy: [-1, 1, -0.01, 305, 1.5, 1],
  "sci-fi": [1, 0.95, -0.02, 215, 0, 1.4],
  crime: [-0.6, 0.65, -0.04, 50, 0.3, 0.7],
  romance: [-0.7, 1.05, 0.02, 5, 1.2, 1.1],
  horror: [-0.9, 0.75, -0.06, 20, 2, 0.6],
  mystery: [-0.5, 0.7, -0.03, 280, 0.5, 0.9],
  musical: [0.7, 1.2, 0.02, 330, 2, 1.2],
  documentary: [0.1, 0.6, 0, 200, 0, 1.2],
  biography: [-0.1, 0.7, 0, 60, 0.3, 1.1],
  history: [-0.2, 0.7, -0.01, 45, 0.3, 1],
  war: [-0.4, 0.6, -0.03, 120, 0.5, 0.8],
  western: [-0.4, 0.85, -0.01, 55, 1, 1],
  family: [0.5, 1.1, 0.03, 135, 1.8, 1.1],
  superhero: [0.9, 1.25, 0.01, 10, 1.5, 0.9],
  sport: [0.3, 1.1, 0.01, 145, 1, 0.9],
  "slice-of-life": [0.2, 0.9, 0.03, 160, 0.8, 1.3],
  mecha: [0.9, 0.9, -0.02, 230, 0, 0.8],
  soap: [-0.6, 0.95, 0.02, 340, 0.8, 1.1],
  reality: [0.5, 1.1, 0.02, 40, 1.2, 1],
  "game-show": [0.8, 1.2, 0.02, 60, 2, 1],
  "talk-show": [0.2, 0.9, 0.01, 210, 0.5, 1.2],
  variety: [0.7, 1.15, 0.02, 300, 1.8, 1.1],
  news: [0, 0.6, 0, 220, 0, 1.2],
  music: [0.6, 1.15, 0.01, 320, 1.5, 1.1],
  educational: [0.2, 0.8, 0.02, 180, 0.3, 1.2],
  rpg: [-0.9, 1, -0.01, 290, 1, 1],
  strategy: [-0.2, 0.75, -0.01, 190, 0, 1.2],
  simulation: [0.2, 0.85, 0.01, 170, 0.2, 1.3],
  shooter: [0.5, 1, -0.03, 15, 0.5, 0.7],
  platformer: [0.8, 1.2, 0.02, 100, 2.2, 1],
  racing: [0.7, 1.15, 0, 0, 1.5, 0.7],
  puzzle: [0.3, 1, 0.02, 265, 0.8, 1.3],
  fighting: [0.6, 1.2, -0.01, 20, 2, 0.7],
  stealth: [-0.8, 0.6, -0.05, 240, 0, 0.9],
  survival: [-0.6, 0.7, -0.04, 110, 1, 0.8],
  sandbox: [0.3, 1, 0.01, 150, 1, 1],
  casual: [0.5, 1.1, 0.03, 130, 1.5, 1.2],
  rhythm: [0.8, 1.25, 0.02, 315, 2.2, 1],
  party: [0.9, 1.25, 0.03, 80, 2.5, 1.1],
  "visual-novel": [-0.5, 0.9, 0.02, 350, 0.5, 1.3],
  mmo: [-0.3, 0.95, 0, 250, 0.8, 1],
  roguelike: [-0.7, 0.85, -0.03, 300, 1.5, 0.8],
  lifestyle: [0.3, 0.95, 0.03, 25, 0.8, 1.2],
  tabletop: [-0.2, 0.8, 0, 35, 0.6, 1.1],
  // Music and podcasts: first guesses, to be tuned on /dev/posters with real titles.
  rock: [0.4, 1.1, -0.02, 20, 1.5, 0.8],
  pop: [0.7, 1.2, 0.03, 330, 1.5, 1.1],
  jazz: [-0.4, 0.85, -0.02, 265, 1.2, 1.2],
  "hip-hop": [0.5, 1.1, -0.01, 45, 1, 0.7],
  electronic: [1, 1.1, -0.01, 190, 0, 1.4],
  metal: [-0.9, 0.6, -0.06, 15, 0.5, 0.6],
  punk: [0.8, 1.25, 0, 100, 2.5, 0.7],
  country: [-0.3, 0.85, 0.01, 60, 1, 1.1],
  folk: [-0.2, 0.75, 0.01, 130, 0.8, 1.2],
  rnb: [-0.6, 1.05, 0, 300, 1.2, 1.1],
  blues: [-0.5, 0.8, -0.03, 240, 0.8, 1],
  classical: [-0.1, 0.6, 0.01, 50, 0, 1.3],
  reggae: [0.3, 1.1, 0.01, 140, 1.5, 1.1],
  latin: [0.6, 1.2, 0.02, 30, 2, 1],
  soundtrack: [0.1, 0.8, -0.01, 210, 0.3, 1.2],
  gospel: [0.2, 0.9, 0.03, 80, 0.5, 1.2],
  world: [0.4, 1, 0.01, 165, 1, 1.1],
  experimental: [-0.8, 0.7, -0.03, 285, 3, 1.5],
  society: [0, 0.8, 0.01, 175, 0.5, 1.1],
  technology: [0.9, 0.9, -0.01, 225, 0, 1.3],
  science: [0.8, 0.85, 0, 200, 0, 1.2],
  business: [-0.1, 0.65, -0.01, 245, 0, 1],
  health: [0.3, 0.95, 0.03, 150, 0.5, 1.2],
  arts: [-0.5, 1, 0.01, 315, 1.5, 1.2],
  "film-tv": [-0.2, 0.9, -0.01, 260, 0.8, 1],
  gaming: [0.9, 1.15, 0, 120, 1, 0.9],
};
/** The genres a poster knows, for the test that holds this list to the catalog's. */
export const POSTER_GENRES = Object.keys(GENRE);

/** The shape of the screen says the kind, as the color does. */
export const POSTER_KINDS = [
  "movie",
  "tv",
  "anime",
  "game",
  "book",
  "manga",
  "comic",
  "music",
  "podcast",
] as const;
export type PosterKind = (typeof POSTER_KINDS)[number];
export const SHAPES = [
  "dots",
  "lines",
  "slashes",
  "chevrons",
  "bars",
  "panels",
  "rings",
  "arcs",
  "squares",
] as const;
type Shape = (typeof SHAPES)[number];
/**
 * Siblings share a motif, as they share a zone of the color wheel: anime's slashes fold into
 * manga's chevrons, a book's upright bars break into a comic's panels, music's rings open into
 * a podcast's arcs. Movie and TV keep the dots and lines they have always had.
 */
const SHAPE: Record<PosterKind, Shape> = {
  movie: "dots",
  tv: "lines",
  anime: "slashes",
  manga: "chevrons",
  book: "bars",
  comic: "panels",
  music: "rings",
  podcast: "arcs",
  game: "squares",
};

/** Every number a poster can be tuned by. A change here changes every poster. */
export const POSTER = {
  /** Degrees of hue a genre may move the stamp color. Siblings sit close: movie and TV, anime and manga. */
  spread: 49,
  /** The light from above: how strong the sheen at the top and the shade at the foot are. */
  soft: 1,
  /** Degrees a letter may lean. */
  wobble: 0,
  /** Keep a title's punctuation: "Go, Dog. Go!" and not "GO DOG GO". */
  marks: true,
  /** How big a punctuation mark is beside a letter, so a period does not push a tight row apart. */
  markSize: 0.75,
  /** The space between letters and between rows, as a share of the sheet's width. */
  gap: 0.015,
  /** The space where the title has one, between two words that share a row, as a share. */
  wordGap: 0.045,
  /** Clear space kept around the title, as a share of the sheet. 0 runs it to the edges. */
  margin: 0.02,
  /** How far a row may run off the sides, and the title off the top and foot, as a share. */
  bleedSide: 0.05,
  bleedTall: 0.3,
  /**
   * The most of its own height the first row may lose off the top and the last off the foot.
   * Past it the rows are pressed flatter, so a short last row is never cut in half.
   */
  bleedRow: 0.1,
  /** The most rows a title is broken into. */
  rows: 8,
  /**
   * How much a row that ends inside a word costs. At 1, as designed, a short title may split a
   * word to set bigger letters. Higher keeps words whole, and lets a row be as much shorter
   * than `rowShort` so that a long word shrinks to fit instead of running off the sides.
   */
  wholeWords: 6,
  /** How short and how tall a row may be beside its neighbors, and how far it may stretch. */
  rowShort: 0.4,
  rowTall: 1.6,
  stretch: 1.16,
  /** How big the marks of the screen inside the letters grow. 0 is no screen. */
  lettersScreen: 0.75,
  /** The kind picks the screen's shape. Off, every screen is dots. */
  shapes: true,
  /** The first genre sets how much the letters lean and how tight they sit. */
  temperament: true,
  /** Degrees of hue a series may tint its titles, so they read as a set. 0 is none. */
  tint: 25,
  /**
   * A soft wash of color across the ground from one corner, the same on every title of a
   * series: how much lighter than a ground it starts. 0 leaves the ground plain.
   */
  wash: 0.18,
  /**
   * The decade turns the screen: its marks grow from another side for each, an eighth of a turn
   * a decade from the 1950s and before to the 2020s. Off, or with no year, the title picks.
   */
  decadeTurns: true,
  /** The screen's coarseness. */
  pitch: 0.85,
  /** How strong every color on the sheet is. 1 is the kind's own color; 0 is gray. */
  vivid: 0.95,
  /** Pushes the letters lighter and the ground darker by this much lightness. */
  contrast: -0.01,
};
const _rad = (degrees: number) => (degrees * Math.PI) / 180;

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

/** How grown the mark at a place is, 0 to 1. */
type Grown = (x: number, y: number) => number;

/** Each shape's marks for a sheet, as one path. */
const MARKS: Record<Shape, (pw: number, ph: number, pitch: number, grown: Grown) => string> = {
  // A staggered grid of dots; at half the pitch neighbors touch.
  dots(pw, ph, pitch, grown) {
    let out = "";
    let row = 0;
    for (let y = -pitch; y <= ph + pitch; y += pitch / 2, row++) {
      for (let x = ((row % 2) * pitch) / 2 - pitch; x <= pw + pitch; x += pitch) {
        const r = Math.round(58 * pitch * grown(x, y)) / 100;
        // A dot too small to see, or wholly off the sheet, is left out of the path.
        if (r < 0.28 || x + r <= 0 || x - r >= pw || y + r <= 0 || y - r >= ph) continue;
        const across = Math.round(r * 200) / 100;
        out += `M${tenth(x - r)} ${tenth(y)}a${r} ${r} 0 1 0 ${across} 0a${r} ${r} 0 1 0 ${-across} 0`;
      }
    }
    return out;
  },
  // The same grid; each slash runs half a pitch along the diagonal and meets the next.
  slashes(pw, ph, pitch, grown) {
    const reach = tenth(pitch / 2);
    let out = "";
    let row = 0;
    for (let y = -pitch; y <= ph + pitch; y += pitch / 2, row++) {
      for (let x = ((row % 2) * pitch) / 2 - pitch; x <= pw + pitch; x += pitch) {
        const d = tenth((pitch / 4) * grown(x, y));
        if (d < 0.2) continue;
        out += `M${tenth(x - pitch / 4 - d)} ${tenth(y - pitch / 4 + d)}l${2 * d} ${-2 * d}l${reach} ${reach}l${-2 * d} ${2 * d}z`;
      }
    }
    return out;
  },
  // Anime's slashes, leaning the other way on every other row, so the rows fold into chevrons.
  chevrons(pw, ph, pitch, grown) {
    const reach = tenth(pitch / 2);
    let out = "";
    let row = 0;
    for (let y = -pitch; y <= ph + pitch; y += pitch / 2, row++) {
      const lean = row % 2 ? -1 : 1;
      for (let x = -pitch; x <= pw + pitch; x += pitch / 2) {
        const d = tenth((pitch / 4) * grown(x, y));
        if (d < 0.2) continue;
        out += `M${tenth(x - (pitch / 4 + d) * lean)} ${tenth(y - pitch / 4 + d)}l${2 * d * lean} ${-2 * d}l${reach * lean} ${reach}l${-2 * d * lean} ${2 * d}z`;
      }
    }
    return out;
  },
  // Upright columns of cells a pitch tall, like spines on a shelf; the width steps from cell to cell.
  bars(pw, ph, pitch, grown) {
    const step = pitch * 0.62;
    const tall = tenth(pitch);
    let out = "";
    for (let x = step / 2; x < pw + step; x += step) {
      for (let y = 0; y < ph; y += pitch) {
        const thick = tenth(step * grown(x, y + pitch / 2));
        if (thick < 0.4) continue;
        out += `M${tenth(x - thick / 2)} ${tenth(y)}h${thick}v${tall}h${-thick}z`;
      }
    }
    return out;
  },
  // Upright panels, every other column dropped half a panel, like a comic's page.
  panels(pw, ph, pitch, grown) {
    const wide = pitch * 0.62;
    const tall = pitch * 0.9;
    let out = "";
    let column = 0;
    for (let x = wide / 2; x < pw + wide; x += wide, column++) {
      for (let y = ((column % 2) * tall) / 2; y < ph + tall; y += tall) {
        const g = grown(x, y);
        const w = tenth(wide * g);
        const h = tenth(tall * g);
        if (w < 0.4) continue;
        out += `M${tenth(x - w / 2)} ${tenth(y - h / 2)}h${w}v${h}h${-w}z`;
      }
    }
    return out;
  },
  // The dots' grid, each dot with a hole that closes as it grows, like a record.
  rings(pw, ph, pitch, grown) {
    let out = "";
    let row = 0;
    for (let y = -pitch; y <= ph + pitch; y += pitch / 2, row++) {
      for (let x = ((row % 2) * pitch) / 2 - pitch; x <= pw + pitch; x += pitch) {
        const g = grown(x, y);
        const r = Math.round(58 * pitch * Math.sqrt(g)) / 100;
        if (r < 0.5 || x + r <= 0 || x - r >= pw || y + r <= 0 || y - r >= ph) continue;
        const across = Math.round(r * 200) / 100;
        out += `M${tenth(x - r)} ${tenth(y)}a${r} ${r} 0 1 0 ${across} 0a${r} ${r} 0 1 0 ${-across} 0`;
        // The hole is drawn the other way round, so it is cut out of the dot.
        const hole = Math.round(100 * r * (1 - g) * 0.8) / 100;
        if (hole < 0.28) continue;
        const through = Math.round(hole * 200) / 100;
        out += `M${tenth(x - hole)} ${tenth(y)}a${hole} ${hole} 0 1 1 ${through} 0a${hole} ${hole} 0 1 1 ${-through} 0`;
      }
    }
    return out;
  },
  // The rings' upper halves: a sound going out. Each thickens until it is half a dot.
  arcs(pw, ph, pitch, grown) {
    let out = "";
    let row = 0;
    for (let y = -pitch; y <= ph + pitch; y += pitch / 2, row++) {
      for (let x = ((row % 2) * pitch) / 2 - pitch; x <= pw + pitch; x += pitch) {
        const g = grown(x, y);
        const r = Math.round(58 * pitch * Math.sqrt(g)) / 100;
        if (r < 0.5 || x + r <= 0 || x - r >= pw || y <= 0 || y - r >= ph) continue;
        const hole = Math.round(100 * r * (1 - g) * 0.8) / 100;
        const band = Math.round((r - hole) * 100) / 100;
        out += `M${tenth(x - r)} ${tenth(y)}a${r} ${r} 0 0 1 ${Math.round(r * 200) / 100} 0`;
        out +=
          hole < 0.28 ? "z" : `h${-band}a${hole} ${hole} 0 0 0 ${-Math.round(hole * 200) / 100} 0z`;
      }
    }
    return out;
  },
  // A straight grid with as many marks to the sheet as the dots have.
  squares(pw, ph, pitch, grown) {
    const step = pitch / Math.SQRT2;
    let out = "";
    for (let y = step / 2; y < ph + step; y += step) {
      for (let x = step / 2; x < pw + step; x += step) {
        const half = tenth((step / 2) * grown(x, y));
        if (half < 0.3) continue;
        out += `M${tenth(x - half)} ${tenth(y - half)}h${2 * half}v${2 * half}h${-2 * half}z`;
      }
    }
    return out;
  },
  // Rows of cells a pitch wide; the thickness steps from cell to cell.
  lines(pw, ph, pitch, grown) {
    const step = pitch * 0.62;
    const wide = tenth(pitch);
    let out = "";
    for (let y = step / 2; y < ph + step; y += step) {
      for (let x = 0; x < pw; x += pitch) {
        const thick = tenth(step * grown(x + pitch / 2, y));
        if (thick < 0.4) continue;
        out += `M${tenth(x)} ${tenth(y - thick / 2)}h${wide}v${thick}h${-wide}z`;
      }
    }
    return out;
  },
};

/** Screens already worked out, by everything they depend on. None depends on a title. */
const screens = new Map<string, string>();

/**
 * A screen: marks on a grid that grow along one of eight directions until they merge into a
 * solid field. `turn` is the direction, 0 to 7.
 */
export function growScreen(
  pw: number,
  ph: number,
  pitch: number,
  turn: number,
  size = 1,
  shape: Shape = "dots",
): string {
  if (size <= 0) return "";
  const key = `${shape}|${pw}|${ph}|${pitch}|${turn}|${size}`;
  let screen = screens.get(key);
  if (screen === undefined) {
    const angle = (turn * Math.PI) / 4 + 0.5;
    const nx = Math.cos(angle);
    const ny = Math.sin(angle);
    const lo = Math.min(0, pw * nx) + Math.min(0, ph * ny);
    const span = Math.max(0, pw * nx) + Math.max(0, ph * ny) - lo;
    screen = MARKS[shape](
      pw,
      ph,
      pitch,
      (x, y) =>
        size * Math.min(1, Math.max(0, ((x * nx + y * ny - lo) / span - 0.04) / 0.84)) ** 1.25,
    );
    if (screens.size >= 400) screens.clear();
    screens.set(key, screen);
  }
  return screen;
}

/**
 * The part of a title its sequels share: "Star Wars: Episode IV", "Toy Story 2" and "Harry
 * Potter and the Goblet of Fire" give "star wars", "toy story" and "harry potter". Read from
 * the title alone, so it costs nothing; it misses a sequel with a name of its own.
 */
export function seriesOf(title: string): string {
  const head = title.split(/:| [-–—] | and the /i)[0];
  const bare = head.replace(/\s+(?:\d+|[IVX]+|part \w+)$/i, "").trim();
  return (bare || title).toLowerCase();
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
 * Put before a letter: it is set small, and raised to the top or lowered to the baseline. Two
 * characters from the range kept for private use, which no title has a reason to hold.
 */
const RAISED = "\uE000";
const LOWERED = "\uE001";
const NOT_LETTERS = /[^A-Z0-9 ]/g;
/** Everything the face is not cut for here: letters, digits and the common marks are. */
const NOT_SET = /[^A-Z0-9 :'\-.!,&?()/+";#*\uE000\uE001]/g;
/** Latin letters that do not come apart into a letter and an accent, and signs close to one the face has. */
const FOLD: Record<string, string> = {
  Ø: "O",
  Ł: "L",
  Æ: "AE",
  Œ: "OE",
  Đ: "D",
  Ð: "D",
  Þ: "TH",
  Ə: "E",
  "×": "X",
  "[": "(",
  "]": ")",
  "{": "(",
  "}": ")",
  "~": "-",
  "·": ".",
};
const FOLDED = /[ØŁÆŒĐÐÞƏ×[\]{}~·]/g;
/** Ordinal signs, superscripts, subscripts and fractions: "1ª", "Alien³", "8½". */
const SMALL = /[ªº¹²³⁰ⁱ⁴-⁹ⁿ₀-₉™¼½¾⅐-⅞]/g;
const SMALL_SIZE = 0.5;
const each = (letters: string, before: string) => letters.replace(/./g, `${before}$&`);
/** A small sign as the letters it stands for, each marked to be set small: ½ is a raised 1, a slash and a lowered 2. */
function small(sign: string): string {
  const [over, under] = sign.normalize("NFKD").toUpperCase().split("⁄");
  if (under !== undefined) return `${each(over, RAISED)}/${each(under, LOWERED)}`;
  return each(over, sign >= "₀" && sign <= "₉" ? LOWERED : RAISED);
}

/**
 * The whole title at natural letter proportions, as one path. Tries 1 to 8 rows, breaks on
 * word boundaries where it can, gives each row the font width that fits, lets rows overflow
 * by as much on one side as on the other, then leans each letter. A punctuation mark is a letter of the word it
 * stands with, and set smaller than one. Empty when the title has no Latin letters or digits.
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: one layout search, kept in step with the design reference
export function fitTitle(title: string, pw: number, ph: number, wobble: number, tight = 1): string {
  const plain = title.normalize("NFD");
  if (!/[A-Za-z0-9]/.test(plain)) return "";
  const words = plain
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(FOLDED, (sign) => FOLD[sign])
    .replace(SMALL, (sign) => (POSTER.marks ? small(sign) : " "))
    .replace(/[‘’`´]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐‑‒–—]/g, "-")
    .replace(/…/g, "...")
    .replace(POSTER.marks ? NOT_SET : NOT_LETTERS, " ")
    .split(/\s+/)
    .filter(Boolean);
  // Each letter, how big it is beside a full one, and where a smaller one holds on.
  const letters: string[] = [];
  const size: number[] = [];
  const hold: number[] = [];
  const ends: number[] = [];
  for (const word of words) {
    let place = "";
    for (const c of word) {
      if (c === RAISED || c === LOWERED) {
        place = c;
        continue;
      }
      const mark = !((c >= "0" && c <= "9") || (c >= "A" && c <= "Z"));
      letters.push(c);
      size.push(place ? SMALL_SIZE : mark ? POSTER.markSize : 1);
      hold.push(place ? (place === RAISED ? 0 : 1) : mark ? GLYPH_SETS[0][c].hold : 0.5);
      place = "";
    }
    ends.push(letters.length);
  }
  const L = letters.length;
  if (!L) return "";
  // 1 where a word ends after that many letters.
  const wordEnd = new Uint8Array(L + 1);
  // How many words have ended by each letter: a row's spaces are one subtraction.
  const ended = new Uint16Array(L + 1);
  for (const end of ends) wordEnd[end] = 1;
  const inset = pw * POSTER.margin;
  const W = pw - 2 * inset;
  const H = ph - 2 * inset;
  const gap = Math.max(1, pw * POSTER.gap * tight);
  const space = pw * POSTER.wordGap;
  for (let j = 1; j <= L; j++) ended[j] = ended[j - 1] + wordEnd[j];
  const { bleedSide, bleedTall } = POSTER;
  const shortest = POSTER.rowShort / Math.max(1, POSTER.wholeWords);
  const aspects = GLYPH_SETS.map((set) => letters.map((c, m) => (set[c].w / set[c].h) * size[m]));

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
      const gaps =
        gap * (cuts[k + 1] - cuts[k] - 1) + space * (ended[cuts[k + 1] - 1] - ended[cuts[k]]);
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
    let vy = total * scale < H ? Math.min(1.15, H / (total * scale)) : 1;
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
    // What may run off the sheet is a share of the first and last rows, not of the sheet.
    const gaps = gap * (R - 1);
    const edge = POSTER.bleedRow * (rows[0].h + rows[R - 1].h);
    if (total > ph + edge) {
      vy = Math.max(1 / POSTER.stretch, (ph - gaps) / (total - gaps - edge));
    }
    cost +=
      3 * Math.max(0, vy - 1) +
      6 * (1 / Math.min(1, vy) - 1) +
      4 * Math.max(0, 1 - (total * vy) / H);
    if (!best || cost < best.cost) best = { cost, rows, vy };
  }
  if (!best) return "";

  const { rows, vy } = best;
  let tall = gap * (rows.length - 1);
  for (const row of rows) tall += row.h * vy;
  // Centered both ways, and a row that runs off the sides is cut the same left and right. What
  // runs off the top and foot is shared by the heights of the first row and the last, so each
  // loses the same share of itself: equal cuts would take far more of a short row.
  const over = tall - ph;
  const first = rows[0].h;
  let y = over > 0 ? (-over * first) / (first + rows[rows.length - 1].h) : inset + (H - tall) / 2;
  let out = "";
  for (const row of rows) {
    let x = inset + (W - row.w) / 2;
    for (let m = row.from; m < row.to; m++) {
      const glyph = GLYPH_SETS[row.set][letters[m]];
      const sx = (row.h / glyph.h) * row.stretch * size[m];
      const sy = (row.h / glyph.h) * vy * size[m];
      const letterHash = hash(`${title}~${m}`);
      const lean = ((wobble || 0) * (((letterHash % 13) - 6) / 6) * Math.PI) / 180;
      const cos = Math.cos(lean);
      const sin = Math.sin(lean);
      const cx = x + (glyph.w * sx) / 2;
      const cy =
        y +
        row.h * vy * hold[m] +
        (wobble ? (row.h * 0.012 * wobble * (((letterHash >>> 5) % 5) - 2)) / 2 : 0);
      const halfW = glyph.w / 2;
      const held = glyph.h * hold[m];
      out += glyph.between[0];
      for (let p = 0; p < glyph.xs.length; p++) {
        const px = (glyph.xs[p] - halfW) * sx;
        const py = (glyph.ys[p] - held) * sy;
        out += `${tenth(cx + px * cos - py * sin)} ${tenth(cy + px * sin + py * cos)}${glyph.between[p + 1]}`;
      }
      out += " ";
      x += glyph.w * sx + gap + (wordEnd[m + 1] && m + 1 < row.to ? space : 0);
    }
    y += row.h * vy + gap;
  }
  return out;
}

export type PosterWork = {
  title: string;
  year?: number | null;
  /** The first genre as stored, or the first two with a space between: "sci-fi thriller". */
  genre?: string | null;
  kind?: PosterKind;
};

export type PosterSpec = {
  width: number;
  height: number;
  ground: string;
  ink: string;
  /** The title's outlines; empty when it has no Latin letters or digits. */
  letters: string;
  /** The wash across the ground, as a CSS background; empty when the ground is plain. */
  wash: string;
  /** The screen inside the letters, a name that every poster with the same screen shares, and its color. */
  screen: string;
  screenId: string;
  screenFill: string;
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
  const stamp = oklch(stampHex);
  const [first, second] = (work.genre ?? "").split(" ");
  const genre = GENRE[first] ?? [0, 1, 0, stamp[2], 1, 1];
  // What a series shares comes from this; a title on its own is a series of one.
  const look = hash(seriesOf(work.title));
  const tint = Math.round((((look % 21) - 10) / 10) * POSTER.tint);
  const hue = Math.round(stamp[2] + genre[0] * POSTER.spread + tint + 360) % 360;
  const chroma = Math.max(stamp[1], 0.11) * genre[1] * POSTER.vivid;
  const dark = theme === "dark";
  const ok = (l: number, c: number, hh: number) => `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${hh})`;
  const pitch = tenth((width > 60 ? Math.max(5.5, 0.069 * width) : 3.6) * 1.5 * POSTER.pitch);
  const turn =
    POSTER.decadeTurns && work.year
      ? Math.min(7, Math.max(0, Math.floor((work.year - 1950) / 10)))
      : (look >>> 17) % 8;
  const shape = POSTER.shapes ? SHAPE[work.kind ?? "movie"] : "dots";
  const size = POSTER.lettersScreen;
  const temper = POSTER.temperament ? genre : [0, 0, 0, 0, 1, 1];
  const groundL = (dark ? 0.29 - POSTER.contrast : 0.81 + POSTER.contrast) + genre[2];
  return {
    width,
    height,
    ground: ok(groundL, chroma * 0.42, hue),
    // Nothing of the kind or the genre in it: a film and a show of one series match. It fades
    // to nothing, so the kind's own ground is what the far corner shows.
    wash: POSTER.wash
      ? `linear-gradient(${25 + 45 * ((look >>> 3) & 7)}deg, ${ok(
          dark ? 0.29 + POSTER.wash : 0.81 - POSTER.wash,
          0.12 * POSTER.vivid,
          look % 360,
        )}, transparent 85%)`
      : "",
    ink: ok((dark ? 0.73 + POSTER.contrast : 0.4 - POSTER.contrast) + genre[2], chroma * 0.66, hue),
    letters: fitTitle(work.title, width, height, POSTER.wobble * temper[4], temper[5]),
    screen: growScreen(width, height, pitch, turn, size, shape),
    screenId: `screen-${shape}-${width}-${Math.round(pitch * 10)}-${turn}-${Math.round(size * 100)}`,
    // The second genre's color; with none, the kind's own, so the kind is never lost.
    screenFill: ok(
      dark ? 0.52 : 0.6,
      Math.max(stamp[1], 0.12) * POSTER.vivid,
      Math.round(GENRE[second]?.[3] ?? stamp[2]),
    ),
    gradient: `linear-gradient(180deg, rgba(255,255,255,${(POSTER.soft * 0.007).toFixed(3)}) 0%, rgba(255,255,255,0) 45%, rgba(0,0,0,0) 55%, rgba(0,0,0,${(POSTER.soft * 0.01).toFixed(3)}) 100%)`,
  };
}
