/**
 * What a title's rows in a file make of it here. Several rows can be one title: MyAnimeList has
 * an entry for every season of a show, and IMDb lists a film as rated and as wanted.
 */
import type { Time, WatchedEpisodes } from "~/db/schema";
import type { EntryMark, EntryStatus } from "~/db/words";
import { countWatchedEpisodes, newestRating, tidyTime } from "~/features/entries/entries.tracking";
import type { ImportRow } from "./import";

export interface PlannedRow extends ImportRow {
  /** Which season of the title the row is, when that is known. */
  season: number | null;
}

/** What the catalog knows of the title. */
export interface Known {
  kind: string;
  volumeCount: number | null;
  /** `whole`: the show's one count of episodes, for a show whose seasons are not known. */
  seasons: readonly { seasonNumber: number; episodeCount: number | null; whole: boolean }[];
}

export interface Planned {
  status: EntryStatus;
  marks: EntryMark[];
  rating: number | null;
  times: Time[];
  episodeProgress: number | null;
  isFavorite: boolean;
  note: string | null;
}

const least = (days: (string | undefined)[]) => days.filter((day) => day !== undefined).sort()[0];
const latest = (days: (string | undefined)[]) =>
  days
    .filter((day) => day !== undefined)
    .sort()
    .at(-1);

/** Specials are counted there and not here, or the other way round: this many are let go. */
const CLOSE_ENOUGH = 2;

/** Episodes 1 to `count` after the first `from`, watched on days the file does not give. */
function mark(into: WatchedEpisodes, season: number, count: number, from = 0): void {
  if (count <= 0) return;
  into[season] ??= {};
  for (let i = 1; i <= count; i++) into[season][from + i] ??= "";
}

/** Where a file only counts episodes, which ones those are. */
function countedEpisodes(rows: readonly PlannedRow[], seasons: Known["seasons"]): WatchedEpisodes {
  const marked: WatchedEpisodes = {};
  const inOrder = [...rows].sort(
    (a, b) =>
      (a.season ?? 0) - (b.season ?? 0) ||
      (least(a.times.map((t) => t.startedOn ?? t.finishedOn)) ?? "9").localeCompare(
        least(b.times.map((t) => t.startedOn ?? t.finishedOn)) ?? "9",
      ),
  );
  // One run of episodes: the seasons there follow one another in it.
  const run = seasons.length === 1 && seasons[0].whole ? seasons[0] : null;
  if (run) {
    const total = run.episodeCount ?? 0;
    let from = 0;
    for (const row of inOrder) {
      mark(marked, run.seasonNumber, Math.min(row.watched ?? 0, total - from), from);
      from += row.length ?? row.watched ?? 0;
    }
    return marked;
  }
  const numbered = seasons.filter((season) => season.seasonNumber > 0);
  const total = numbered.reduce((sum, season) => sum + (season.episodeCount ?? 0), 0);
  const taken = new Set(rows.map((row) => row.season));
  for (const row of inOrder) {
    const watched = row.watched ?? 0;
    const holdsAll =
      row.season === null &&
      numbered.length > 1 &&
      total > 0 &&
      (row.length ?? watched) >= total - CLOSE_ENOUGH;
    if (holdsAll) {
      let left = row.status === "done" ? total : watched;
      for (const { seasonNumber, episodeCount } of numbered) {
        mark(marked, seasonNumber, Math.min(left, episodeCount ?? 0));
        left -= episodeCount ?? 0;
      }
      continue;
    }
    const season = row.season ?? numbered.find((s) => !taken.has(s.seasonNumber))?.seasonNumber;
    if (season === undefined) continue;
    taken.add(season);
    const count = seasons.find((s) => s.seasonNumber === season)?.episodeCount;
    mark(
      marked,
      season,
      row.status === "done" ? (count ?? watched) : Math.min(watched, count ?? watched),
    );
  }
  return marked;
}

/** One status for all the rows of a show. */
function showStatus(rows: readonly PlannedRow[], have: number, total: number): EntryStatus {
  const statuses = new Set(rows.map((row) => row.status));
  if (rows.some((row) => row.episodes)) {
    return total > 0 && have >= total ? "done" : "current";
  }
  if (statuses.has("current")) return "current";
  if (statuses.has("archive")) return "archive";
  if (statuses.size > 1) return "current";
  const [status] = statuses;
  // Every season there is done, and there are more here: the show goes on.
  const counted = rows.some((row) => row.watched);
  if (status === "done" && counted && total > 0 && have < total - CLOSE_ENOUGH) return "current";
  return status;
}

