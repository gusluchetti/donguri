import { Check } from "@phosphor-icons/react/dist/csr/Check";
import { Minus } from "@phosphor-icons/react/dist/csr/Minus";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "~/components/Button";
import { Choice } from "~/components/Choice";
import { Field } from "~/components/Field";
import { Knob } from "~/components/Knob";
import { ProgressBar } from "~/components/ProgressBar";
import { Spinner } from "~/components/Spinner";
import { type EntryView, saveMyEntry } from "~/features/entries/entries.functions";
import { useRemoveEntry } from "~/features/entries/entries.mutations";
import { entryOptions } from "~/features/entries/entries.queries";
import {
  availableTags,
  countWatchedEpisodes,
  markThroughEpisode,
  replayCountLabel,
  STATUS_LABELS,
  STATUS_ORDER,
  TAG_LABELS,
  type TagValue,
  todayISO,
  toggleTag,
  type WatchedEpisodes,
} from "~/features/entries/entries.tracking";
import { useAction } from "~/hooks/use-action";
import { cn } from "~/lib/cn";
import { useHotkey } from "~/lib/hotkeys/use-hotkey";
import { libraryChanged } from "~/lib/query";
import type { Season } from "./-episodes";

/**
 * How long after the last change the log saves itself. Long enough that turning the knob is one
 * save, not one per rating it passes; short enough that "Saved" follows the hand.
 */
const SAVE_PAUSE_MS = 400;

type StatePair<T> = { value: T; set: (v: T) => void };

export type TrackingPanelProps = {
  wikidataId: string;
  mediaType?: string;
  initialEntry?: EntryView | null;
  statusState?: StatePair<string | null>;
  favoriteState?: StatePair<boolean>;
  replayCountState?: StatePair<number>;
  watchedEpisodesState?: StatePair<WatchedEpisodes>;
  watchedAtState?: StatePair<string | null>;
  /** A title counted in volumes: how many are read. Kept in the entry's plain counter. */
  countState?: StatePair<number | null>;
  onRewatch?: () => void;
  /** Taken in at one go (a movie, an album, a novel): it has a day, and rating it means done. */
  isMovie?: boolean;
  /** What the day is called: "Watched on" for a movie. */
  dayLabel?: string;
  totalEpisodes?: number;
  seasons?: Season[];
  /** Off where the page has its own use for the keys (search): no P, W, D, A, =, S. */
  shortcuts?: boolean;
  /** For a title with episodes or volumes: where you are, and how to log the next one. */
  progress?: {
    label: string;
    watched: number;
    total: number;
    /** What is counted, and what is done to it: "episodes" are "watched", "volumes" "read". */
    unit?: "episode" | "volume";
    onLogNext?: () => void;
    /** Volumes only: set the count outright, to fix a slip or catch up. */
    onSet?: (count: number) => void;
  };
};

type TrackingShortcutArgs = {
  loaded: boolean;
  notBusy: boolean;
  isDirty: boolean;
  hasServerEntry: boolean;
  setLocalStatus: (v: string | null) => void;
  focusRating: () => void;
  handleSave: () => void;
  handleRemove: () => void;
};

function useTrackingShortcuts({
  loaded,
  notBusy,
  isDirty,
  hasServerEntry,
  setLocalStatus,
  focusRating,
  handleSave,
  handleRemove,
}: TrackingShortcutArgs) {
  const statusKeyMap: Record<string, string> = {
    P: "planned",
    W: "started",
    D: "done",
    A: "archived",
  };

  for (const [key, status] of Object.entries(statusKeyMap)) {
    // biome-ignore lint/correctness/useHookAtTopLevel: static iteration over constant map
    useHotkey(key, () => setLocalStatus(status), {
      enabled: loaded && notBusy,
    });
  }

  // "=" puts the keyboard on the knob: the digits typed next are the rating.
  useHotkey("=", focusRating, { enabled: loaded && notBusy });

  useHotkey("S", handleSave, { enabled: loaded && notBusy && isDirty });

  useHotkey("Shift+D", handleRemove, {
    enabled: loaded && notBusy && hasServerEntry,
  });
}

// In the order a title moves through them.
const STATUS_OPTIONS = (["planned", "started", "done", "archived"] as const).map((value) => ({
  value,
  label: STATUS_LABELS[value],
}));
const asStatus = (value: string | null) => STATUS_ORDER.find((s) => s === value) ?? null;

/** The tags an entry holds; none when there is no entry yet. */
const tagsOf = (entry: EntryView | null | undefined): TagValue[] => entry?.tags ?? [];

