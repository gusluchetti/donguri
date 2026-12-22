import { Check } from "@phosphor-icons/react/dist/csr/Check";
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
  changeCurrent,
  countWatchedEpisodes,
  currentEpisodes,
  markThroughEpisode,
  newestRating,
  STATUS_LABELS,
  STATUS_ORDER,
  sameTimes,
  TAG_LABELS,
  type TagValue,
  type Time,
  timesAfterStatus,
  timesDoneLabel,
  timesHistory,
  todayISO,
  toggleTag,
  type WatchedEpisodes,
} from "~/features/entries/entries.tracking";
import { playedFor } from "~/features/works/works.format";
import { useAction } from "~/hooks/use-action";
import { cn } from "~/lib/cn";
import { useHotkey } from "~/lib/hotkeys/use-hotkey";
import { libraryChanged } from "~/lib/query";
import { m } from "~/paraglide/messages";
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
  /** `set` puts a saved value back; `change` is the person's choice, which the times follow. */
  statusState: StatePair<string | null> & { change: (v: string) => void };
  favoriteState: StatePair<boolean>;
  ratingState: StatePair<number | null>;
  timesState: StatePair<Time[]>;
  /** The episodes of the time under way, changed all at once. */
  onEpisodes?: (episodes: WatchedEpisodes) => void;
  /** A title counted in volumes: how many are read. Kept in the entry's plain counter. */
  countState?: StatePair<number | null>;
  onAgain: () => void;
  /** Taken in at one go (a movie, an album, a novel): it has a day, and rating it means done. */
  oneSitting?: boolean;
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
  changeStatus: (v: string) => void;
  focusRating: () => void;
  handleSave: () => void;
  handleRemove: () => void;
};