function planShow(rows: readonly PlannedRow[], known: Known): Pick<Planned, "status" | "times"> {
  if (rows.every((row) => row.status === "next")) return { status: "next", times: [] };
  const named = rows.find((row) => row.episodes)?.episodes;
  const counted = rows.some((row) => row.watched);
  const episodes =
    named ?? (counted && known.seasons.length ? countedEpisodes(rows, known.seasons) : undefined);
  const total = known.seasons.reduce(
    (sum, season) => sum + (season.seasonNumber > 0 ? (season.episodeCount ?? 0) : 0),
    0,
  );
  const status = showStatus(rows, countWatchedEpisodes(episodes), total);
  const seen = rows.filter((row) => row.status !== "next");
  // Gone through again only when every part of it was.
  const again = Math.min(...seen.map((row) => row.times.filter((time) => time.done).length - 1));
  const days = Object.values(episodes ?? {}).flatMap((season) => Object.values(season));
  const dayed = days.filter(Boolean);
  const done = status === "done";
  // The rating of the part finished last; a part with no day comes before those with one.
  const rated = seen
    .filter((row) => row.rating !== null)
    .sort((a, b) =>
      (latest(a.times.map((t) => t.finishedOn)) ?? "").localeCompare(
        latest(b.times.map((t) => t.finishedOn)) ?? "",
      ),
    )
    .at(-1);
  const current = tidyTime({
    done,
    startedOn: least([...seen.flatMap((row) => row.times.map((t) => t.startedOn)), ...dayed]),
    finishedOn: done
      ? latest([...seen.flatMap((row) => row.times.map((t) => t.finishedOn)), ...dayed])
      : undefined,
    rating: rated?.rating ?? undefined,
    episodes,
  });
  return {
    status,
    times: [
      ...Array.from({ length: done ? Math.max(0, again) : 0 }, () => ({ done: true })),
      current,
    ],
  };
}

const SUREST: readonly EntryStatus[] = ["done", "current", "archive", "next"];

/** The entry a title's rows make. */
export function planEntry(rows: readonly PlannedRow[], known: Known): Planned {
  const best = [...rows].sort((a, b) => SUREST.indexOf(a.status) - SUREST.indexOf(b.status))[0];
  const { status, times } =
    known.kind === "tv" ? planShow(rows, known) : { status: best.status, times: [...best.times] };
  const volumes = known.kind === "tv" || !best.watched ? null : best.watched;
  // The other services say "completed", "read" or "watched" of the whole of it. A show that was
  // only rated there may not have been watched to the end.
  const onlyRated = known.kind === "tv" && !rows.some((row) => row.watched || row.episodes);
  return {
    status,
    marks: status === "done" && !onlyRated ? ["finished"] : [],
    times,
    rating: newestRating(times) ?? rows.find((row) => row.rating !== null)?.rating ?? null,
    episodeProgress:
      volumes === null
        ? null
        : status === "done"
          ? (known.volumeCount ?? volumes)
          : Math.min(volumes, known.volumeCount ?? volumes),
    isFavorite: rows.some((row) => row.isFavorite),
    note: rows.find((row) => row.note)?.note ?? null,
  };
}

interface Mine {
  status: string;
  rating: number | null;
  times: Time[];
  note: string | null;
}

/** A time that says only that it was: no day, no episode. */
const isBare = ({ startedOn, finishedOn, episodes }: Time) =>
  !startedOn && !finishedOn && countWatchedEpisodes(episodes) === 0;

/**
 * What a title already in the catalog gains from the file: a rating, a note or the days, where
 * it has none. Nothing there is changed. Null when it gains nothing.
 */
export function fillGaps(
  mine: Mine,
  planned: Planned,
): Pick<Mine, "rating" | "times" | "note"> | null {
  const takesTimes =
    mine.status === planned.status &&
    mine.times.every(isBare) &&
    planned.times.some((time) => !isBare(time)) &&
    planned.times.length >= mine.times.length;
  // A rating of something still only next here would say it was seen.
  const takesRating = mine.rating === null && mine.status !== "next" && planned.rating !== null;
  const takesNote = !mine.note && !!planned.note;
  if (!takesTimes && !takesRating && !takesNote) return null;
  const rating = takesRating ? planned.rating : mine.rating;
  const earlier = planned.times.length - mine.times.length;
  // The person's own ratings stay on their times, counted from the latest.
  const times = takesTimes
    ? planned.times.map((time, i) => tidyTime({ ...time, rating: mine.times[i - earlier]?.rating }))
    : [...mine.times];
  const last = times.at(-1);
  if (last && rating !== null && newestRating(times) === null) {
    times[times.length - 1] = tidyTime({ ...last, rating });
  }
  return { rating, times, note: takesNote ? planned.note : mine.note };
}
