/** What tracking a title involves: statuses and their wording, ratings, watched episodes. */
import { ENTRY_MARKS, type EntryMark, type EntryStatus } from "~/db/words";
import { m } from "~/paraglide/messages";

/** The order statuses are listed in: what is under way first. */
export const STATUS_ORDER = [
  "current",
  "next",
  "complete",
  "archive",
] as const satisfies readonly EntryStatus[];

/** One word per status, the same for every kind of media. */
export const STATUS_LABELS: Record<EntryStatus, string> = {
  get current() {
    return m.status_current();
  },
  get next() {
    return m.status_next();
  },
  get complete() {
    return m.status_complete();
  },
  get archive() {
    return m.status_archive();
  },
};

export const MARK_LABELS: Record<EntryMark, string> = {
  get story() {
    return m.mark_story();
  },
  "100%": "100%",
};

/** The marks a title of this kind can be given once it is complete. Today only games have any. */
export function availableMarks(kind?: string | null): readonly EntryMark[] {
  return kind === "game" ? ENTRY_MARKS : [];
}

/**
 * Turn a mark on or off. Doing all of a game includes its story, so 100% brings Story with it
 * and taking Story away takes 100% too.
 */
export function toggleMark(marks: readonly EntryMark[], mark: EntryMark): EntryMark[] {
  const on = new Set(marks);
  if (on.has(mark)) {
    on.delete(mark);
    if (mark === "story") on.delete("100%");
  } else {
    on.add(mark);
    if (mark === "100%") on.add("story");
  }
  return ENTRY_MARKS.filter((known) => on.has(known));
}

/** Season number, to episode number, to the day it was watched: "" when the day is not known. */
export type WatchedEpisodes = Record<string, Record<string, string>>;

/**
 * One time through a title. An entry keeps a list of them, oldest first; the last is the one
 * under way, or the latest finished. A day not known is left out.
 */
export interface Time {
  /** Gone through to the end. Only the last time can be open. */
  done: boolean;
  startedOn?: string;
  /** Kept on a time that was opened again, so completing it by hand brings the day back. */
  finishedOn?: string;
  /** 0 to 100. The title's rating is the newest of these. */
  rating?: number;
  /** Series and podcasts. Left out means nothing is known; `{}` means none watched. */
  episodes?: WatchedEpisodes;
}

/** A time with its fields in one order and nothing empty in it, so two can be compared as text. */
export function tidyTime(time: Time): Time {
  const tidy: Time = { done: time.done };
  if (time.startedOn) tidy.startedOn = time.startedOn;
  if (time.finishedOn) tidy.finishedOn = time.finishedOn;
  if (time.rating != null) tidy.rating = time.rating;
  if (time.episodes) tidy.episodes = time.episodes;
  return tidy;
}

/** Whether two lists say the same. "No episodes watched" and "nothing known" read alike here. */
export function sameTimes(a: readonly Time[], b: readonly Time[]): boolean {
  const text = (times: readonly Time[]) =>
    JSON.stringify(
      times.map((time) => {
        const tidy = tidyTime(time);
        if (countWatchedEpisodes(tidy.episodes) === 0) delete tidy.episodes;
        return tidy;
      }),
    );
  return text(a) === text(b);
}

export const timesDone = (times: readonly Time[]): number =>
  times.filter((time) => time.done).length;

/** The episodes watched this time through. */
export const currentEpisodes = (times: readonly Time[]): WatchedEpisodes =>
  times.at(-1)?.episodes ?? {};

/** Change the last time through; the first change to a title with none starts one. */
export function changeCurrent(times: readonly Time[], change: Partial<Time>): Time[] {
  const last = times.at(-1) ?? { done: false };
  return [...times.slice(0, -1), tidyTime({ ...last, ...change })];
}

/** The newest rating given: the title's rating. Null when no time has one. */
export const newestRating = (times: readonly Time[]): number | null =>
  times.filter((time) => time.rating != null).at(-1)?.rating ?? null;

/** A title taken in at one go: a movie, an album, a book that is not counted in volumes. */
export function isOneSitting(kind: string | null, volumeCount?: number | null): boolean {
  if (kind === "book") return (volumeCount ?? 0) < 2;
  return kind === "movie" || kind === "album";
}

/**
 * The times through after the status is set by hand. Setting it corrects the time under way
 * (complete back to current opens it again); going through a title again is `again`. No day
 * that was already there is lost on the way: only one filled in today, by the same slip, goes.
 *
 * A day is filled in only for a title that was already in the catalog: one added as complete was
 * often seen years ago.
 */
