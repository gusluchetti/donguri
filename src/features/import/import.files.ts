/**
 * Reads a file somebody took out of another service, in their browser: the file itself is never
 * sent anywhere. What wraps it is undone by import.formats.ts, and what it says is read by its
 * service's reader in import.readers.ts.
 */
import type { ImportRow, ImportSource } from "./import";
import { inflate, unzip } from "./import.formats";
import {
  readGoodreads,
  readImdb,
  readLetterboxd,
  readMyAnimeList,
  readOpml,
  readSpotify,
  readStoryGraph,
  readTrakt,
} from "./import.readers";

export interface ReadFile {
  source: ImportSource;
  rows: ImportRow[];
}

/** A file this can read nothing from. */
export class UnknownFile extends Error {}

/** What only one service writes in its file, and that service's reader. */
const TEXTS: [marks: RegExp, source: ImportSource, read: (text: string) => ImportRow[]][] = [
  [/<myanimelist>/i, "myanimelist", readMyAnimeList],
  [/<opml\b/i, "podcasts", readOpml],
  [/^[^\r\n]*\bConst\b[^\r\n]*\bTitle Type\b/, "imdb", readImdb],
  [/^[^\r\n]*\bBook Id\b[^\r\n]*\bExclusive Shelf\b/, "goodreads", readGoodreads],
  [/^[^\r\n]*\bISBN\/UID\b[^\r\n]*\bRead Status\b/, "storygraph", readStoryGraph],
  [/^\s*\{[\s\S]*"albums"\s*:/, "spotify", readSpotify],
];

function readText(text: string): ReadFile {
  const kind = TEXTS.find(([marks]) => marks.test(text));
  if (!kind) throw new UnknownFile("no reader knows this file");
  const [, source, read] = kind;
  return { source, rows: read(text) };
}

function readFiles(files: Map<string, string>): ReadFile {
  const names = [...files.keys()];
  const library = names.find((name) => name.endsWith("YourLibrary.json"));
  if (library) return readText(files.get(library) ?? "");
  if (names.some((name) => /(^|\/)(watched|watchlist|diary|ratings|reviews)\.csv$/.test(name))) {
    return { source: "letterboxd", rows: readLetterboxd(files) };
  }
  if (files.size === 1 && !names[0].endsWith(".json")) return readText(files.get(names[0]) ?? "");
  return { source: "trakt", rows: readTrakt(files) };
}

/** What a file holds, whichever service it is from: it says so itself. */
export async function readFile(file: File): Promise<ReadFile> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const text = (from: Uint8Array) => new TextDecoder().decode(from);
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  const isGzip = bytes[0] === 0x1f && bytes[1] === 0x8b;
  const plain = isZip ? "" : text(isGzip ? await inflate(bytes, "gzip") : bytes);
  // One list of a Letterboxd zip, by itself: only its name says which list it is.
  const isList = /^[^\r\n]*\bLetterboxd URI\b/.test(plain);
  const read = isZip
    ? readFiles(await unzip(bytes))
    : isList
      ? readFiles(new Map([[file.name, plain]]))
      : readText(plain);
  if (!read.rows.length) throw new UnknownFile("nothing in it is known");
  return read;
}
