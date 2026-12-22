/**
 * Reads a file somebody took out of another service, in their browser: the file itself is never
 * sent anywhere. Every service has one reader here, which turns its file into `ImportRow`s.
 */
import type { StatusValue, WatchedEpisodes } from "~/features/entries/entries.tracking";
import type { ImportRow, ImportSource } from "./import";

export interface ReadFile {
  source: ImportSource;
  rows: ImportRow[];
}

/** A file this can read nothing from. */
export class UnknownFile extends Error {}

// ── Wrapping: gzip, zip, CSV, XML ───────────────────────────────────────────

async function inflate(bytes: Uint8Array<ArrayBuffer>, format: "gzip" | "deflate-raw") {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The files in a zip, by name, read from the list at its end. */
export async function unzip(bytes: Uint8Array<ArrayBuffer>): Promise<Map<string, string>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06_05_4b_50) end--;
  if (end < 0) throw new UnknownFile("not a zip");
  const files = new Map<string, string>();
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left--) {
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    const head = view.getUint32(at + 42, true);
    const start = head + 30 + view.getUint16(head + 26, true) + view.getUint16(head + 28, true);
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    if (!/\.(json|csv|xml|opml)$/i.test(name)) continue;
    const packed = bytes.slice(start, start + size);
    files.set(
      name,
      new TextDecoder().decode(method === 0 ? packed : await inflate(packed, "deflate-raw")),
    );
  }
  return files;
}

/** The rows of a CSV as records keyed by its heading. */
export function readCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [[]];
  // A cell in quotes (two quotes stand for one) or a plain one, and what ends it.
  const cell = /(?:"((?:[^"]|"")*)"|([^,\r\n]*))(,|\r?\n|$)/g;
  const body = text.replace(/^\uFEFF/, "");
  for (const [all, quoted, plain, stop] of body.matchAll(cell)) {
    if (!all) break;
    rows.at(-1)?.push(quoted?.replaceAll('""', '"') ?? plain);
    if (stop !== ",") rows.push([]);
  }
  const [heading, ...rest] = rows.filter((row) => row.length > 1);
  return rest.map((row) =>
    Object.fromEntries((heading ?? []).map((name, i) => [name, row[i] ?? ""])),
  );
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plainText = (xml: string) =>
  xml
    .replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1")
    .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) =>
      name
        ? (ENTITIES[name] ?? all)
        : String.fromCodePoint(Number.parseInt(dec ?? hex, dec ? 10 : 16)),
    )
    .trim();

// ── Shared readings ─────────────────────────────────────────────────────────

/** "2024-03-02" when it is a whole, real day; files write "0000-00-00" for one not known. */
function day(value: string | undefined): string | undefined {
  const text = value?.slice(0, 10) ?? "";
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text)) ? text : undefined;
}
const whole = (value: string | undefined) => Number.parseInt(value ?? "", 10) || 0;
/** Out of ten there, out of a hundred here. No rating is written 0, or left out. */
const outOfTen = (value: string | number | undefined) => {
  const rating = Math.round(Number(value) * 10);
  return rating > 0 && rating <= 100 ? rating : null;
};

// ── MyAnimeList ─────────────────────────────────────────────────────────────

const MAL_STATUS: Record<string, StatusValue> = {
  Watching: "started",
  Reading: "started",
  Completed: "done",
  "On-Hold": "started",
  Dropped: "archived",
  "Plan to Watch": "planned",
  "Plan to Read": "planned",
};

export function readMyAnimeList(xml: string): ImportRow[] {
  return [...xml.matchAll(/<(anime|manga)>([\s\S]*?)<\/\1>/g)].flatMap(([, list, body]) => {
    const field = Object.fromEntries(
      [...body.matchAll(/<(\w+)>([\s\S]*?)<\/\1>/g)].map(([, name, value]) => [
        name,
        plainText(value),
      ]),
    );
    const status = MAL_STATUS[field.my_status];
    const isAnime = list === "anime";
    const id = isAnime ? field.series_animedb_id : field.manga_mangadb_id;
    if (!status || !id) return [];
    const done = status === "done";
    const rating = outOfTen(field.my_score);
    const again = done ? whole(isAnime ? field.my_times_watched : field.my_times_read) : 0;
    return {
      title: isAnime ? field.series_title : field.manga_title,
      year: null,
      kinds: isAnime
        ? field.series_type === "Movie"
          ? ["movie", "tv"]
          : ["tv", "movie"]
        : ["manga", "book"],
      ids: [{ source: isAnime ? "mal" : "mal_manga", value: id }],
      status,
      rating,
      times:
        status === "planned"
          ? []
          : [
              ...Array.from({ length: again }, () => ({ done: true })),
              {
                done,
                startedOn: day(field.my_start_date),
                finishedOn: done ? day(field.my_finish_date) : undefined,
                rating: rating ?? undefined,
              },
            ],
      watched: whole(isAnime ? field.my_watched_episodes : field.my_read_volumes),
      length: whole(isAnime ? field.series_episodes : field.manga_volumes) || undefined,
      note: field.my_comments || undefined,
    };
  });
}

