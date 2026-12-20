import { useCallback, useEffect, useMemo, useState } from "react";
import type { EntryView } from "~/features/entries/entries.functions";
import {
  countWatchedEpisodes,
  currentRunWatched,
  flattenForSave,
  markEpisode,
  nextEpisode,
  normalizeRuns,
  type RunWatchedEpisodes,
  todayISO,
  volumesRead,
  type WatchedEpisodes,
} from "~/features/entries/entries.tracking";
import type { FullWork } from "~/features/works/works.functions";
import type { TrackingPanelProps } from "./-tracking";

/**
 * One title's log as the page holds it while it is edited: the status, the episodes watched in
 * the current run, the times done. The log band saves it; the seasons table and the activity
 * list read and change the same state. Used by the title page and by the search preview.
 *
 * `known` is this person's entry for the title when the page already holds it (null: they have
 * none). The log then starts from it and is drawn at once, in its place. Left out, the log band
 * asks for the entry itself and is drawn when it arrives.
 */
export function useTitleLog(work: FullWork, known?: EntryView | null) {
  // As it stood when the title was opened: what arrives later is the band's to read.
  const [entry] = useState(known);
  const [isFavorite, setIsFavorite] = useState(entry?.isFavorite ?? false);
  const [runs, setRuns] = useState<RunWatchedEpisodes>(() =>
    normalizeRuns(entry?.watchedEpisodes as WatchedEpisodes | null | undefined),
  );
  const [replayCount, setReplayCount] = useState(entry?.replayCount ?? 0);
  const [watchedAt, setWatchedAt] = useState<string | null>(entry?.watchedAt ?? null);
  const [status, setStatus] = useState<string | null>(entry?.status ?? null);
  const [count, setCount] = useState<number | null>(entry?.episodeProgress ?? null);

  // Counted in episodes: a series, and a podcast, whose episodes are one run with no seasons.
  const isTv = work.mediaType === "tv_series" || work.mediaType === "podcast";
  const oneRun = work.seasons.length === 1 && work.seasons[0].dataSource !== "wikidata";
  const hasSeasons = isTv && work.seasons.length > 0;
  const totalEpisodes = hasSeasons
    ? work.seasons.reduce((sum, season) => sum + (season.episodeCount ?? 0), 0)
    : 0;

  // A manga, a comic or a light novel series is counted in volumes, where Wikidata says how many.
  const totalVolumes = !isTv && (work.volumeCount ?? 0) > 1 ? (work.volumeCount as number) : 0;
  const read = Math.min(count ?? 0, totalVolumes);
  const setVolumes = (next: number) => {
    const after = volumesRead(next, totalVolumes, status);
    setCount(after.count);
    setStatus(after.status);
  };
  // Done means all of it: the count follows.
  useEffect(() => {
    if (status === "done" && totalVolumes > 0 && (count ?? 0) < totalVolumes)
      setCount(totalVolumes);
  }, [status, count, totalVolumes]);
  // A movie, an album and a book with no volumes are taken in at one go.
  const oneSitting =
    work.mediaType === "movie" ||
    work.mediaType === "album" ||
    (work.mediaType === "book" && totalVolumes === 0);
  const dayLabel = work.mediaType === "movie" ? "Watched on" : "Done on";

  // Watching it again starts a new run: the one being watched now is the last.
  const run = replayCount;
  const watched = useMemo(() => currentRunWatched(runs, run), [runs, run]);
  const allRuns = useMemo(() => flattenForSave(runs), [runs]);

  const setWatched = useCallback(
    (next: WatchedEpisodes) => {
      setRuns((prev) => {
        const list = [...prev.runs];
        while (list.length <= run) list.push({});
        list[run] = next;
        return { runs: list };
      });
      if (!status) setStatus("started");
    },
    [status, run],
  );
  const startRun = useCallback(() => setRuns((prev) => ({ runs: [...prev.runs, {}] })), []);
  const setAllRuns = useCallback((all: WatchedEpisodes) => setRuns(normalizeRuns(all)), []);

  // Watching the last episode finishes the title.
  useEffect(() => {
    if (status === "started" && totalEpisodes > 0 && countWatchedEpisodes(watched) >= totalEpisodes)
      setStatus("done");
  }, [status, watched, totalEpisodes]);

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
    mediaType: work.mediaType,
    initialEntry: entry,
    statusState: { value: status, set: setStatus },
    favoriteState: { value: isFavorite, set: setIsFavorite },
    replayCountState: { value: replayCount, set: setReplayCount },
    watchedEpisodesState: { value: allRuns as WatchedEpisodes, set: setAllRuns },
    watchedAtState: { value: watchedAt, set: setWatchedAt },
    countState: totalVolumes > 0 ? { value: count, set: setCount } : undefined,
    onRewatch: startRun,
    isMovie: oneSitting,
    dayLabel,
    totalEpisodes,
    seasons: hasSeasons ? work.seasons : [],
    progress:
      totalEpisodes > 0
        ? {
            label: !next
              ? work.mediaType === "podcast"
                ? "All heard"
                : "All watched"
              : oneRun
                ? `Episode ${next.episode}`
                : `Season ${next.season}, episode ${next.episode}`,
            watched: countWatchedEpisodes(watched),
            total: totalEpisodes,
            onLogNext: next ? logNext : undefined,
          }
        : totalVolumes > 0
          ? {
              label: read < totalVolumes ? `Volume ${read + 1}` : "All read",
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
    /** The episodes watched in the current run, and how the seasons table changes them. */
    watched,
    setWatched,
    toggleFavorite: () => setIsFavorite((on) => !on),
  };
}
