/**
 * The picture a shared card's link unfolds into where it is pasted: the acorn, the name and
 * three lines, 1200 by 630, as a PNG. Sites that show link previews take no SVG.
 *
 * Drawn here, point by point: the image the server runs from carries no node_modules, so no
 * image library and no fonts. The letters are outlines of the pages' own two faces, kept in
 * share-glyphs.json (scripts/share-glyphs.py writes it). All lower case, by Gustavo's choice.
 * Colors are the design tokens.
 */
import { deflateSync } from "node:zlib";
import tokens from "../../../design/tokens.json";
import { cardName, type SharedCard, type SharedYear } from "./share";
import faces from "./share-glyphs.json";

const W = 1200;
const H = 630;
const MARGIN = 80;
/** Rows a pixel row is sampled at; across, an edge's cover of a pixel is exact. */
const SUB = 4;

type Rgb = [number, number, number];
/** One color, or one per row (a gradient down the shape). */
type Paint = Rgb | ((y: number) => Rgb);
/** A closed outline as x, y, x, y… */
type Outline = number[];

function color(name: string): Rgb {
  const token = tokens.color.tokens.find((t) => t.name === name);
  if (!token) throw new Error(`no color token named ${name}`);
  const hex = token.value.dark;
  return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as Rgb;
}

/** How many numbers each command takes. H and V give one: the x or the y of a straight run. */
const NUMBERS = { M: 2, L: 2, H: 1, V: 1, Q: 4, C: 6, Z: 0 } as const;
const CURVE_STEPS = 10;

