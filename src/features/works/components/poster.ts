/**
 * The drawn poster a title wears until the catalog has images (design/README.md, "Posters"):
 * its title in capitals, centered, on a ground in a deep tone of its kind's color. What the
 * sheet says about the title:
 *
 * - its kind: the color, and the shape of the marks on the ground (dots, lines, slashes and so on);
 * - its first genre: the face the title is set in, and a small move of the hue;
 * - its second genre: the hue of the marks, halfway. With none, they lean to the kind's own;
 * - its decade: the side the marks grow from;
 * - its series: titles that start alike ("Star Wars: …", "Toy Story 2") share a tint and the
 *   wash across the ground (its corner, and which side of the kind's hue it leans to).
 *
 * Everything is a pure function of the inputs; nothing is stored, and nothing is looked up.
 * A screen does not depend on the title, so each is worked out once and shared.
 *
 * Ported from design/reference/poster/letters.js, the design of 2026-12-19.
 */
import faceData from "./poster-faces.json";

/** One decimal is a tenth of a pixel: finer than a poster is ever drawn. */
const tenth = (v: number) => Math.round(v * 10) / 10;

/**
 * The first genre picks a mood, and the mood picks the face the title is set in. Every genre
 * the catalog knows is here once (a test holds that); one that is not is plain.
 */
export const MOODS = {
  tender: "romance drama slice-of-life soap lifestyle musical rnb jazz blues visual-novel",
  epic: "fantasy adventure history biography war western classical folk gospel world rpg country",
  future: "sci-fi mecha technology science electronic simulation strategy experimental shooter mmo",
  dark: "thriller horror crime mystery stealth survival metal roguelike punk",
  playful:
    "comedy family casual party platformer puzzle rhythm sandbox variety game-show talk-show reality educational reggae latin pop",
  loud: "action superhero sport racing fighting rock hip-hop gaming",
  plain: "documentary news society business health arts film-tv tabletop music soundtrack",
} as const;
export type Mood = keyof typeof MOODS;
const MOOD_OF: Record<string, Mood> = {};
for (const [mood, genres] of Object.entries(MOODS)) {
  for (const genre of genres.split(" ")) MOOD_OF[genre] = mood as Mood;
}
export const moodOf = (genre?: string | null): Mood =>
  MOOD_OF[(genre ?? "").split(" ")[0]] ?? "plain";

/**
 * What the layout knows of a face: how far each letter advances, what to add between a pair,
 * and how tall a capital is, in thousandths of the letter size. The page draws the letters
 * with the face's font file (fonts.css); these numbers are cut from the same face
 * (`bun run poster:faces`), so a title is placed here as it will be drawn.
 */
type Face = { cap: number; advance: Record<string, number>; kern: Record<string, number> };
const FACES = Object.fromEntries(
  Object.entries(faceData).map(([mood, { cap, chars, advances, kerning }]) => {
    const widths = advances.split(" ");
    const face: Face = { cap, advance: {}, kern: {} };
    Array.from(chars).forEach((ch, i) => {
      face.advance[ch] = Number(widths[i]);
    });
    for (const pair of kerning.split(" ")) face.kern[pair.slice(0, 2)] = Number(pair.slice(2));
    return [mood, face];
  }),
) as Record<Mood, Face>;
/**
 * Per genre: hue offset (-1..1), chroma multiplier, lightness offset, hue of its marks.
 * Every slug of catalog/genres.ts has a row; a test holds the two lists together.
 */
