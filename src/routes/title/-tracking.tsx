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
import type { Time, WatchedEpisodes } from "~/db/schema";
import { ENTRY_STATUSES, type EntryMark, STATUS_ORDER } from "~/db/words";
import { type EntryView, saveMyEntry } from "~/features/entries/entries.functions";
import { useRemoveEntry } from "~/features/entries/entries.mutations";
import { entryOptions } from "~/features/entries/entries.queries";
import {
  availableMarks,
  changeCurrent,
  countWatchedEpisodes,
  currentEpisodes,
  MARK_LABELS,
  marksAfterEnd,
  markThroughEpisode,
  newestRating,
  sameTimes,
  timesAfterStatus,
  timesDone,
  timesDoneLabel,
  timesHistory,
  todayISO,
  toggleMark,
} from "~/features/entries/entries.tracking";
import { playedFor, STATUS_LABELS } from "~/features/works/works.format";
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
  kind?: string;
  initialEntry?: EntryView | null;
  /** The same entry as it is now: newer than the first once a save made before is answered. */
  latestEntry?: EntryView | null;
  /** `set` puts a saved value back; `change` is the person's choice, which the times follow. */
  statusState: StatePair<string | null> & { change: (v: string) => void };
  favoriteState: StatePair<boolean>;
  ratingState: StatePair<number | null>;
  timesState: StatePair<Time[]>;
  /** `change` is the person's choice, which the volumes follow. */
  marksState: StatePair<EntryMark[]> & { change: (marks: EntryMark[]) => void };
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
    N: "next",
    C: "current",
    D: "done",
    A: "archive",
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
const STATUS_OPTIONS = ENTRY_STATUSES.map((value) => ({
  value,
  get label() {
    return STATUS_LABELS[value];
  },
}));
const asStatus = (value: string | null) => STATUS_ORDER.find((s) => s === value) ?? null;

/** The marks an entry holds; none when there is no entry yet. */
const marksOf = (entry: EntryView | null | undefined): EntryMark[] => entry?.marks ?? [];

/**
 * The marks a title that is done can carry: finished, and for a game all of it, for a book
 * audiobook. Nothing is drawn for one that is not done.
 */
function MarkButtons({
  status,
  kind,
  marks,
  onChange,
}: {
  status: string | null;
  kind?: string;
  marks: EntryMark[];
  onChange: (marks: EntryMark[]) => void;
}) {
  if (status !== "done") return null;
  return (
    <div className="flex flex-wrap gap-2">
      {availableMarks(kind).map((mark) => (
        <Button
          key={mark}
          aria-pressed={marks.includes(mark)}
          onClick={() => onChange(toggleMark(marks, mark))}
        >
          {MARK_LABELS[mark]}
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
 * Under the band: favorite, once more, and the times gone through on the left; on the right, removing,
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
  kind,
  initialEntry,
  latestEntry,
  statusState,
  favoriteState,
  ratingState,
  timesState,
  marksState,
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
  const serverEntry = useRef<EntryView | null>(hasInitial ? (initialEntry ?? null) : null);

  const { value: localStatus, set: setLocalStatus, change: changeStatus } = statusState;
  const { value: localIsFavorite, set: setLocalIsFavorite } = favoriteState;
  const { value: localRating, set: setLocalRating } = ratingState;
  const { value: times, set: setTimes } = timesState;
  const { value: localMarks, set: setLocalMarks, change: changeMarks } = marksState;
  const timesNow = useRef(times);
  timesNow.current = times;
  const localCount = countState?.value ?? null;
  const setLocalCount = countState?.set;

  const syncFromEntry = useCallback(
    (e: EntryView | null) => {
      setLocalRating(e?.rating ?? null);
      setLocalStatus(e?.status ?? null);
      setLocalIsFavorite(e?.isFavorite ?? false);
      setLocalMarks(marksOf(e));
      setTimes(e?.times ?? []);
      setLocalCount?.(e?.episodeProgress ?? null);
    },
    [setLocalRating, setLocalStatus, setLocalIsFavorite, setLocalMarks, setTimes, setLocalCount],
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
    localMarks.join() !== marksOf(serverEntry.current).join() ||
    !sameTimes(times, serverEntry.current?.times ?? []) ||
    (countState !== undefined && localCount !== (serverEntry.current?.episodeProgress ?? null));

  // One save at a time. The timer can come due while a save is still on its way (a slow
  // connection, or a save made by hand a moment earlier): that call does nothing, and once the
  // save has settled the timer looks again and sends whatever is still unsaved.
  const saving = useRef(false);

  // Coming back to a title before its last save was answered draws the page from the copy it had
  // before the save. The entry then arrives, newer, and takes its place, unless something was
  // changed here meanwhile.
  const isStale =
    !!latestEntry &&
    new Date(latestEntry.updatedAt).getTime() >
      new Date(serverEntry.current?.updatedAt ?? 0).getTime();
  useEffect(() => {
    if (!isStale || !latestEntry || isDirty || saving.current) return;
    setEntry(latestEntry);
    serverEntry.current = latestEntry;
    syncFromEntry(latestEntry);
  }, [isStale, latestEntry, isDirty, syncFromEntry]);

  const handleSaveRef = useRef<(() => void) | undefined>(undefined);
  const autoSaveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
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
            marks: localMarks,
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
            kind: null,
            type: null,
            status,
            marks: localMarks,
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
              marks: localMarks,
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
    localMarks,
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
    localMarks,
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

  const handleStatusChange = (next: string) => {
    if (next !== localStatus) changeStatus(next);
  };

  // A series marked finished with no episode ticked: the band offers to log all of them.
  const handleMarks = (next: EntryMark[]) => {
    const finishes = next.includes("finished") && !localMarks.includes("finished");
    const none = countWatchedEpisodes(currentEpisodes(times)) === 0;
    setShowMarkAllPrompt(finishes && kind === "tv" && totalEpisodes > 0 && none);
    changeMarks(next);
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
  // rate a movie after watching it), anything else as current.
  // The rating belongs to the time under way. Taking it back leaves the one given before.
  const rate = (rating: number | null) => {
    const status = localStatus ?? (rating == null ? null : oneSitting ? "done" : "current");
    const on = localStatus || !status ? times : timesAfterStatus(times, null, status, today);
    const rated = on.length ? changeCurrent(on, { rating: rating ?? undefined }) : on;
    if (oneSitting)
      setLocalMarks(marksAfterEnd(localMarks, on, timesDone(times) > 0, timesDone(on) > 0));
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
          <MarkButtons status={localStatus} kind={kind} marks={localMarks} onChange={handleMarks} />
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

      {showMarkAllPrompt && localStatus === "done" && (
        <p className="flex flex-wrap items-center gap-2 m-0 py-2 border-b border-line">
          {m.log_all_episodes()}
          <Button variant="primary" size="small" onClick={handleMarkAllEpisodes}>
            {m.yes_log_all()}
          </Button>
          <Button size="small" onClick={() => setShowMarkAllPrompt(false)}>
            {m.no_answer()}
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