export function timesAfterStatus(
  times: readonly Time[],
  from: string | null,
  to: string,
  today: string,
): Time[] {
  if (from === to) return [...times];
  const last = times.at(-1);
  const onDay = from ? today : undefined;
  if (to === "current") {
    if (!last || (last.done && from !== "complete")) {
      return [...times, tidyTime({ done: false, startedOn: onDay })];
    }
    const day = last.finishedOn === today ? undefined : last.finishedOn;
    return changeCurrent(times, { done: false, finishedOn: day });
  }
  if (to === "complete") {
    if (last && !last.done)
      return changeCurrent(times, { done: true, finishedOn: last.finishedOn ?? onDay });
    if (!last || from === "next") {
      return [...times, tidyTime({ done: true, finishedOn: onDay })];
    }
    return [...times];
  }
  // Next after all: a time that was opened today and holds nothing is taken back.
  const bare =
    last &&
    !last.done &&
    last.rating == null &&
    !last.finishedOn &&
    (last.startedOn ?? today) === today &&
    !countWatchedEpisodes(last.episodes);
  return to === "next" && bare ? times.slice(0, -1) : [...times];
}

/**
 * Going through a complete title once more. One taken in at one go is complete again there and then;
 * any other is current again, and complete when that time through is.
 */
export function again(
  times: readonly Time[],
  oneSitting: boolean,
  today: string,
): { status: "current" | "complete"; times: Time[] } {
  return oneSitting
    ? { status: "complete", times: [...times, { done: true, finishedOn: today }] }
    : { status: "current", times: [...times, { done: false, startedOn: today }] };
}

/** "3 times", for a title gone through more than once. */
export function timesDoneLabel(times: readonly Time[]): string | null {
  const count = timesDone(times);
  return count > 1 ? m.n_times({ count }) : null;
}

/**
 * When the title was completed, oldest first, where the day is known: "2019", "2023", and a day of
 * the last weeks in words. Nothing for a title completed once: its day has its own place.
 */
export function timesHistory(times: readonly Time[], today: string): string[] {
  if (timesDone(times) < 2) return [];
  return times.flatMap(({ done, finishedOn }) => {
    if (!done || !finishedOn) return [];
    const days = (Date.parse(today) - Date.parse(finishedOn)) / 86_400_000;
    if (days < 1) return [m.today()];
    if (days < 7) return [m.this_week()];
    return [finishedOn.slice(0, 4)];
  });
}

/** How an entry was kept before 2026-12-22: a count, one day, and episodes in one of two shapes. */
export interface OldTimes {
  status: string;
  rating?: number | null;
  replayCount?: number | null;
  watchedOn?: string | null;
  watchedEpisodes?: WatchedEpisodes | { runs: WatchedEpisodes[] } | null;
}

/** The list of times an old entry or record stands for. Migration 0048 does the same in SQL. */
export function timesFromOld(old: OldTimes): Time[] {
  const raw = old.watchedEpisodes;
  const runs = !raw
    ? []
    : Array.isArray((raw as { runs?: unknown }).runs)
      ? (raw as { runs: WatchedEpisodes[] }).runs
      : [raw as WatchedEpisodes];
  const more = old.replayCount ?? 0;
  const filled = runs.filter((run) => countWatchedEpisodes(run) > 0).length;
  // A title that is next has been gone through only if something says so.
  const next = old.status === "next";
  const count = next
    ? Math.max(more && more + 1, filled, old.watchedOn ? 1 : 0)
    : Math.max(more + 1, runs.length);
  return Array.from({ length: count }, (_, i) => {
    const last = i === count - 1;
    const day = last ? (old.watchedOn ?? undefined) : undefined;
    const started = old.status === "current";
    const holds = next ? countWatchedEpisodes(runs[i]) > 0 : true;
    const done = old.status === "complete" || !last || !holds || (!!day && !started);
    return tidyTime({
      done,
      // A day given for a title still under way is as close to its start as is known.
      startedOn: done ? undefined : day,
      finishedOn: done ? day : undefined,
      rating: last ? (old.rating ?? undefined) : undefined,
      episodes: runs[i],
    });
  });
}

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function countWatchedEpisodes(watched: WatchedEpisodes | null | undefined): number {
  if (!watched) return 0;
  return Object.values(watched).reduce((sum, eps) => sum + Object.keys(eps).length, 0);
}

export function countSeasonWatched(
  watched: WatchedEpisodes | null | undefined,
  seasonNumber: number,
): number {
  if (!watched) return 0;
  const eps = watched[String(seasonNumber)];
  return eps ? Object.keys(eps).length : 0;
}

/** Mark episodes 1..ep as watched for a given season. Preserves existing dates. */
/** One episode marked watched on a date; the others are left as they are. */
export function markEpisode(
  watched: WatchedEpisodes | null | undefined,
  season: number,
  ep: number,
  date: string,
): WatchedEpisodes {
  const key = String(season);
  return { ...watched, [key]: { ...watched?.[key], [String(ep)]: date } };
}

export function markThroughEpisode(
  watched: WatchedEpisodes | null | undefined,
  season: number,
  ep: number,
  date: string,
): WatchedEpisodes {
  const result: WatchedEpisodes = watched ? structuredClone(watched) : {};
  const key = String(season);
  if (!result[key]) result[key] = {};
  for (let i = 1; i <= ep; i++) {
    const epKey = String(i);
    result[key][epKey] ??= date;
  }
  return result;
}

