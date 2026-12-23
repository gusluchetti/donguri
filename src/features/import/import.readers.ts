/** One reader per service: what its file says, as `ImportRow`s. */
import type { EntryStatus } from "~/db/words";
import type { WatchedEpisodes } from "~/features/entries/entries.tracking";
import type { ImportRow } from "./import";
import { plainText, readCsv } from "./import.formats";

// ── Shared readings ─────────────────────────────────────────────────────────

/** "2024-03-02" when it is a whole, real day; files write "0000-00-00" for one not known. */
function day(value: string | undefined): string | undefined {
  const text = value?.trim().slice(0, 10).replaceAll("/", "-") ?? "";
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text)) ? text : undefined;
}
const whole = (value: string | undefined) => Number.parseInt(value ?? "", 10) || 0;
/** Out of ten or five there, out of a hundred here. No rating is written 0, or left out. */
const outOf = (most: number) => (value: string | number | undefined) => {
  const rating = Math.round((Number(value) * 100) / most);
  return rating > 0 && rating <= 100 ? rating : null;
};
const outOfTen = outOf(10);
const outOfFive = outOf(5);

// ── MyAnimeList ─────────────────────────────────────────────────────────────

const MAL_STATUS: Record<string, EntryStatus> = {
  Watching: "current",
  Reading: "current",
  Completed: "complete",
  "On-Hold": "current",
  Dropped: "archive",
  "Plan to Watch": "next",
  "Plan to Read": "next",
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
    const done = status === "complete";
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
        status === "next"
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
      status: rating === null ? "next" : "complete",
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
      status: "next",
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
    row.status = "complete";
    // A film is listed twice: each play, and once more with its latest day.
    if (on) days.add(on);
    return;
  }
  row.status = "current";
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
    if (row.status === "next" && row.rating !== null) row.status = "complete";
    if (row.status === "next") return row;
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
      status: "current" as const,
      rating: null,
      times: [],
    };
  });
}

// ── Letterboxd ──────────────────────────────────────────────────────────────

/** A zip of CSV files, each a list of films. None has an id of the film, only name and year. */
export function readLetterboxd(files: Map<string, string>): ImportRow[] {
  const films = new Map<string, ImportRow>();
  const list = (name: string) => {
    const file = [...files].find(
      // The zip also has what was deleted, in folders of its own.
      ([path]) => path.endsWith(name) && !/(^|\/)(deleted|orphaned)\//.test(path),
    );
    return readCsv(file?.[1] ?? "").map((line) => {
      const key = `${line.Name} ${line.Year}`;
      const film: ImportRow = films.get(key) ?? {
        title: line.Name,
        year: whole(line.Year) || null,
        kinds: ["movie", "tv"],
        ids: [],
        status: "next",
        rating: null,
        times: [],
      };
      films.set(key, film);
      return { line, film };
    });
  };
  list("watchlist.csv");
  for (const { film } of list("watched.csv")) film.status = "complete";
  for (const { line, film } of list("diary.csv")) {
    film.status = "complete";
    film.times.push({
      done: true,
      finishedOn: day(line["Watched Date"]),
      rating: outOfFive(line.Rating) ?? undefined,
    });
  }
  for (const { line, film } of list("reviews.csv")) {
    film.status = "complete";
    film.note = line.Review || film.note;
  }
  for (const { line, film } of list("ratings.csv")) {
    film.status = "complete";
    film.rating = outOfFive(line.Rating);
  }
  for (const { film } of list("likes/films.csv")) film.isFavorite = true;
  return [...films.values()].map((film) => {
    if (film.status === "next") return film;
    const times = film.times.length ? film.times : [{ done: true }];
    times.sort((a, b) => (a.finishedOn ?? "").localeCompare(b.finishedOn ?? ""));
    // The film's own rating is the one it has now, whatever a viewing was given.
    if (film.rating !== null) times[times.length - 1].rating = film.rating;
    return { ...film, times };
  });
}

// ── Goodreads and StoryGraph ────────────────────────────────────────────────

/** Times read: as many as are counted, the last ones with the days that are known. */
function timesRead(
  status: EntryStatus,
  count: number,
  dated: { startedOn?: string; finishedOn?: string }[],
  rating: number | null,
): ImportRow["times"] {
  if (status === "next") return [];
  if (status !== "complete") return [{ done: false, startedOn: dated.at(-1)?.startedOn }];
  const undated = Math.min(99, Math.max(count, 1)) - dated.length;
  const times: ImportRow["times"] = [
    ...Array.from({ length: Math.max(0, undated) }, () => ({ done: true })),
    ...dated.map((days) => ({ done: true, ...days })),
  ];
  if (rating !== null) times[times.length - 1].rating = rating;
  return times;
}