/** Adds to an outline the way from `at` through the points in `n`, and says where it ends. */
function curveTo(
  outline: Outline,
  at: [number, number],
  n: number[],
  place: (x: number, y: number) => [number, number],
): [number, number] {
  const points = n.length / 2;
  const steps = points === 1 ? 1 : CURVE_STEPS;
  for (let step = 1; step <= steps; step++) {
    const t = step / steps;
    const u = 1 - t;
    // Bernstein weights of the start, the control points and the end.
    const weights =
      points === 1
        ? [0, 1]
        : points === 2
          ? [u * u, 2 * u * t, t * t]
          : [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    let x = weights[0] * at[0];
    let y = weights[0] * at[1];
    for (let i = 0; i < points; i++) {
      x += weights[i + 1] * n[i * 2];
      y += weights[i + 1] * n[i * 2 + 1];
    }
    outline.push(...place(x, y));
  }
  return [n[n.length - 2], n[n.length - 1]];
}

/**
 * A path of M, L, H, V, Q, C and Z with absolute points, as straight-edged outlines, each point moved
 * by `place`.
 */
function outlines(path: string, place: (x: number, y: number) => [number, number]): Outline[] {
  const out: Outline[] = [];
  let at: [number, number] = [0, 0];
  for (const [, command, rest] of path.matchAll(/([MLHVQCZ])([^MLHVQCZ]*)/g)) {
    const all = (rest.match(/-?[\d.]+/g) ?? []).map(Number);
    const count = NUMBERS[command as keyof typeof NUMBERS];
    if (count ? all.length % count : all.length) throw new Error(`bad path near ${command}${rest}`);
    if (command === "M") out.push([]);
    const outline = out[out.length - 1];
    // A command's numbers may come several times over: each set is the command again.
    for (let set = 0; set < all.length; set += count) {
      let n = all.slice(set, set + count);
      if (command === "H") n = [n[0], at[1]];
      if (command === "V") n = [at[0], n[0]];
      at = curveTo(outline, at, n, place);
    }
  }
  return out;
}

type Edge = [number, number, number, number];

/** Adds to `cover` how much of each pixel the shape covers along one line across it. */
function coverLine(edges: Edge[], line: number, cover: Float32Array): void {
  const hits: [number, number][] = [];
  for (const [x0, y0, x1, y1] of edges) {
    if (y0 <= line === y1 <= line) continue;
    hits.push([x0 + ((line - y0) / (y1 - y0)) * (x1 - x0), y1 > y0 ? 1 : -1]);
  }
  hits.sort((a, b) => a[0] - b[0]);
  let winding = 0;
  let from = 0;
  for (const [x, turn] of hits) {
    if (winding === 0) from = x;
    winding += turn;
    if (winding !== 0) continue;
    const a = Math.max(0, from);
    const b = Math.min(W, x);
    for (let px = Math.floor(a); px < b; px++) {
      cover[px] += (Math.min(b, px + 1) - Math.max(a, px)) / SUB;
    }
  }
}

/** Fills outlines onto the picture, nonzero winding, with soft edges. */
function fill(pixels: Uint8Array, shapes: Outline[], paint: Paint): void {
  const edges: Edge[] = [];
  let top = H;
  let bottom = 0;
  for (const shape of shapes) {
    for (let i = 0; i < shape.length; i += 2) {
      const j = (i + 2) % shape.length;
      if (shape[i + 1] === shape[j + 1]) continue;
      edges.push([shape[i], shape[i + 1], shape[j], shape[j + 1]]);
      top = Math.min(top, shape[i + 1]);
      bottom = Math.max(bottom, shape[i + 1]);
    }
  }
  const cover = new Float32Array(W);
  for (let y = Math.max(0, Math.floor(top)); y < Math.min(H, Math.ceil(bottom)); y++) {
    cover.fill(0);
    for (let sub = 0; sub < SUB; sub++) coverLine(edges, y + (sub + 0.5) / SUB, cover);
    const [r, g, b] = typeof paint === "function" ? paint(y) : paint;
    for (let px = 0; px < W; px++) {
      const a = Math.min(1, cover[px]);
      if (a <= 0) continue;
      const at = (y * W + px) * 3;
      pixels[at] += (r - pixels[at]) * a;
      pixels[at + 1] += (g - pixels[at + 1]) * a;
      pixels[at + 2] += (b - pixels[at + 2]) * a;
    }
  }
}

const rect = (x: number, y: number, w: number, h: number): Outline => [
  x,
  y,
  x + w,
  y,
  x + w,
  y + h,
  x,
  y + h,
];

type Face = { em: number; glyphs: Record<string, [advance: number, outline: string]> };
const FACES = faces as unknown as Record<"serif" | "sans", Face>;

/** The smallest a line too long for its room is set, as a share of its size: past it, it is cut. */
const SMALLEST = 0.6;

/**
 * Writes a line in lower case from x, with its baseline at y. A line too long for `room` is
 * set smaller on the same baseline, and one still too long ends in "…". A letter the face
 * lacks is left out; a line with none it has is a dash.
 */
function write(
  pixels: Uint8Array,
  face: Face,
  text: string,
  [x, y]: [number, number],
  size: number,
  room: number,
  paint: Paint,
): void {
  let letters = Array.from(text.toLowerCase()).flatMap((letter) =>
    face.glyphs[letter] ? [face.glyphs[letter]] : [],
  );
  if (!letters.some(([, outline]) => outline)) letters = [face.glyphs["–"] ?? face.glyphs["-"]];
  const widthOf = (line: typeof letters) => line.reduce((sum, [advance]) => sum + advance, 0);
  const widest = room / ((size * SMALLEST) / face.em);
  if (widthOf(letters) > widest) {
    const more = face.glyphs["…"];
    while (letters.length && widthOf(letters) + more[0] > widest) letters.pop();
    letters.push(more);
  }
  const k = Math.min(size / face.em, room / widthOf(letters));
  let start = x;
  for (const [advance, outline] of letters) {
    const from = start;
    fill(
      pixels,
      outlines(outline, (gx, gy) => [from + gx * k, y + gy * k]),
      paint,
    );
    start += advance * k;
  }
}

/** The mark of components/AcornMark.tsx, in its 32-unit box, with absolute points. */
const ACORN = {
  stem: "M14.3 1.5 L17.7 1.5 L17.7 8 L14.3 8 Z",
  cap: "M3.5 17.5 C3.5 12 9 7.5 16 7.5 C23 7.5 28.5 12 28.5 17.5 L28.5 19 L3.5 19 Z",
  nut: "M6.5 21 L25.5 21 L25.5 22 C25.5 26.5 22 29.5 17.5 30.5 L16 31.7 L14.5 30.5 C10 29.5 6.5 26.5 6.5 22 Z",
};

function acorn(pixels: Uint8Array, x: number, y: number, size: number): void {
  const k = size / 32;
  const place = (px: number, py: number): [number, number] => [x + px * k, y + py * k];
  // The stem leans 14 degrees about 16, 8.
  const lean = (14 * Math.PI) / 180;
  const leaning = (px: number, py: number) =>
    place(
      16 + (px - 16) * Math.cos(lean) - (py - 8) * Math.sin(lean),
      8 + (px - 16) * Math.sin(lean) + (py - 8) * Math.cos(lean),
    );
  const ink = color("ink");
  fill(pixels, outlines(ACORN.stem, leaning), ink);
  fill(pixels, outlines(ACORN.cap, place), ink);
  const [top, bottom] = [color("accent-top"), color("accent-bottom")];
  fill(pixels, outlines(ACORN.nut, place), (row) => {
    const t = Math.min(1, Math.max(0, (row - (y + 21 * k)) / (10.7 * k)));
    return top.map((v, i) => v + (bottom[i] - v) * t) as Rgb;
  });
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xed_b8_83_20 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function chunk(type: string, data: Uint8Array): Buffer {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  let crc = 0xff_ff_ff_ff;
  for (const byte of body) crc = CRC[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE((crc ^ 0xff_ff_ff_ff) >>> 0, body.length + 4);
  return out;
}

/** Rows of red, green, blue as a PNG. */
function png(pixels: Uint8Array): Uint8Array<ArrayBuffer> {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(W, 0);
  header.writeUInt32BE(H, 4);
  header.set([8, 2, 0, 0, 0], 8);
  // Each row starts with the byte that says it is written as it is.
  const rows = Buffer.alloc(H * (W * 3 + 1));
  for (let y = 0; y < H; y++)
    rows.set(pixels.subarray(y * W * 3, (y + 1) * W * 3), y * (W * 3 + 1) + 1);
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk("IHDR", header),
      chunk("IDAT", deflateSync(rows)),
      chunk("IEND", new Uint8Array(0)),
    ]),
  );
}