function useTrackingShortcuts({
  loaded,
  notBusy,
  isDirty,
  hasServerEntry,
  changeStatus,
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
    useHotkey(key, () => changeStatus(status), {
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
  get label() {
    return STATUS_LABELS[value];
  },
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
  times: Time[];
  minutesPlayed?: number | null;
  /** Only for a title that is done. */
  onAgain?: () => void;
  isDirty: boolean;
  hasServerEntry: boolean;
  actionState: "idle" | "pending" | "done" | "error";
  onSave: () => void;
  onRemove: () => void;
};

/**
 * Under the band: favorite, once more, and the times done on the left; on the right, removing,
 * and whether the log is saved. Saving needs no button: it is one only when a save has failed.
 */
function LogFoot({
  isFavorite,
  onFavorite,
  times,
  minutesPlayed,
  onAgain,
  isDirty,
  hasServerEntry,
  actionState,
  onSave,
  onRemove,
}: LogFootProps) {
  // Every change saves itself a moment later, so an unsaved change is one being saved.
  const saving = isDirty || actionState === "pending";
  const history = [timesDoneLabel(times), ...timesHistory(times, todayISO())].filter(Boolean);
  const facts = [playedFor(minutesPlayed), ...(history.length > 1 ? history : [])].filter(Boolean);

  return (
    <div className="logfoot">
      <Button size="small" aria-pressed={isFavorite} onClick={onFavorite}>
        {m.favorite()}
      </Button>
      {onAgain && (
        <Button size="small" onClick={onAgain}>
          {m.again()}
        </Button>
      )}
      {facts.length > 0 && <span className="meta">{facts.join(" · ")}</span>}
      {hasServerEntry && (
        <Button
          size="small"
          onClick={onRemove}
          disabled={actionState === "pending"}
          title={m.remove_from_your_catalog()}
          className="ml-auto"
        >
          {m.remove()}
        </Button>
      )}
      {actionState === "error" ? (
        <Button
          variant="primary"
          size="small"
          onClick={onSave}
          className={hasServerEntry ? undefined : "ml-auto"}
        >
          {m.not_saved_try_again_2()}
        </Button>
      ) : (
        // Both words hold the one place, so nothing beside them moves as they trade.
        <span className={cn("swap meta", !hasServerEntry && "ml-auto")}>
          <span className="dg-ellipsis" aria-hidden={!saving} data-on={saving}>
            {m.saving()}
          </span>
          <span aria-hidden={saving} data-on={!saving}>
            <Check size={12} /> {m.saved()}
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
    ? { done: m.volumes_read, of: m.of_volumes, next: m.log_next_volume }
    : { done: m.episodes_watched, of: m.of_episodes, next: m.log_next_episode };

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
              aria-label={unit.done()}
              className="w-16"
              min={0}
              max={progress.total}
              value={progress.watched}
              onChange={(e) => progress.onSet?.(Number(e.target.value))}
            />
            {unit.of({ total: progress.total })}
          </span>
        ) : (
          <span>
            {progress.watched} {unit.of({ total: progress.total })}
          </span>
        )}
      </p>
      <ProgressBar label={unit.done()} value={progress.watched} max={progress.total} />
    </>
  );
}

export function TrackingPanel({
  wikidataId,
  mediaType,
  initialEntry,
  statusState,
  favoriteState,
  ratingState,
  timesState,
  onEpisodes,
  countState,
  onAgain,
  oneSitting,
  dayLabel = m.watched_on(),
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
  const [localTags, setLocalTags] = useState<TagValue[]>(tagsOf(initialEntry));
  const serverEntry = useRef<EntryView | null>(hasInitial ? (initialEntry ?? null) : null);

  const { value: localStatus, set: setLocalStatus, change: changeStatus } = statusState;
  const { value: localIsFavorite, set: setLocalIsFavorite } = favoriteState;
  const { value: localRating, set: setLocalRating } = ratingState;
  const { value: times, set: setTimes } = timesState;
  const timesNow = useRef(times);
  timesNow.current = times;
  const localCount = countState?.value ?? null;
  const setLocalCount = countState?.set;
  // Tags belong to a title that was done at least once, and stay while it is gone through again.
  const tags = times.some((time) => time.done) ? localTags : [];

  const syncFromEntry = useCallback(
    (e: EntryView | null) => {
      setLocalRating(e?.rating ?? null);
      setLocalStatus(e?.status ?? null);
      setLocalIsFavorite(e?.isFavorite ?? false);
      setLocalTags(tagsOf(e));
      setTimes(e?.times ?? []);
      setLocalCount?.(e?.episodeProgress ?? null);
    },
    [setLocalRating, setLocalStatus, setLocalIsFavorite, setTimes, setLocalCount],
  );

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
    !sameTimes(times, serverEntry.current?.times ?? []) ||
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
            times,
            loggedAt: new Date(),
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
            times,
            note: null,
            noteSpoilers: false,
            notePublic: false,
            completedAt: null,
            rkey: wikidataId,
            syncedAt: null,
            createdAt: new Date(),
            loggedAt: new Date(),
            updatedAt: new Date(),
          } as EntryView),
    );
    try {
      await action.run(async () => {
        try {
          await saveMyEntry({
            data: {
              wikidataId,
              status,
              tags,
              rating: localRating,

              episodeProgress: countState ? localCount : prev?.episodeProgress,
              isFavorite: localIsFavorite,
              times,
            },
          });
          // One read brings back what was stored: the entry is refetched with the rest of this
          // person's data on screen, and read from there.
          await libraryChanged(queryClient);
          const fresh = await queryClient.fetchQuery(entryOptions(wikidataId));
          setEntry(fresh);
          serverEntry.current = fresh;
          // As stored, unless they have changed again meanwhile: the server settles them.
          if (fresh && timesNow.current === times) setTimes(fresh.times);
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
    times,
    wikidataId,
    router,
    queryClient,
    action,
    syncFromEntry,
    localCount,
    countState,
    setTimes,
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
    times,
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

  // A series set to done with no episode ticked asks first whether all of them were watched.
  const handleStatusChange = (next: string) => {
    if (next === localStatus) return;
    const isSeries = mediaType === "tv_series" || mediaType === "anime";
    const none = countWatchedEpisodes(currentEpisodes(times)) === 0;
    if (next === "done" && isSeries && totalEpisodes > 0 && none) setShowMarkAllPrompt(true);
    else changeStatus(next);
  };

  const [showMarkAllPrompt, setShowMarkAllPrompt] = useState(false);
  const notBusy = action.state !== "pending";

  const handleMarkAllEpisodes = () => {
    const today = todayISO();
    let episodes = currentEpisodes(times);
    for (const season of seasons) {
      if (season.episodeCount) {
        episodes = markThroughEpisode(episodes, season.seasonNumber, season.episodeCount, today);
      }
    }
    onEpisodes?.(episodes);
    setShowMarkAllPrompt(false);
  };
  /** Only the status: no episode is marked. */
  const handleCancelMarkAll = () => {
    changeStatus("done");
    setShowMarkAllPrompt(false);
  };

  useTrackingShortcuts({
    loaded: loaded && shortcuts,
    notBusy,
    isDirty,
    hasServerEntry: !!serverEntry.current?.status,
    changeStatus: handleStatusChange,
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
  // The rating belongs to the time under way. Taking it back leaves the one given before.
  const rate = (rating: number | null) => {
    const status = localStatus ?? (rating == null ? null : oneSitting ? "done" : "started");
    const on = localStatus || !status ? times : timesAfterStatus(times, null, status, today);
    const rated = on.length ? changeCurrent(on, { rating: rating ?? undefined }) : on;
    setLocalStatus(status);
    setTimes(rated);
    setLocalRating(rating ?? newestRating(rated));
  };

  return (
    <div className="log">
      <section className="logband" aria-label={m.your_log()}>
        <Choice
          label={m.status()}
          options={STATUS_OPTIONS}
          value={asStatus(localStatus)}
          onChange={handleStatusChange}
          className="log-status"
        />
        <div className="log-detail">
          {progress && <ProgressRows progress={progress} />}
          {localStatus === "done" && oneSitting && (
            <div className="flex items-center gap-2 text-ink-2">
              {dayLabel}
              <Field
                type="date"
                aria-label={dayLabel}
                value={times.at(-1)?.finishedOn ?? ""}
                max={today}
                onChange={(e) =>
                  setTimes(changeCurrent(times, { finishedOn: e.target.value || undefined }))
                }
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
          <span>{m.your_rating()}</span>
          <Knob ref={knob} value={localRating} onChange={rate} />
        </div>
        {progress?.onLogNext && (
          <Button variant="primary" className="log-action" onClick={progress.onLogNext}>
            {unitOf(progress).next()}
          </Button>
        )}
      </section>

      {showMarkAllPrompt && (
        <p className="flex flex-wrap items-center gap-2 m-0 py-2 border-b border-line">
          {m.mark_all_episodes_as_watched()}
          <Button variant="primary" size="small" onClick={handleMarkAllEpisodes}>
            {m.yes_mark_all()}
          </Button>
          <Button size="small" onClick={handleCancelMarkAll}>
            {m.no_only_the_status()}
          </Button>
        </p>
      )}

      {localStatus && (
        <LogFoot
          isFavorite={localIsFavorite}
          onFavorite={() => setLocalIsFavorite(!localIsFavorite)}
          times={times}
          minutesPlayed={entry?.minutesPlayed}
          onAgain={localStatus === "done" ? onAgain : undefined}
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