const GENRE: Record<string, [number, number, number, number]> = {
  drama: [-0.3, 0.8, -0.01, 255],
  comedy: [0.8, 1.15, 0.02, 95],
  action: [0.4, 1.15, 0, 30],
  adventure: [0.6, 1.1, 0, 70],
  thriller: [-0.8, 0.7, -0.04, 25],
  fantasy: [-1, 1, -0.01, 305],
  "sci-fi": [1, 0.95, -0.02, 215],
  crime: [-0.6, 0.65, -0.04, 50],
  romance: [-0.7, 1.05, 0.02, 5],
  horror: [-0.9, 0.75, -0.06, 20],
  mystery: [-0.5, 0.7, -0.03, 280],
  musical: [0.7, 1.2, 0.02, 330],
  documentary: [0.1, 0.6, 0, 200],
  biography: [-0.1, 0.7, 0, 60],
  history: [-0.2, 0.7, -0.01, 45],
  war: [-0.4, 0.6, -0.03, 120],
  western: [-0.4, 0.85, -0.01, 55],
  family: [0.5, 1.1, 0.03, 135],
  superhero: [0.9, 1.25, 0.01, 10],
  sport: [0.3, 1.1, 0.01, 145],
  "slice-of-life": [0.2, 0.9, 0.03, 160],
  mecha: [0.9, 0.9, -0.02, 230],
  soap: [-0.6, 0.95, 0.02, 340],
  reality: [0.5, 1.1, 0.02, 40],
  "game-show": [0.8, 1.2, 0.02, 60],
  "talk-show": [0.2, 0.9, 0.01, 210],
  variety: [0.7, 1.15, 0.02, 300],
  news: [0, 0.6, 0, 220],
  music: [0.6, 1.15, 0.01, 320],
  educational: [0.2, 0.8, 0.02, 180],
  rpg: [-0.9, 1, -0.01, 290],
  strategy: [-0.2, 0.75, -0.01, 190],
  simulation: [0.2, 0.85, 0.01, 170],
  shooter: [0.5, 1, -0.03, 15],
  platformer: [0.8, 1.2, 0.02, 100],
  racing: [0.7, 1.15, 0, 0],
  puzzle: [0.3, 1, 0.02, 265],
  fighting: [0.6, 1.2, -0.01, 20],
  stealth: [-0.8, 0.6, -0.05, 240],
  survival: [-0.6, 0.7, -0.04, 110],
  sandbox: [0.3, 1, 0.01, 150],
  casual: [0.5, 1.1, 0.03, 130],
  rhythm: [0.8, 1.25, 0.02, 315],
  party: [0.9, 1.25, 0.03, 80],
  "visual-novel": [-0.5, 0.9, 0.02, 350],
  mmo: [-0.3, 0.95, 0, 250],
  roguelike: [-0.7, 0.85, -0.03, 300],
  lifestyle: [0.3, 0.95, 0.03, 25],
  tabletop: [-0.2, 0.8, 0, 35],
  // Music and podcasts: first guesses, to be tuned on /dev/posters with real titles.
  rock: [0.4, 1.1, -0.02, 20],
  pop: [0.7, 1.2, 0.03, 330],
  jazz: [-0.4, 0.85, -0.02, 265],
  "hip-hop": [0.5, 1.1, -0.01, 45],
  electronic: [1, 1.1, -0.01, 190],
  metal: [-0.9, 0.6, -0.06, 15],
  punk: [0.8, 1.25, 0, 100],
  country: [-0.3, 0.85, 0.01, 60],
  folk: [-0.2, 0.75, 0.01, 130],
  rnb: [-0.6, 1.05, 0, 300],
  blues: [-0.5, 0.8, -0.03, 240],
  classical: [-0.1, 0.6, 0.01, 50],
  reggae: [0.3, 1.1, 0.01, 140],
  latin: [0.6, 1.2, 0.02, 30],
  soundtrack: [0.1, 0.8, -0.01, 210],
  gospel: [0.2, 0.9, 0.03, 80],
  world: [0.4, 1, 0.01, 165],
  experimental: [-0.8, 0.7, -0.03, 285],
  society: [0, 0.8, 0.01, 175],
  technology: [0.9, 0.9, -0.01, 225],
  science: [0.8, 0.85, 0, 200],
  business: [-0.1, 0.65, -0.01, 245],
  health: [0.3, 0.95, 0.03, 150],
  arts: [-0.5, 1, 0.01, 315],
  "film-tv": [-0.2, 0.9, -0.01, 260],
  gaming: [0.9, 1.15, 0, 120],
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

/** Every number a poster can be tuned by. A change here changes every poster. Shares are of the sheet's width unless they say otherwise. */
export const POSTER = {
  /** Extra space after every letter, as a share of the letter size. */
  tracking: 0.03,
  /** Baseline to baseline, as a share of the letter size. */
  lead: 1.1,
  /** Clear space at each side of the title. */
  margin: 0.09,
  /** The most of the sheet's height the rows may take. */
  tallest: 0.64,
  /** The largest letter size. */
  biggest: 0.32,
  /** The readable floor: under this a way of breaking the title is dropped while a bigger one exists. */
  smallest: 0.105,
  /** And a way under this share of the biggest way's size is always dropped. */
  half: 0.5,
  /**
   * Degrees of hue the first genre may move the kind's color. Siblings sit 6 to 30 degrees
   * apart (anime and manga, movie and TV): the face says the genre, so the color can say the kind.
   */
  spread: 18,
  /** Degrees of hue a series may tint its titles, so they read as a set. 0 is none. */
  tint: 8,
  /**
   * A soft wash of color across the ground from one corner, the same on every title of a
   * series: how much lighter than a ground it starts. 0 leaves the ground plain.
   */
  wash: 0.18,
  /** The wash's hue sits within this many degrees of the kind's, either side. */
  washSpread: 50,
  /** The letters' chroma and the ground's, times what the kind and genre give. */
  lettersChroma: 1.2,
  groundChroma: 1.15,
  /** How far the marks' hue sits from the sheet's toward the second genre's. */
  marksToward: 0.5,
  /** How big the kind's marks on the ground grow. 0 is no marks. */
  marksSize: 0.75,
  /** The kind picks the marks' shape. Off, every screen is dots. */
  shapes: true,
  /**
   * The decade turns the screen: its marks grow from another side for each, an eighth of a turn
   * a decade from the 1950s and before to the 2020s. Off, or with no year, the title picks.
   */
  decadeTurns: true,
  /** The screen's coarseness. */
  pitch: 0.85,
  /** The light from above: how strong the sheen at the top and the shade at the foot are. */
  soft: 1,
  /** How strong every color on the sheet is. 1 is the kind's own color; 0 is gray. */
  vivid: 0.95,
  /** Pushes the letters lighter and the ground darker by this much lightness. */
  contrast: -0.01,
};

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

/** Signs no face has, as the nearest it does have. */
const FOLD: Record<string, string> = {
  Ł: "L",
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
const FOLDED = /[ŁĐÐÞƏ×[\]{}~·]/g;
/** Ordinal signs, superscripts, subscripts and fractions, set as the letters they stand for: "8½" is "81/2". */
const SMALL = /[ªº¹²³⁰ⁱ⁴-⁹ⁿ₀-₉™¼½¾⅐-⅞]/g;
/** A row should not end on one of these. */
const JOINING = /^(A|AN|AND|AT|BY|FOR|IN|OF|ON|OR|THE|TO)$/;
const plainOf = (ch: string) => ch.normalize("NFD")[0];

/**
 * A title as a face can set it: capitals, plain quotes and dashes, an accent kept where the
 * face has the letter and dropped where it has not, and a space for anything it has no sign for.
 */
function clean(face: Face, title: string): string {
  const text = title
    .normalize("NFC")
    .replace(SMALL, (sign) => sign.normalize("NFKD").replace("⁄", "/"))
    .toUpperCase()
    .replace(FOLDED, (sign) => FOLD[sign])
    .replace(/[‘’`´]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐‑‒–—]/g, "-")
    .replace(/…/g, "...");
  let out = "";
  for (const ch of text) {
    if (face.advance[ch] !== undefined) out += ch;
    else out += face.advance[plainOf(ch)] === undefined ? " " : plainOf(ch);
  }
  return out.replace(/\s+/g, " ").trim();
}

/** Each letter's place along a row, and the row's width, in letter sizes. An accented capital kerns as its plain letter. */
function run(face: Face, text: string): { at: number[]; width: number } {
  const at: number[] = [];
  let x = 0;
  for (let i = 0; i < text.length; i++) {
    if (i) x += (face.kern[plainOf(text[i - 1]) + plainOf(text[i])] ?? 0) / 1000;
    at.push(x);
    x += face.advance[text[i]] / 1000 + POSTER.tracking;
  }
  return { at, width: x - (text.length ? POSTER.tracking : 0) };
}

type Way = { size: number; rows: string[]; score: number };

/**
 * A title broken into rows of whole words. Every way of breaking it is tried, each at the
 * largest size that fits the box. Bigger letters score higher. A way is marked down for a word
 * alone on its row (in a title of three words or more), more so when every row is one word;
 * for rows of very different widths; and for a row that ends on a small joining word. A break
 * after a colon, comma or dash is marked up. A way that sets the letters under `half` of the
 * biggest way's size, or under the readable floor while a bigger way exists, is dropped.
 */
function breakRows(
  face: Face,
  words: string[],
  maxW: number,
  maxH: number,
  top: number,
  floor: number,
): Way {
  const n = words.length;
  const space = face.advance[" "] / 1000 + POSTER.tracking;
  const widths = words.map((word) => run(face, word).width);
  // Past nine words there are too many ways to try: break wherever a row passes its share of the whole.
  const every = n <= 9;
  const share = widths.reduce((sum, width) => sum + width + space, 0) / Math.ceil(n / 3);
  const tried: Way[] = [];
  let biggest = 0;
  for (let mask = 0; mask < (every ? 1 << (n - 1) : 1); mask++) {
    const rows: string[] = [];
    let start = 0;
    let width = 0;
    let singles = 0;
    let widest = 0;
    let narrowest = Number.POSITIVE_INFINITY;
    let marks = 1;
    for (let i = 0; i < n; i++) {
      width += widths[i] + (i > start ? space : 0);
      const last = i === n - 1;
      if (!(last || (every ? (mask >> i) & 1 : width > share))) continue;
      if (i === start) singles++;
      if (!last && /[:,;-]$/.test(words[i])) marks *= 1.12;
      if (!last && JOINING.test(words[i])) marks *= 0.9;
      widest = Math.max(widest, width);
      narrowest = Math.min(narrowest, width);
      rows.push(words.slice(start, i + 1).join(" "));
      start = i + 1;
      width = 0;
    }
    const size = Math.min(top, maxW / widest, maxH / (rows.length * POSTER.lead));
    const alone = n >= 3 ? 0.8 ** singles * (singles === rows.length ? 0.85 : 1) : 1;
    biggest = Math.max(biggest, size);
    tried.push({ size, rows, score: size * marks * alone * (0.8 + (0.2 * narrowest) / widest) });
  }
  return tried
    .filter((way) => way.size >= biggest * POSTER.half && way.size >= Math.min(biggest, floor))
    .sort((a, b) => b.score - a.score)[0];
}

/** A title set on a sheet: its face, the letter size, and each row with every letter's place and its baseline. */
export type PosterLetters = {
  face: Mood;
  size: number;
  rows: { text: string; x: string; y: number }[];
};

/**
 * The title in capitals, in the face of its first genre, on balanced rows of whole words,
 * centered both ways on a sheet `pw` wide and `ph` tall. Nothing when the title has no Latin
 * letters or digits: it is then set in its own script (poster-native.ts).
 */
export function setTitle(
  title: string,
  genre: string | null | undefined,
  pw: number,
  ph: number,
): PosterLetters | null {
  const mood = moodOf(genre);
  const face = FACES[mood];
  const text = clean(face, title);
  if (!/[A-Z0-9]/.test(text.normalize("NFD"))) return null;
  const { size, rows } = breakRows(
    face,
    text.split(" "),
    pw * (1 - 2 * POSTER.margin),
    ph * POSTER.tallest,
    pw * POSTER.biggest,
    pw * POSTER.smallest,
  );
  const cap = (face.cap / 1000) * size;
  const first = (ph - ((rows.length - 1) * size * POSTER.lead + cap)) / 2 + cap;
  return {
    face: mood,
    size: Math.round(size * 100) / 100,
    rows: rows.map((row, i) => {
      const { at, width } = run(face, row);
      const left = (pw - width * size) / 2;
      return {
        text: row,
        x: at.map((place) => tenth(left + place * size)).join(" "),
        y: tenth(first + i * size * POSTER.lead),
      };
    }),
  };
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
  /** The color of the letters. */
  ink: string;
  /** The title as set; nothing when it has no Latin letters or digits. */
  letters: PosterLetters | null;
  /** The wash across the ground, as a CSS background; empty when the ground is plain. */
  wash: string;
  /** The kind's marks on the ground, a name that every poster with the same screen shares, and their color. */
  screen: string;
  screenId: string;
  screenFill: string;
  gradient: string;
};

/** From one hue a share of the way to another, the short way round the wheel. */
const toward = (from: number, to: number, share: number) =>
  from + (((((to - from) % 360) + 540) % 360) - 180) * share;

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
  const genre = GENRE[first] ?? [0, 1, 0, stamp[2]];
  // What a series shares comes from this; a title on its own is a series of one.
  const look = hash(seriesOf(work.title));
  const tint = (((look % 21) - 10) / 10) * POSTER.tint;
  const hue = stamp[2] + genre[0] * POSTER.spread + tint;
  const chroma = Math.max(stamp[1], 0.11) * genre[1] * POSTER.vivid;
  const dark = theme === "dark";
  // The light theme is not designed: it follows the dark one's rules, turned over.
  const lighter = dark ? 1 : -1;
  const ok = (l: number, c: number, h: number) =>
    `oklch(${l.toFixed(3)} ${Math.min(c, 0.23).toFixed(3)} ${Math.round(((h % 360) + 360) % 360)})`;
  const pitch = tenth((width > 60 ? Math.max(5.5, 0.069 * width) : 3.6) * 1.5 * POSTER.pitch);
  const turn =
    POSTER.decadeTurns && work.year
      ? Math.min(7, Math.max(0, Math.floor((work.year - 1950) / 10)))
      : (look >>> 17) % 8;
  const shape = POSTER.shapes ? SHAPE[work.kind ?? "movie"] : "dots";
  const size = POSTER.marksSize;
  const groundL = (dark ? 0.29 - POSTER.contrast : 0.81 + POSTER.contrast) + genre[2];
  const inkL = (dark ? 0.73 + POSTER.contrast : 0.4 - POSTER.contrast) + genre[2];
  return {
    width,
    height,
    ground: ok(groundL, chroma * 0.42 * POSTER.groundChroma, hue),
    // Nothing of the genre in it, and of the kind only the side of the wheel: a film and a
    // show of one series lean the same way. It fades to nothing, so the kind's own ground is
    // what the far corner shows.
    wash: POSTER.wash
      ? `linear-gradient(${25 + 45 * ((look >>> 3) & 7)}deg, ${ok(
          dark ? 0.29 + POSTER.wash : 0.81 - POSTER.wash,
          0.12 * POSTER.vivid,
          stamp[2] + ((look % 360) / 180 - 1) * POSTER.washSpread,
        )}, transparent 85%)`
      : "",
    ink: ok(
      inkL + lighter * (POSTER.lettersChroma - 1) * 0.12,
      chroma * 0.66 * POSTER.lettersChroma,
      hue,
    ),
    letters: setTitle(work.title, work.genre, width, height),
    screen: growScreen(width, height, pitch, turn, size, shape),
    screenId: `screen-${shape}-${width}-${Math.round(pitch * 10)}-${turn}-${Math.round(size * 100)}`,
    // On the ground, a step lighter than it, its hue halfway to the second genre's; with no
    // second genre, halfway back to the kind's own.
    screenFill: ok(
      groundL + lighter * 0.04,
      chroma * 0.4,
      toward(hue, GENRE[second]?.[3] ?? stamp[2], POSTER.marksToward),
    ),
    gradient: `linear-gradient(180deg, rgba(255,255,255,${(POSTER.soft * 0.007).toFixed(3)}) 0%, rgba(255,255,255,0) 45%, rgba(0,0,0,0) 55%, rgba(0,0,0,${(POSTER.soft * 0.01).toFixed(3)}) 100%)`,
  };
}