/**
 * The marks a done title can carry: for a game, that its ending was reached, or all of it.
 * Nothing is drawn for a title that is not done or a kind that has no tags.
 */
function TagButtons({
  status,
  mediaType,
  tags,
  onChange,
}: {
  status: string | null;
  mediaType?: string;
  tags: TagValue[];
  onChange: (tags: TagValue[]) => void;
}) {
  const choices = availableTags(mediaType);
  if (status !== "done" || choices.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {choices.map((tag) => (
        <Button
          key={tag}
          aria-pressed={tags.includes(tag)}
          onClick={() => onChange(toggleTag(tags, tag))}
        >
          {TAG_LABELS[tag]}
        </Button>
      ))}
    </div>
  );
}

type LogFootProps = {
  isFavorite: boolean;
  onFavorite: () => void;
  /** How many times over the title is done: shown, with a way to take one back, from the second. */
  replayCount: number;
  onReplayLess: () => void;
  isDirty: boolean;
  hasServerEntry: boolean;
  actionState: "idle" | "pending" | "done" | "error";
  onSave: () => void;
  onRemove: () => void;
};

/**
 * Under the band: favorite and the times done on the left; on the right, removing, and whether
 * the log is saved. Saving needs no button: it is one only when a save has failed.
 */
function LogFoot({
  isFavorite,
  onFavorite,
  replayCount,
  onReplayLess,
  isDirty,
  hasServerEntry,
  actionState,
  onSave,
  onRemove,
}: LogFootProps) {
  // Every change saves itself a moment later, so an unsaved change is one being saved.
  const saving = isDirty || actionState === "pending";
  const timesDone = replayCountLabel(replayCount);

  return (
    <div className="logfoot">
      <Button size="small" aria-pressed={isFavorite} onClick={onFavorite}>
        Favorite
      </Button>
      {timesDone && (
        <>
          <span className="meta">{timesDone}</span>
          <Button icon size="small" onClick={onReplayLess} title="One time fewer">
            <Minus size={14} />
          </Button>
        </>
      )}
      {hasServerEntry && (
        <Button
          size="small"
          onClick={onRemove}
          disabled={actionState === "pending"}
          title="Remove from your catalog"
          className="ml-auto"
        >
          Remove
        </Button>
      )}
      {actionState === "error" ? (
        <Button
          variant="primary"
          size="small"
          onClick={onSave}
          className={hasServerEntry ? undefined : "ml-auto"}
        >
          Not saved. Try again
        </Button>
      ) : (
        // Both words hold the one place, so nothing beside them moves as they trade.
        <span className={cn("swap meta", !hasServerEntry && "ml-auto")}>
          <span className="dg-ellipsis" aria-hidden={!saving} data-on={saving}>
            Saving
          </span>
          <span aria-hidden={saving} data-on={!saving}>
            <Check size={12} /> Saved
          </span>
        </span>
      )}
    </div>
  );
}

type Progress = NonNullable<TrackingPanelProps["progress"]>;

/** What a title is counted in, and what is done to one: episodes are watched, volumes read. */
const unitOf = (progress: Progress) =>
  progress.unit === "volume"
    ? { one: "volume", plural: "Volumes", done: "read" }
    : { one: "episode", plural: "Episodes", done: "watched" };

/** Where you are in a title: the next one, how many of how many, and the bar. */
function ProgressRows({ progress }: { progress: Progress }) {
  const unit = unitOf(progress);
  return (
    <>
      <p className="plabel">
        <b>{progress.label}</b>
        {progress.onSet ? (
          <span className="flex items-center gap-1">
            <Field
              type="number"
              aria-label={`${unit.plural} ${unit.done}`}
              className="w-16"
              min={0}
              max={progress.total}
              value={progress.watched}
              onChange={(e) => progress.onSet?.(Number(e.target.value))}
            />
            of {progress.total} {unit.plural.toLowerCase()}
          </span>
        ) : (
          <span>
            {progress.watched} of {progress.total} {unit.plural.toLowerCase()}
          </span>
        )}
      </p>
      <ProgressBar
        label={`${unit.plural} ${unit.done}`}
        value={progress.watched}
        max={progress.total}
      />
    </>
  );
}