// ── IMDb ────────────────────────────────────────────────────────────────────

const IMDB_KINDS: Record<string, ImportRow["kinds"]> = {
  movie: ["movie"],
  tvmovie: ["movie"],
  video: ["movie"],
  short: ["movie"],
  tvshort: ["movie"],
  tvspecial: ["movie", "tv"],
  tvseries: ["tv"],
  tvminiseries: ["tv"],
  videogame: ["game"],
  podcastseries: ["podcast"],
};

/** Ratings and the watchlist are two files with the same columns; one with a rating was seen. */
export function readImdb(csv: string): ImportRow[] {
  return readCsv(csv).flatMap((row) => {
    const kinds = IMDB_KINDS[(row["Title Type"] ?? "").toLowerCase().replaceAll(/[^a-z]/g, "")];
    // Single episodes are rated there too; here a rating is of the whole show.
    if (!kinds || !/^tt\d+$/.test(row.Const)) return [];
    const rating = outOfTen(row["Your Rating"]);
    return {
      title: row.Title,
      year: whole(row.Year) || null,
      kinds,
      ids: [{ source: "imdb", value: row.Const }],
      status: rating === null ? "planned" : "done",
      rating,
      times: rating === null ? [] : [{ done: true, rating }],
    };
  });
}

// ── Trakt ───────────────────────────────────────────────────────────────────

interface TraktTitle {
  title?: string;
  year?: number;
  ids?: { trakt?: number; slug?: string; imdb?: string; tmdb?: number; tvdb?: number };
}
interface TraktItem {
  movie?: TraktTitle;
  show?: TraktTitle;
  episode?: { season?: number; number?: number };
  season?: unknown;
  type?: string;
  watched_at?: string;
  last_watched_at?: string;
  rating?: number;
  seasons?: { number: number; episodes?: { number: number; last_watched_at?: string }[] }[];
}

/** A title while its lists are read: it can be in several of them. */
interface TraktSeen {
  row: ImportRow;
  days: Set<string>;
  episodes: WatchedEpisodes;
}

/** The title an item is about: itself, or the show of its episode. */
function traktRow(item: TraktItem): { key: string; row: ImportRow } | null {
  const title = item.movie ?? item.show;
  if (!title?.title) return null;
  const isMovie = !!item.movie;
  const { trakt, slug, imdb, tmdb, tvdb } = title.ids ?? {};
  const ids = [
    { source: "imdb", value: imdb },
    { source: isMovie ? "tmdb_movie" : "tmdb_tv", value: tmdb },
    { source: "tvdb", value: isMovie ? undefined : tvdb },
    { source: "trakt", value: slug && `${isMovie ? "movies" : "shows"}/${slug}` },
  ].flatMap(({ source, value }) => (value ? { source, value: String(value) } : []));
  return {
    key: `${isMovie ? "movie" : "show"} ${trakt ?? imdb ?? title.title}`,
    row: {
      title: title.title,
      year: title.year ?? null,
      kinds: [isMovie ? "movie" : "tv"],
      ids,
      status: "planned",
      rating: null,
      times: [],
    },
  };
}

/**
 * The first day an episode was watched is the one kept. Seasons numbered by year are left out:
 * no season in the catalog is.
 */
function markFirst(marked: WatchedEpisodes, season: number, episode: number, on = ""): void {
  if (season > 999 || episode > 9999) return;
  marked[season] ??= {};
  const known = marked[season][episode];
  if (!known || (on && on < known)) marked[season][episode] = on;
}

/** One play, or everything watched of a title. */
function addWatched({ row, days, episodes }: TraktSeen, item: TraktItem): void {
  const on = day(item.watched_at ?? item.last_watched_at);
  if (item.movie) {
    row.status = "done";
    // A film is listed twice: each play, and once more with its latest day.
    if (on) days.add(on);
    return;
  }
  row.status = "started";
  if (item.episode?.number !== undefined) {
    markFirst(episodes, item.episode.season ?? 1, item.episode.number, on);
    return;
  }
  for (const season of item.seasons ?? []) {
    for (const { number, last_watched_at } of season.episodes ?? []) {
      markFirst(episodes, season.number, number, day(last_watched_at));
    }
  }
}