/** The picture of a card. */
export const sharePicture = (card: SharedCard) =>
  draw(cardName(card), [
    ["top genre", card.topGenre ?? ""],
    ["latest done", card.latest ?? ""],
    [`done in ${card.year}`, String(card.thisYear)],
  ]);

/** The picture of a year in review. */
export const shareYearPicture = (shared: SharedYear) =>
  draw(cardName(shared), [
    [`done in ${shared.year}`, String(shared.done)],
    ["top genre", shared.genres[0]?.name ?? ""],
    ["best rated", shared.best[0]?.title ?? ""],
  ]);

function draw(name: string, rows: [label: string, value: string][]): Uint8Array<ArrayBuffer> {
  const pixels = new Uint8Array(W * H * 3);
  const ground = color("bg");
  for (let i = 0; i < pixels.length; i += 3) pixels.set(ground, i);

  const ink = color("ink");
  const quiet = color("ink-3");
  const room = W - 2 * MARGIN;

  const { serif, sans } = FACES;
  acorn(pixels, MARGIN, 56, 72);
  write(pixels, serif, "donguri", [MARGIN + 88, 112], 54, room, ink);
  write(pixels, serif, name, [MARGIN, 290], 150, room, ink);
  fill(pixels, [rect(MARGIN, 352, room, 2)], color("line-strong"));

  rows.forEach(([label, value], i) => {
    const baseline = 432 + i * 70;
    write(pixels, sans, label, [MARGIN, baseline], 34, 250, quiet);
    write(pixels, serif, value, [MARGIN + 290, baseline], 54, room - 290, ink);
  });
  return png(pixels);
}