/** People shelve comics and manga there too. */
const READ_KINDS: ImportRow["kinds"] = ["book", "manga", "comic"];
const isbns = (...values: (string | undefined)[]) =>
  values.flatMap((value) => {
    const isbn = value?.replaceAll(/[^\dX]/gi, "").toUpperCase() ?? "";
    return /^(\d{13}|\d{9}[\dX])$/.test(isbn) ? { source: "isbn", value: isbn } : [];
  });

const GOODREADS_STATUS: Record<string, EntryStatus> = {
  read: "complete",
  "currently-reading": "current",
  "to-read": "next",
};

/**
 * Its "Book Id" is an edition's, and the Goodreads ids the catalog has are of the book itself:
 * the two must never be compared. The ISBN leads there instead.
 */
export function readGoodreads(csv: string): ImportRow[] {
  return readCsv(csv).map((row) => {
    const rating = outOfFive(row["My Rating"]);
    const finishedOn = day(row["Date Read"]);
    // A shelf somebody made themself: most often the one for books they gave up on.
    const status =
      GOODREADS_STATUS[row["Exclusive Shelf"]] ??
      (/dnf|finish|abandon|gave|quit/i.test(row["Exclusive Shelf"]) ? "archive" : "next");
    const review = [row["My Review"], row["Private Notes"]].filter(Boolean).join("\n\n");
    return {
      // "Dune (Dune, #1)": the series is not in the name.
      title: row.Title.replace(/\s*\([^()]*#[^()]*\)$/, ""),
      by: row.Author,
      // The year of this edition says nothing of the book.
      year: whole(row["Original Publication Year"]) || null,
      kinds: READ_KINDS,
      ids: isbns(row.ISBN13, row.ISBN),
      status,
      rating,
      times: timesRead(
        status,
        whole(row["Read Count"]),
        finishedOn ? [{ finishedOn }] : [],
        rating,
      ),
      note: plainText(review.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")) || undefined,
    };
  });
}

const STORYGRAPH_STATUS: Record<string, EntryStatus> = {
  read: "complete",
  "currently-reading": "current",
  paused: "current",
  "to-read": "next",
  "did-not-finish": "archive",
};

/** "2022/05/01-2022/05/10": a reading's two days, or one of them on its side of the dash. */
function readingDays(text: string): { startedOn?: string; finishedOn?: string } {
  const [first, last] = text.split("-");
  return last === undefined
    ? { finishedOn: day(first) }
    : { startedOn: day(first), finishedOn: day(last) };
}

export function readStoryGraph(csv: string): ImportRow[] {
  return readCsv(csv).map((row) => {
    const rating = outOfFive(row["Star Rating"]);
    const status = STORYGRAPH_STATUS[row["Read Status"]] ?? "next";
    const readings = (row["Dates Read"] || row["Last Date Read"])
      .split(",")
      .filter((text) => text.trim())
      .map(readingDays);
    return {
      title: row.Title,
      by: row.Authors.split(",")[0].trim(),
      year: null,
      kinds: READ_KINDS,
      ids: isbns(row["ISBN/UID"]),
      status,
      rating,
      times: timesRead(status, whole(row["Read Count"]), readings, rating),
      note:
        plainText(row.Review.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")) || undefined,
    };
  });
}

// ── Spotify ─────────────────────────────────────────────────────────────────

interface SpotifyLibrary {
  albums?: { artist: string; album: string; uri: string }[];
  shows?: { name: string; publisher: string; uri: string }[];
}

/**
 * The albums and shows saved there. Saving an album does not say it was heard: the page asks
 * once, for all of them, and "complete" here is only what it starts from.
 */
export function readSpotify(json: string): ImportRow[] {
  const { albums = [], shows = [] }: SpotifyLibrary = JSON.parse(json);
  const idOf = (uri: string) => uri.split(":").at(-1) ?? "";
  return [
    ...albums.map(
      ({ artist, album, uri }): ImportRow => ({
        title: album,
        by: artist,
        year: null,
        kinds: ["album"],
        ids: [{ source: "spotify_album", value: idOf(uri) }],
        status: "complete",
        rating: null,
        times: [{ done: true }],
      }),
    ),
    ...shows.map(
      ({ name, publisher, uri }): ImportRow => ({
        title: name,
        by: publisher,
        year: null,
        kinds: ["podcast"],
        ids: [{ source: "spotify_show", value: idOf(uri) }],
        status: "current",
        rating: null,
        times: [],
      }),
    ),
  ];
}