/** The JSON lists of a zip, each with what only its file's name says. */
function traktLists(files: Map<string, string>) {
  return [...files].flatMap(([name, text]) => {
    if (!name.endsWith(".json")) return [];
    const items: unknown = JSON.parse(text);
    if (!Array.isArray(items)) return [];
    const isFavorites = /favou?rites/i.test(name);
    return { items: items as TraktItem[], isFavorites, isWanted: /watchlist/i.test(name) };
  });
}

/**
 * A zip of JSON lists: every play, what was watched, ratings, the watchlist. Items say by their
 * fields what they are; only the watchlist and the favorites need their file's name.
 */
export function readTrakt(files: Map<string, string>): ImportRow[] {
  const seen = new Map<string, TraktSeen>();
  for (const { items, isFavorites, isWanted } of traktLists(files)) {
    for (const item of items) {
      const isPlay = !!(item.watched_at || item.last_watched_at);
      // A rating of one season or one episode has no place here; a play of one does.
      const isPart = !isPlay && (item.type === "episode" || item.type === "season");
      const found = traktRow(item);
      if (!found || isPart || !(isPlay || item.rating || isFavorites || isWanted)) continue;
      const into = seen.get(found.key) ?? { row: found.row, days: new Set(), episodes: {} };
      seen.set(found.key, into);
      if (isFavorites) into.row.isFavorite = true;
      if (isPlay) addWatched(into, item);
      else if (item.rating) into.row.rating = outOfTen(item.rating);
    }
  }

  return [...seen.values()].map(({ row, days, episodes }) => {
    if (row.status === "planned" && row.rating !== null) row.status = "done";
    if (row.status === "planned") return row;
    if (Object.keys(episodes).length) return { ...row, episodes };
    const times = [...days].sort().map((finishedOn) => ({ done: true, finishedOn }));
    return { ...row, times: times.length ? times : [{ done: true }] };
  });
}

// ── Podcasts (OPML) ─────────────────────────────────────────────────────────

/** A feed's address, the ways the catalog may have it written. */
export function feedAddresses(url: string): string[] {
  const bare = url
    .trim()
    .replace(/^(https?|feed|pcast):\/\//i, "")
    .replace(/\/$/, "");
  const [host, ...path] = bare.split("/");
  const address = [host.toLowerCase(), ...path].join("/");
  return ["https", "http"].flatMap((scheme) => [
    `${scheme}://${address}`,
    `${scheme}://${address}/`,
  ]);
}

/** The shows somebody follows, as every podcast app writes them. It says nothing of episodes. */
export function readOpml(xml: string): ImportRow[] {
  return [...xml.matchAll(/<outline\b([^>]*)>/g)].flatMap(([, tag]) => {
    const field = Object.fromEntries(
      [...tag.matchAll(/([\w:]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(([, name, a, b]) => [
        name.toLowerCase(),
        plainText(a ?? b),
      ]),
    );
    if (!field.xmlurl) return [];
    return {
      title: field.title || field.text || field.xmlurl,
      year: null,
      kinds: ["podcast" as const],
      ids: feedAddresses(field.xmlurl).map((value) => ({ source: "feed", value })),
      status: "started" as const,
      rating: null,
      times: [],
    };
  });
}

// ── Which one is it ─────────────────────────────────────────────────────────

function readText(text: string): ReadFile {
  if (/<myanimelist>/i.test(text)) return { source: "myanimelist", rows: readMyAnimeList(text) };
  if (/<opml\b/i.test(text)) return { source: "podcasts", rows: readOpml(text) };
  if (/^\uFEFF?[^\r\n]*\bConst\b[^\r\n]*\bTitle Type\b/.test(text)) {
    return { source: "imdb", rows: readImdb(text) };
  }
  throw new UnknownFile("no reader knows this file");
}

/** What a file holds, whichever service it is from: it says so itself. */
export async function readFile(file: Blob): Promise<ReadFile> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const text = (from: Uint8Array) => new TextDecoder().decode(from);
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) return readText(text(await inflate(bytes, "gzip")));
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return readText(text(bytes));
  const files = await unzip(bytes);
  if (files.size === 1) {
    const [[name, only]] = files;
    if (!name.endsWith(".json")) return readText(only);
  }
  const rows = readTrakt(files);
  if (!rows.length) throw new UnknownFile("nothing in the zip is known");
  return { source: "trakt", rows };
}
