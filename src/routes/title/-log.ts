import { useMemo, useState } from "react";
import type { Time, WatchedEpisodes } from "~/db/schema";
import type { EntryMark } from "~/db/words";
import type { EntryView } from "~/features/entries/entries.functions";
import {
  again,
  changeCurrent,
  countWatchedEpisodes,
  currentEpisodes,
  episodesChanged,
  isOneSitting,
  markEpisode,
  marksAfterEnd,
  newestRating,
  nextEpisode,
  timesAfterStatus,
  timesDone,
  todayISO,
  volumesRead,
} from "~/features/entries/entries.tracking";
import type { FullWork } from "~/features/works/works.functions";
import { m } from "~/paraglide/messages";
import type { TrackingPanelProps } from "./-tracking";

/**
 * One title's log as the page holds it while it is edited: the status, and each time through
 * with its days, rating and episodes. The log band saves it; the seasons table and the activity
 * list read and change the same state. Used by the title page and by the search preview.
 *
 * `known` is this person's entry for the title when the page already holds it (null: they have
 * none). The log then starts from it and is drawn at once, in its place. Left out, the log band
 * asks for the entry itself and is drawn when it arrives.
 */
export function useTitleLog(work: FullWork, known?: EntryView | null) {
  // As it stood when the title was opened: a newer one that arrives later is the band's to take.
  const [entry] = useState(known);
  const [isFavorite, setIsFavorite] = useState(entry?.isFavorite ?? false);
  const [times, setTimes] = useState<Time[]>(entry?.times ?? []);
  const [rating, setRating] = useState<number | null>(entry?.rating ?? null);
  const [status, setStatus] = useState<string | null>(entry?.status ?? null);
  const [count, setCount] = useState<number | null>(entry?.episodeProgress ?? null);
  const [marks, setMarks] = useState<EntryMark[]>(entry?.marks ?? []);

  // Counted in episodes: a series, and a podcast, whose episodes are one run with no seasons.
  const isTv = work.kind === "tv" || work.kind === "podcast";
  const oneRun =
    work.seasons.length === 1 && ["total", "feed"].includes(work.seasons[0].dataSource);
  const hasSeasons = isTv && work.seasons.length > 0;
  const totalEpisodes = hasSeasons
    ? work.seasons.reduce((sum, season) => sum + (season.episodeCount ?? 0), 0)
    : 0;

  // A manga, a comic or a light novel series is counted in volumes, where Wikidata says how many.
  const totalVolumes = !isTv && (work.volumeCount ?? 0) > 1 ? (work.volumeCount as number) : 0;
  const read = Math.min(count ?? 0, totalVolumes);
  /** Change the times by hand: the title's rating is the newest of theirs. */
  const changeTimes = (next: Time[]) => {
    setTimes(next);
    setRating(newestRating(next));
  };
  const oneSitting = isOneSitting(work.kind, work.volumeCount);
  /** Set the status, and what that says of the time under way. */
  const changeStatus = (next: string) => {
    const after = timesAfterStatus(times, status, next, todayISO());
    if (oneSitting)
      setMarks(marksAfterEnd(marks, after, timesDone(times) > 0, timesDone(after) > 0));
    // A rating given while the title was only next goes to the first time through it.
    const loose = rating !== null && newestRating(after) === null && after.length > 0;
    setTimes(loose ? changeCurrent(after, { rating }) : after);
    setStatus(next);
  };
  const setVolumes = (next: number) => {
    const after = volumesRead(next, totalVolumes, status, read);
    setCount(after.count);
    setMarks(marksAfterEnd(marks, times, read >= totalVolumes, after.count >= totalVolumes));
    if (after.status && after.status !== status) changeStatus(after.status);
  };
  /** Set the marks by hand. Finished means all of it: the volumes follow. */
  const changeMarks = (next: EntryMark[]) => {
    if (next.includes("finished") && !marks.includes("finished") && totalVolumes > 0)
      setCount(totalVolumes);
    setMarks(next);
  };
  const dayLabel = work.kind === "movie" ? m.watched_on() : m.day();

  const watched = useMemo(() => currentEpisodes(times), [times]);
  // The last episode finishes the title: the time under way ends with it.
  const isAll = (episodes: WatchedEpisodes) =>
    totalEpisodes > 0 && countWatchedEpisodes(episodes) >= totalEpisodes;
  const setWatched = (next: WatchedEpisodes) => {
    const after = episodesChanged({ status, times }, next, work.seasons, todayISO());
    setMarks(marksAfterEnd(marks, after.times, isAll(watched), isAll(next)));
    setTimes(after.times);
    setStatus(after.status);
  };
  const goAgain = () => {
    const after = again(times, oneSitting, todayISO());
    setTimes(after.times);
    setStatus(after.status);
    if (count !== null) setCount(0);
  };

  const next = useMemo(
    () => (hasSeasons ? nextEpisode(work.seasons, watched) : null),
    [hasSeasons, work.seasons, watched],
  );
  const logNext = () => {
    if (!next) return;
    setWatched(markEpisode(watched, next.season, next.episode, todayISO()));
  };

  const panel: TrackingPanelProps = {
    wikidataId: work.wikidataId,
    kind: work.kind,
    initialEntry: entry,
    latestEntry: known,
    statusState: { value: status, set: setStatus, change: changeStatus },
    favoriteState: { value: isFavorite, set: setIsFavorite },
    ratingState: { value: rating, set: setRating },
    timesState: { value: times, set: setTimes },
    marksState: { value: marks, set: setMarks, change: changeMarks },
    onEpisodes: setWatched,
    countState: totalVolumes > 0 ? { value: count, set: setCount } : undefined,
    onAgain: goAgain,
    oneSitting,
    dayLabel,
    totalEpisodes,
    seasons: hasSeasons ? work.seasons : [],
    progress:
      totalEpisodes > 0
        ? {
            label: !next
              ? work.kind === "podcast"
                ? m.all_heard()
                : m.all_watched()
              : oneRun
                ? m.episode_n({ n: next.episode })
                : m.season_episode({ season: next.season, episode: next.episode }),
            watched: countWatchedEpisodes(watched),
            total: totalEpisodes,
            onLogNext: next ? logNext : undefined,
          }
        : totalVolumes > 0
          ? {
              label: read < totalVolumes ? m.volume_n({ n: read + 1 }) : m.all_read(),
              watched: read,
              total: totalVolumes,
              unit: "volume",
              onLogNext: read < totalVolumes ? () => setVolumes(read + 1) : undefined,
              onSet: setVolumes,
            }
          : undefined,
  };

  return {
    /** Everything the log band needs: spread it into TrackingPanel. */
    panel,
    status,
    isTv,
    hasSeasons,
    times,
    changeTimes,
    oneSitting,
    /** The episodes watched this time through, and how the seasons table changes them. */
    watched,
    setWatched,
    toggleFavorite: () => setIsFavorite((on) => !on),
  };
}
