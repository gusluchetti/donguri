import { useCallback, useEffect, useMemo, useState } from "react";
import {
  countWatchedEpisodes,
  currentRunWatched,
  flattenForSave,
  markEpisode,
  nextEpisode,
  normalizeRuns,
  type RunWatchedEpisodes,
  todayISO,
  type WatchedEpisodes,
} from "~/features/entries/entries.tracking";
import type { FullWork } from "~/features/works/works.functions";
import { SoundEngine } from "~/lib/sound";
import type { TrackingPanelProps } from "./-tracking";

/**
 * One title's log as the page holds it while it is edited: the status, the episodes watched in
 * the current run, the times done. The log band saves it; the seasons table and the activity
 * list read and change the same state. Used by the title page and by the search preview.
 */
export function useTitleLog(work: FullWork) {
  const [isFavorite, setIsFavorite] = useState(false);
  const [runs, setRuns] = useState<RunWatchedEpisodes>({ runs: [{}] });
  const [replayCount, setReplayCount] = useState(0);
  const [watchedAt, setWatchedAt] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const isTv = work.mediaType === "tv_series";
  const hasSeasons = isTv && work.seasons.length > 0;
  const totalEpisodes = hasSeasons
    ? work.seasons.reduce((sum, season) => sum + (season.episodeCount ?? 0), 0)
    : 0;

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
    SoundEngine.stamp();
    setWatched(markEpisode(watched, next.season, next.episode, todayISO()));
  };

  const panel: TrackingPanelProps = {
    wikidataId: work.wikidataId,
    mediaType: work.mediaType,
    statusState: { value: status, set: setStatus },
    favoriteState: { value: isFavorite, set: setIsFavorite },
    replayCountState: { value: replayCount, set: setReplayCount },
    watchedEpisodesState: { value: allRuns as WatchedEpisodes, set: setAllRuns },
    watchedAtState: { value: watchedAt, set: setWatchedAt },
    onRewatch: startRun,
    isMovie: work.mediaType === "movie",
    totalEpisodes,
    seasons: hasSeasons ? work.seasons : [],
    progress:
      totalEpisodes > 0
        ? {
            label: next ? `Season ${next.season}, episode ${next.episode}` : "All watched",
            watched: countWatchedEpisodes(watched),
            total: totalEpisodes,
            onLogNext: next ? logNext : undefined,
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