/**
 * The episode to watch next: the one after the furthest watched, in season order. Null when
 * every listed episode is watched. Specials (season 0) come after the numbered seasons.
 */
export function nextEpisode(
  seasons: readonly { seasonNumber: number; episodeCount: number | null }[],
  watched: WatchedEpisodes | null | undefined,
): { season: number; episode: number } | null {
  const order = (n: number) => (n === 0 ? Number.POSITIVE_INFINITY : n);
  const all = [...seasons]
    .sort((a, b) => order(a.seasonNumber) - order(b.seasonNumber))
    .flatMap((s) =>
      Array.from({ length: s.episodeCount ?? 0 }, (_, i) => ({
        season: s.seasonNumber,
        episode: i + 1,
      })),
    );
  const seen = (e: { season: number; episode: number }) =>
    watched?.[String(e.season)]?.[String(e.episode)] !== undefined;
  // After the last episode of all, the next one is whatever was skipped on the way.
  const last = all.map(seen).lastIndexOf(true);
  return all[last + 1] ?? all.find((e) => !seen(e)) ?? null;
}

/** The furthest episode watched, in season order (specials last): where you are in a series. */
export function lastEpisode(
  watched: WatchedEpisodes | null | undefined,
): { season: number; episode: number } | null {
  const order = (n: number) => (n === 0 ? Number.POSITIVE_INFINITY : n);
  let last: { season: number; episode: number } | null = null;
  for (const [key, episodes] of Object.entries(watched ?? {})) {
    const season = Number(key);
    for (const episode of Object.keys(episodes).map(Number)) {
      if (
        !last ||
        order(season) > order(last.season) ||
        (season === last.season && episode > last.episode)
      )
        last = { season, episode };
    }
  }
  return last;
}

/**
 * What logging the next episode changes on an entry: the episode is marked in the time under
 * way, and the title is complete once that was the last one. Null when nothing is left to watch.
 */
export function logNextEpisode(
  entry: { times: readonly Time[] },
  seasons: readonly { seasonNumber: number; episodeCount: number | null }[],
  date: string,
): { status: EntryStatus; times: Time[] } | null {
  const before = currentEpisodes(entry.times);
  const next = nextEpisode(seasons, before);
  if (!next) return null;
  const episodes = markEpisode(before, next.season, next.episode, date);
  return episodesChanged({ status: null, times: entry.times }, episodes, seasons, date);
}

/**
 * An entry after the episodes of the time under way change: complete once that is all of them.
 * A title set to complete or archive by hand stays so, whatever is ticked. The last episode is
 * of today, whatever day the time was finished on before it was opened again.
 */
export function episodesChanged(
  { status, times }: { status: string | null; times: readonly Time[] },
  episodes: WatchedEpisodes,
  seasons: readonly { episodeCount: number | null }[],
  date: string,
): { status: "current" | "complete" | "archive"; times: Time[] } {
  const total = seasons.reduce((sum, season) => sum + (season.episodeCount ?? 0), 0);
  const done = status === "complete" || (total > 0 && countWatchedEpisodes(episodes) >= total);
  const last = times.at(-1);
  const first = countWatchedEpisodes(last?.episodes) === 0;
  return {
    status: done ? "complete" : status === "archive" ? "archive" : "current",
    times: changeCurrent(times, {
      episodes,
      done,
      startedOn: last?.startedOn ?? (first ? date : undefined),
      finishedOn: done && !last?.done ? date : (last?.finishedOn ?? (done ? date : undefined)),
    }),
  };
}

/** Remove episodes in [fromEp, toEp] for a given season. Cleans up empty season keys. */
export function clearSeasonFrom(
  watched: WatchedEpisodes | null | undefined,
  season: number,
  fromEp: number,
  toEp: number,
): WatchedEpisodes {
  const result: WatchedEpisodes = watched ? structuredClone(watched) : {};
  const key = String(season);
  if (!result[key]) return result;
  for (let i = fromEp; i <= toEp; i++) {
    delete result[key][String(i)];
  }
  if (Object.keys(result[key]).length === 0) delete result[key];
  return result;
}

/**
 * A title counted in volumes, after its count is set: the count kept within what exists, and
 * the status that follows. Reading the last volume finishes it; reading any starts it. A title
 * already current, complete or in the archive keeps its status until the last volume.
 */
export function volumesRead(
  next: number,
  total: number,
  status: string | null,
): { count: number; status: string | null } {
  const count = Math.max(0, Math.min(total, Math.round(next) || 0));
  if (count >= total) return { count, status: "complete" };
  if (count > 0 && (!status || status === "next")) return { count, status: "current" };
  // Taking volumes back from a finished title means it is being read again.
  return { count, status: status === "complete" ? "current" : status };
}

/** What logging the next volume changes on an entry: one more read, complete at the last. */
export function nextVolume(
  read: number,
  total: number,
): { status: "current" | "complete"; episodeProgress: number } {
  const count = Math.min(total, read + 1);
  return { status: count >= total ? "complete" : "current", episodeProgress: count };
}