export function TrackingPanel({
  wikidataId,
  mediaType,
  initialEntry,
  statusState,
  favoriteState,
  replayCountState,
  watchedEpisodesState,
  watchedAtState,
  countState,
  onRewatch,
  isMovie,
  dayLabel = "Watched on",
  totalEpisodes = 0,
  seasons = [],
  progress,
  shortcuts = true,
}: TrackingPanelProps) {
  const knob = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const queryClient = useQueryClient();
  const hasInitial = initialEntry !== undefined;
  const action = useAction();
  const removeEntry = useRemoveEntry();

  const [entry, setEntry] = useState<EntryView | null>(hasInitial ? initialEntry : null);
  const [loaded, setLoaded] = useState(hasInitial);
  const [localRating, setLocalRating] = useState<number | null>(
    hasInitial ? (initialEntry?.rating ?? null) : null,
  );
  const [fallbackStatus, setFallbackStatus] = useState<string | null>(
    hasInitial ? (initialEntry?.status ?? null) : null,
  );
  const [fallbackFav, setFallbackFav] = useState(
    hasInitial ? (initialEntry?.isFavorite ?? false) : false,
  );
  const [localTags, setLocalTags] = useState<TagValue[]>(tagsOf(initialEntry));
  const [fallbackReplayCount, setFallbackReplayCount] = useState(
    hasInitial ? (initialEntry?.replayCount ?? 0) : 0,
  );
  const serverEntry = useRef<EntryView | null>(hasInitial ? (initialEntry ?? null) : null);

  const localStatus = statusState ? statusState.value : fallbackStatus;
  const setLocalStatus = statusState ? statusState.set : setFallbackStatus;
  const localIsFavorite = favoriteState ? favoriteState.value : fallbackFav;
  const setLocalIsFavorite = favoriteState ? favoriteState.set : setFallbackFav;
  const localReplayCount = replayCountState ? replayCountState.value : fallbackReplayCount;
  const setLocalReplayCount = replayCountState ? replayCountState.set : setFallbackReplayCount;
  const localWatchedEpisodes = watchedEpisodesState?.value ?? {};
  const setLocalWatchedEpisodes = watchedEpisodesState?.set;
  const localWatchedAt = watchedAtState?.value ?? null;
  const localCount = countState?.value ?? null;
  const setLocalCount = countState?.set;
  // Tags belong to a done title: any other status carries none, whatever was picked before.
  const tags = localStatus === "done" ? localTags : [];
  const setLocalWatchedAt = watchedAtState?.set;

  const syncFromEntry = useCallback(
    (e: EntryView | null) => {
      setLocalRating(e?.rating ?? null);
      setLocalStatus(e?.status ?? null);
      setLocalIsFavorite(e?.isFavorite ?? false);
      setLocalTags(tagsOf(e));
      setLocalReplayCount(e?.replayCount ?? 0);
      setLocalWatchedEpisodes?.((e?.watchedEpisodes as WatchedEpisodes) ?? {});
      setLocalWatchedAt?.(e?.watchedAt ?? null);
      setLocalCount?.(e?.episodeProgress ?? null);
    },
    [
      setLocalStatus,
      setLocalIsFavorite,
      setLocalReplayCount,
      setLocalWatchedEpisodes,
      setLocalWatchedAt,
      setLocalCount,
    ],
  );

  const prevStatusRef = useRef(localStatus);

  useEffect(() => {
    if (localStatus !== prevStatusRef.current && prevStatusRef.current !== null) {
    }
    prevStatusRef.current = localStatus;
  }, [localStatus]);

  const entryQuery = useQuery({
    ...entryOptions(wikidataId),
    enabled: !hasInitial,
  });

  useEffect(() => {
    if (hasInitial || entryQuery.isPending || loaded) return;
    const e = entryQuery.data ?? null;
    setEntry(e);
    syncFromEntry(e);
    serverEntry.current = e;
    setLoaded(true);
  }, [hasInitial, entryQuery.isPending, entryQuery.data, syncFromEntry, loaded]);

  const isDirty =
    localRating !== (serverEntry.current?.rating ?? null) ||
    localStatus !== (serverEntry.current?.status ?? null) ||
    localIsFavorite !== (serverEntry.current?.isFavorite ?? false) ||
    tags.join() !== tagsOf(serverEntry.current).join() ||
    localReplayCount !== (serverEntry.current?.replayCount ?? 0) ||
    JSON.stringify(localWatchedEpisodes) !==
      JSON.stringify((serverEntry.current?.watchedEpisodes as WatchedEpisodes) ?? {}) ||
    localWatchedAt !== (serverEntry.current?.watchedAt ?? null) ||
    (countState !== undefined && localCount !== (serverEntry.current?.episodeProgress ?? null));

  const handleSaveRef = useRef<(() => void) | undefined>(undefined);
  const autoSaveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // One save at a time. The timer can come due while a save is still on its way (a slow
  // connection, or a save made by hand a moment earlier): that call does nothing, and once the
  // save has settled the timer looks again and sends whatever is still unsaved.
  const saving = useRef(false);
  const [savesSettled, setSavesSettled] = useState(0);

  const handleSave = useCallback(async () => {
    const status = localStatus as NonNullable<EntryView["status"]>;
    if (!status || saving.current) return;
    saving.current = true;
    clearTimeout(autoSaveTimer.current);
    const prev = entry;
    setEntry((e) =>
      e
        ? {
            ...e,
            status,
            tags,
            rating: localRating,
            isFavorite: localIsFavorite,
            replayCount: localReplayCount,
            updatedAt: new Date(),
          }
        : ({
            id: "",
            userId: "",
            workWikidataId: wikidataId,
            workTitle: null,
            mediaType: null,
            animationOrigin: null,
            status,
            tags,
            rating: localRating,

            episodeProgress: null,
            isFavorite: localIsFavorite,
            replayCount: localReplayCount,
            completedAt: null,
            watchedEpisodes: null,
            watchedAt: null,
            rkey: wikidataId,
            syncedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          } as EntryView),
    );
    try {
      await action.run(async () => {
        try {
          const hasWatchedEps = Object.keys(localWatchedEpisodes).length > 0;
          await saveMyEntry({
            data: {
              wikidataId,
              status,
              tags,
              rating: localRating,

              episodeProgress: countState ? localCount : prev?.episodeProgress,
              isFavorite: localIsFavorite,
              replayCount: localReplayCount,
              watchedEpisodes: hasWatchedEps ? localWatchedEpisodes : undefined,
              watchedAt: localWatchedAt,
            },
          });
          // One read brings back what was stored: the entry is refetched with the rest of this
          // person's data on screen, and read from there.
          await libraryChanged(queryClient);
          const fresh = await queryClient.fetchQuery(entryOptions(wikidataId));
          setEntry(fresh);
          serverEntry.current = fresh;
          router.invalidate();
        } catch (err) {
          setEntry(prev);
          syncFromEntry(prev);
          throw err;
        }
      });
    } finally {
      saving.current = false;
      setSavesSettled((n) => n + 1);
    }
  }, [
    entry,
    localStatus,
    tags,
    localRating,
    localIsFavorite,
    localReplayCount,
    localWatchedEpisodes,
    localWatchedAt,
    wikidataId,
    router,
    queryClient,
    action,
    syncFromEntry,
    localCount,
    countState,
  ]);

  handleSaveRef.current = handleSave;

  // Leaving before the pause is over (another page, another row of the search) saves what is unsaved.
  const unsaved = useRef(false);
  unsaved.current = isDirty && !!localStatus;
  useEffect(
    () => () => {
      if (unsaved.current) handleSaveRef.current?.();
    },
    [],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: unified auto-save watches all dirty fields, and looks again when a save settles
  useEffect(() => {
    if (!localStatus || !isDirty) return;
    clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = setTimeout(() => {
      handleSaveRef.current?.();
    }, SAVE_PAUSE_MS);
    return () => clearTimeout(autoSaveTimer.current);
  }, [
    localStatus,
    isDirty,
    localRating,
    localIsFavorite,
    localTags,
    localReplayCount,
    localWatchedEpisodes,
    localWatchedAt,
    localCount,
    savesSettled,
  ]);

  async function handleRemove() {
    await action.run(async () => {
      await removeEntry.mutateAsync({ wikidataId });
      // The title's page stays; its log is empty again.
      setEntry(null);
      serverEntry.current = null;
      syncFromEntry(null);
    });
  }

  const wasCompletedBeforePlaying = useRef(false);

  const handleStatusChange = useCallback(
    (s: string) => {
      if (s === localStatus) {
        if (s === "done") {
          setLocalReplayCount(localReplayCount + 1);
          onRewatch?.();
        }
        return;
      }
      if (localStatus === "done" && s === "started") {
        wasCompletedBeforePlaying.current = true;
      }
      if (s === "done" && wasCompletedBeforePlaying.current) {
        wasCompletedBeforePlaying.current = false;
        setLocalReplayCount(localReplayCount + 1);
        onRewatch?.();
      }

      // Check if changing to "done" for a TV series with episodes
      if (s === "done" && totalEpisodes > 0 && setLocalWatchedEpisodes) {
        const isTvSeries = mediaType === "tv_series" || mediaType === "anime";
        if (isTvSeries) {
          const watchedCount = countWatchedEpisodes(localWatchedEpisodes);
          if (watchedCount === 0) {
            // Show prompt instead of immediately setting status
            setPendingCompletedStatus(s);
            setShowMarkAllPrompt(true);
            return;
          }
        }
      }

      setLocalStatus(s);
    },
    [
      localStatus,
      localReplayCount,
      totalEpisodes,
      mediaType,
      localWatchedEpisodes,
      setLocalStatus,
      setLocalReplayCount,
      setLocalWatchedEpisodes,
      onRewatch,
    ],
  );

  const [showMarkAllPrompt, setShowMarkAllPrompt] = useState(false);
  const [pendingCompletedStatus, setPendingCompletedStatus] = useState<string | null>(null);
  const notBusy = action.state !== "pending";

  const handleMarkAllEpisodes = useCallback(() => {
    if (!setLocalWatchedEpisodes || seasons.length === 0) return;

    // Create a new watched episodes object with all episodes marked
    let newWatched: WatchedEpisodes = { ...localWatchedEpisodes };
    const today = todayISO();

    for (const season of seasons) {
      if (season.episodeCount && season.episodeCount > 0) {
        newWatched = markThroughEpisode(
          newWatched,
          season.seasonNumber,
          season.episodeCount,
          today,
        );
      }
    }

    setLocalWatchedEpisodes(newWatched);
    if (pendingCompletedStatus) {
      setLocalStatus(pendingCompletedStatus);
    }
    setShowMarkAllPrompt(false);
    setPendingCompletedStatus(null);
  }, [
    seasons,
    localWatchedEpisodes,
    setLocalWatchedEpisodes,
    pendingCompletedStatus,
    setLocalStatus,
  ]);

  const handleCancelMarkAll = useCallback(() => {
    // Just set the status to done without marking episodes
    if (pendingCompletedStatus) {
      setLocalStatus(pendingCompletedStatus);
    }
    setShowMarkAllPrompt(false);
    setPendingCompletedStatus(null);
  }, [pendingCompletedStatus, setLocalStatus]);

  useTrackingShortcuts({
    loaded: loaded && shortcuts,
    notBusy,
    isDirty,
    hasServerEntry: !!serverEntry.current?.status,
    setLocalStatus,
    focusRating: () => knob.current?.focus(),
    handleSave,
    handleRemove,
  });

  const today = todayISO();

  if (!loaded) {
    return (
      <div className="log">
        <Spinner size={12} />
      </div>
    );
  }

  // Turning the knob on a title with no status puts it in the catalog: a movie as done (you
  // rate a movie after watching it), anything else as started.
  const rate = (rating: number | null) => {
    setLocalRating(rating);
    if (rating != null && !localStatus) setLocalStatus(isMovie ? "done" : "started");
  };

  return (
    <div className="log">
      <section className="logband" aria-label="Your log">
        <Choice
          label="Status"
          options={STATUS_OPTIONS}
          value={asStatus(localStatus)}
          onChange={handleStatusChange}
          className="log-status"
        />
        <div className="log-detail">
          {progress && <ProgressRows progress={progress} />}
          {localStatus && isMovie && setLocalWatchedAt && (
            <div className="flex items-center gap-2 text-ink-2">
              {dayLabel}
              <Field
                type="date"
                aria-label={dayLabel}
                value={localWatchedAt ?? ""}
                max={today}
                onChange={(e) => setLocalWatchedAt(e.target.value || null)}
              />
            </div>
          )}
          <TagButtons
            status={localStatus}
            mediaType={mediaType}
            tags={localTags}
            onChange={setLocalTags}
          />
        </div>
        <div className="log-rating">
          <span>Your rating</span>
          <Knob ref={knob} value={localRating} onChange={rate} />
        </div>
        {progress?.onLogNext && (
          <Button variant="primary" className="log-action" onClick={progress.onLogNext}>
            Log next {unitOf(progress).one}
          </Button>
        )}
      </section>

      {showMarkAllPrompt && (
        <p className="flex flex-wrap items-center gap-2 m-0 py-2 border-b border-line">
          Mark all episodes as watched?
          <Button variant="primary" size="small" onClick={handleMarkAllEpisodes}>
            Yes, mark all
          </Button>
          <Button size="small" onClick={handleCancelMarkAll}>
            No, only the status
          </Button>
        </p>
      )}

      {localStatus && (
        <LogFoot
          isFavorite={localIsFavorite}
          onFavorite={() => setLocalIsFavorite(!localIsFavorite)}
          replayCount={localStatus === "done" ? localReplayCount : 0}
          onReplayLess={() => setLocalReplayCount(Math.max(0, localReplayCount - 1))}
          isDirty={isDirty}
          hasServerEntry={!!serverEntry.current?.status}
          actionState={action.state}
          onSave={handleSave}
          onRemove={handleRemove}
        />
      )}
    </div>
  );
}
