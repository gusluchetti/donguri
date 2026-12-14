import { Archive, Check, Compass, Minus, Play, Star } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "~/components/Button";
import { IconButton } from "~/components/IconButton";
import { Spinner } from "~/components/Spinner";
import { type EntryView, saveMyEntry } from "~/features/entries/entries.functions";
import { useRemoveEntry } from "~/features/entries/entries.mutations";
import { entryOptions } from "~/features/entries/entries.queries";
import {
  availableTags,
  countWatchedEpisodes,
  markThroughEpisode,
  ratingColor,
  replayCountLabel,
  STATUS_LABELS,
  STATUS_ORDER,
  type StatusValue,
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
import { SoundEngine } from "~/lib/sound";
import type { Season } from "./-episodes";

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
  onRewatch?: () => void;
  isMovie?: boolean;
  totalEpisodes?: number;
  seasons?: Season[];
  children?: React.ReactNode;
};

function useRatingKeyboard(
  ratingMode: boolean,
  setRatingMode: (v: boolean) => void,
  setLocalRating: (v: number | null) => void,
) {
  useEffect(() => {
    if (!ratingMode) return;

    const buf = { current: "" };

    const commit = () => {
      const val = Number.parseInt(buf.current, 10);
      if (!Number.isNaN(val) && val >= 0 && val <= 100) setLocalRating(val);
      buf.current = "";
      setRatingMode(false);
    };

    const cancel = () => {
      buf.current = "";
      setRatingMode(false);
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        cancel();
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        commit();
        return;
      }
      if (e.key >= "0" && e.key <= "9") {
        e.preventDefault();
        buf.current += e.key;
        const val = Number.parseInt(buf.current, 10);
        if (buf.current.length >= 3 || (buf.current.length === 2 && val > 10)) commit();
        return;
      }
      cancel();
    };

    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [ratingMode, setRatingMode, setLocalRating]);
}

type TrackingShortcutArgs = {
  loaded: boolean;
  notBusy: boolean;
  localStatus: string | null;
  isDirty: boolean;
  ratingMode: boolean;
  hasServerEntry: boolean;
  setLocalStatus: (v: string | null) => void;
  setRatingMode: (v: boolean) => void;
  handleSave: () => void;
  handleRemove: () => void;
};

function useTrackingShortcuts({
  loaded,
  notBusy,
  localStatus,
  isDirty,
  ratingMode,
  hasServerEntry,
  setLocalStatus,
  setRatingMode,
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

  useHotkey("=", () => setRatingMode(true), {
    enabled: loaded && notBusy && !!localStatus && !ratingMode,
  });

  useHotkey("S", handleSave, { enabled: loaded && notBusy && isDirty });

  useHotkey("Shift+D", handleRemove, {
    enabled: loaded && notBusy && hasServerEntry,
  });
}

const STATUS_ICONS: Record<
  StatusValue,
  React.ComponentType<{ size: number; className: string }>
> = {
  planned: Compass,
  started: Play,
  done: Check,
  archived: Archive,
};

/** How a chosen and an unchosen status or tag look. One action color, no color per status. */
const CHOICE_ON = "bg-accent text-on-accent border-accent-bottom";
const CHOICE_OFF = "border-line-strong text-ink-2 bg-transparent hover:brightness-110";

type StatusButtonsProps = {
  localStatus: string | null;
  localReplayCount: number;
  onStatusChange: (s: string) => void;
};

function StatusButtons({ localStatus, localReplayCount, onStatusChange }: StatusButtonsProps) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {STATUS_ORDER.map((s) => {
        const isActive = localStatus === s;
        const showBadge = s === "done" && localReplayCount > 0;
        const Icon = STATUS_ICONS[s];
        return (
          <button
            key={s}
            type="button"
            aria-pressed={isActive}
            onClick={() => onStatusChange(s)}
            className={cn(
              "dg-press relative flex items-center justify-center gap-1 text-[0.8rem] py-2 sm:py-1.5 px-3 min-h-[44px] sm:min-h-0 rounded-sm border flex-1 min-w-fit",
              isActive ? CHOICE_ON : CHOICE_OFF,
            )}
          >
            <Icon size={15} className={isActive ? "opacity-70" : "opacity-40"} />
            {STATUS_LABELS[s]}
            {showBadge && (
              <span className="absolute -top-1.5 -right-1.5 text-[0.55rem] bg-surface text-ink border border-line-strong px-1 py-px rounded-full leading-none">
                &times;{localReplayCount + 1}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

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
    <div className="flex flex-wrap gap-1.5 mt-1.5">
      {choices.map((tag) => {
        const on = tags.includes(tag);
        return (
          <button
            key={tag}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(toggleTag(tags, tag))}
            className={cn(
              "dg-press text-[0.8rem] py-2 sm:py-1.5 px-3 min-h-[44px] sm:min-h-0 rounded-sm border",
              on ? CHOICE_ON : CHOICE_OFF,
            )}
          >
            {TAG_LABELS[tag]}
          </button>
        );
      })}
    </div>
  );
}

const KNOB_STROKE = 6;
const ARC_START = 135;
const ARC_SWEEP = 270;

function knobGeometry(size: number) {
  const r = (size - KNOB_STROKE) / 2;
  const fullArc = arcPath(size / 2, size / 2, r, ARC_START, ARC_START + ARC_SWEEP);
  const arcLength = (ARC_SWEEP / 360) * 2 * Math.PI * r;
  return { r, fullArc, arcLength };
}

function arcPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const x1 = cx + r * Math.cos(toRad(startDeg));
  const y1 = cy + r * Math.sin(toRad(startDeg));
  const x2 = cx + r * Math.cos(toRad(endDeg));
  const y2 = cy + r * Math.sin(toRad(endDeg));
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2}`;
}

function angleToValue(angleDeg: number): number {
  let rel = angleDeg - ARC_START;
  if (rel < 0) rel += 360;
  if (rel > ARC_SWEEP) {
    return rel > ARC_SWEEP + (360 - ARC_SWEEP) / 2 ? 0 : 100;
  }
  return Math.round((rel / ARC_SWEEP) * 100);
}

type RatingKnobProps = {
  value: number | null;
  ratingMode: boolean;
  onChange: (v: number | null) => void;
  size?: number;
};

// Pixels of horizontal drag to traverse 0–100
const DRAG_RANGE_PX = 400;

function RatingKnob({ value, ratingMode, onChange, size = 110 }: RatingKnobProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const dragging = useRef(false);
  const dragStartX = useRef(0);
  const dragStartValue = useRef(0);
  const lastValue = useRef<number>(-1);
  const [_isDragging, setIsDragging] = useState(false);
  const [isTouchDragging, setIsTouchDragging] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState("");
  const editRef = useRef<HTMLInputElement>(null);

  const { r, fullArc, arcLength } = useMemo(() => knobGeometry(size), [size]);

  const color = ratingColor(value) ?? "var(--color-ink-3)";
  const valueFrac = (value ?? 0) / 100;
  const dashVisible = valueFrac * arcLength;
  const dashHidden = arcLength - dashVisible;

  const thumbAngleRad = ((ARC_START + ARC_SWEEP * valueFrac) * Math.PI) / 180;
  const thumbX = size / 2 + r * Math.cos(thumbAngleRad);
  const thumbY = size / 2 + r * Math.sin(thumbAngleRad);

  const isTouch = useRef(false);

  const getAngle = (e: { clientX: number; clientY: number }) => {
    const svg = svgRef.current;
    if (!svg) return 0;
    const rect = svg.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let deg = (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    return deg;
  };

  const tick = useCallback((v: number) => {
    if (v !== lastValue.current) {
      lastValue.current = v;
      navigator.vibrate?.(3);
      SoundEngine.knobTick();
    }
  }, []);

  const handlePointerDown = (e: React.PointerEvent) => {
    if (editing) return;
    e.preventDefault();
    dragging.current = true;
    isTouch.current = e.pointerType === "touch";
    dragStartX.current = e.clientX;
    dragStartValue.current = value ?? 0;
    lastValue.current = -1;
    setIsDragging(true);
    setIsTouchDragging(e.pointerType === "touch");
    svgRef.current?.setPointerCapture(e.pointerId);

    if (isTouch.current) {
      const v = angleToValue(getAngle(e));
      onChange(v);
      tick(v);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragging.current) return;
    if (isTouch.current) {
      const v = angleToValue(getAngle(e));
      onChange(v);
      tick(v);
    } else {
      const dx = e.clientX - dragStartX.current;
      const v = Math.round(
        Math.min(100, Math.max(0, dragStartValue.current + (dx / DRAG_RANGE_PX) * 100)),
      );
      onChange(v);
      tick(v);
    }
  };

  const handlePointerUp = () => {
    dragging.current = false;
    setIsDragging(false);
    setIsTouchDragging(false);
  };

  const startEditing = () => {
    setEditText(value != null ? String(value) : "");
    setEditing(true);
    queueMicrotask(() => editRef.current?.select());
  };

  const commitEdit = () => {
    setEditing(false);
    const trimmed = editText.trim();
    if (trimmed === "") {
      onChange(null);
      return;
    }
    const parsed = Number.parseInt(trimmed, 10);
    if (Number.isNaN(parsed)) return;
    onChange(Math.min(100, Math.max(0, parsed)));
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 1;
    if (e.key === "ArrowUp" || e.key === "ArrowRight") {
      e.preventDefault();
      const next = Math.min(100, (value ?? 0) + step);
      onChange(next);
      tick(next);
    } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
      e.preventDefault();
      const next = Math.max(0, (value ?? 0) - step);
      onChange(next);
      tick(next);
    }
  };

  const svgFull = size;

  const cx = size / 2;
  const cy = size / 2;

  return (
    <div className="relative flex flex-col items-center">
      <div
        role="slider"
        tabIndex={0}
        aria-valuenow={value ?? undefined}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Rating"
        className="outline-none"
        onKeyDown={handleKeyDown}
      >
        <svg
          ref={svgRef}
          width={svgFull}
          height={svgFull}
          viewBox={`0 0 ${svgFull} ${svgFull}`}
          className="block cursor-pointer knob-drag"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          style={{ touchAction: "none", overflow: "visible" }}
        >
          <title>Rating: {value ?? "not set"}</title>
          <path
            d={fullArc}
            fill="none"
            stroke="var(--color-line)"
            strokeWidth={KNOB_STROKE}
            strokeLinecap="round"
          />
          <path
            d={fullArc}
            fill="none"
            stroke={value != null && value > 0 ? color : "transparent"}
            strokeWidth={KNOB_STROKE}
            strokeLinecap="round"
            strokeDasharray={`${dashVisible} ${dashHidden}`}
          />
          {value != null && value > 0 && (
            <circle cx={thumbX} cy={thumbY} r={KNOB_STROKE / 2 + 1.5} fill={color} />
          )}
          {!editing && (
            /* biome-ignore lint/a11y/noStaticElementInteractions: SVG text can't be a <button> */
            <text
              x={cx}
              y={cy}
              textAnchor="middle"
              dominantBaseline="central"
              fill={color}
              className="tabular-nums"
              style={{
                fontSize: isTouchDragging ? size * 0.45 : size * 0.3,
                cursor: "pointer",
                pointerEvents: "auto",
              }}
              onDoubleClick={startEditing}
            >
              {value != null ? value : "\u2014"}
            </text>
          )}
        </svg>
        {editing && (
          <div className="absolute flex items-center justify-center" style={{ inset: 0 }}>
            <input
              ref={editRef}
              type="text"
              inputMode="numeric"
              value={editText}
              maxLength={3}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                if (/^\d{0,3}$/.test(e.target.value)) setEditText(e.target.value);
              }}
              onBlur={commitEdit}
              onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
                if (e.key === "Enter") commitEdit();
                if (e.key === "Escape") setEditing(false);
              }}
              className="w-12 text-center text-[1rem] tabular-nums bg-bg border border-line rounded-sm px-1 py-0 outline-none"
              style={{ color, borderColor: color }}
            />
          </div>
        )}
      </div>

      {ratingMode && <p className="text-[0.625rem] text-accent m-0 mt-1">= _</p>}
    </div>
  );
}

function ReplayBadge({ replayCount }: { replayCount: number }) {
  const label = replayCountLabel(replayCount);
  if (!label) return null;
  return (
    <span className="text-[0.7rem] text-ink-3 border border-line rounded-sm px-2 py-0.5">
      {label}
    </span>
  );
}

type TrackingSaveBarProps = {
  isDirty: boolean;
  hasServerEntry: boolean;
  actionState: "idle" | "pending" | "done" | "error";
  onSave: () => void;
  onRemove: () => void;
};

function TrackingSaveBar({
  isDirty,
  hasServerEntry,
  actionState,
  onSave,
  onRemove,
}: TrackingSaveBarProps) {
  const saved = (
    <span className="inline-flex items-center gap-1">
      <Check size={12} weight="bold" /> saved
    </span>
  );
  const saveLabel = (() => {
    if (actionState === "pending") return <span className="dg-ellipsis">saving</span>;
    if (actionState === "done") return saved;
    if (actionState === "error") return "error \u2014 retry";
    return isDirty ? "save" : saved;
  })();

  return (
    <div className="flex items-center justify-between pt-3 mt-4 border-t border-line">
      {hasServerEntry && (
        <Button
          variant="danger"
          size="compact"
          onClick={onRemove}
          disabled={actionState === "pending"}
          title="Remove from your catalog"
        >
          remove
        </Button>
      )}
      <Button
        variant={isDirty ? "accent" : "secondary"}
        size="compact"
        onClick={onSave}
        disabled={actionState === "pending" || !isDirty}
        title="Save changes"
        className="ml-auto"
      >
        {saveLabel}
      </Button>
    </div>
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
  onRewatch,
  isMovie,
  totalEpisodes = 0,
  seasons = [],
  children,
}: TrackingPanelProps) {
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
    },
    [
      setLocalStatus,
      setLocalIsFavorite,
      setLocalReplayCount,
      setLocalWatchedEpisodes,
      setLocalWatchedAt,
    ],
  );

  const prevStatusRef = useRef(localStatus);

  useEffect(() => {
    if (localStatus !== prevStatusRef.current && prevStatusRef.current !== null) {
      SoundEngine.stamp();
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
    localWatchedAt !== (serverEntry.current?.watchedAt ?? null);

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

              episodeProgress: prev?.episodeProgress,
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
  ]);

  handleSaveRef.current = handleSave;

  // biome-ignore lint/correctness/useExhaustiveDependencies: unified auto-save watches all dirty fields, and looks again when a save settles
  useEffect(() => {
    if (!localStatus || !isDirty) return;
    clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = setTimeout(() => {
      handleSaveRef.current?.();
    }, 1500);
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
    savesSettled,
  ]);

  async function handleRemove() {
    await action.run(async () => {
      await removeEntry.mutateAsync({ wikidataId });
      router.navigate({ to: "/" });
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

  const [ratingMode, setRatingMode] = useState(false);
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

  useRatingKeyboard(ratingMode, setRatingMode, setLocalRating);
  useTrackingShortcuts({
    loaded,
    notBusy,
    localStatus,
    isDirty,
    ratingMode,
    hasServerEntry: !!serverEntry.current?.status,
    setLocalStatus,
    setRatingMode,
    handleSave,
    handleRemove,
  });

  const today = todayISO();
  const wrapperClass = "rounded border border-line bg-surface p-[clamp(8px,2%,16px)] mb-6 sm:mb-8";

  if (!loaded) {
    return (
      <div className={wrapperClass}>
        <Spinner size={12} />
      </div>
    );
  }

  const showRating = localStatus === "started" || localStatus === "done";

  const showReplay = localStatus === "done";

  return (
    <div className={wrapperClass}>
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-[0.7rem] text-ink-3 uppercase tracking-wider m-0">Status</h3>
        {localStatus && (
          <button
            type="button"
            onClick={() => setLocalIsFavorite(!localIsFavorite)}
            className={cn(
              "dg-press flex items-center bg-transparent border-none p-1",
              localIsFavorite
                ? "text-accent hover:text-accent/80"
                : "text-ink-3 hover:text-accent/60",
            )}
            title={localIsFavorite ? "Remove from favorites" : "Mark as favorite"}
          >
            <Star size={22} weight={localIsFavorite ? "fill" : "regular"} />
          </button>
        )}
      </div>
      <StatusButtons
        localStatus={localStatus}
        localReplayCount={localReplayCount}
        onStatusChange={handleStatusChange}
      />
      <TagButtons
        status={localStatus}
        mediaType={mediaType}
        tags={localTags}
        onChange={setLocalTags}
      />

      {showMarkAllPrompt && (
        <div className="mt-4 p-3 border border-accent/20 bg-surface rounded">
          <p className="text-[0.8rem] text-ink m-0 mb-2">Mark all episodes as watched?</p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleMarkAllEpisodes}
              className="text-[0.7rem] px-3 py-1.5 bg-accent text-on-accent rounded-sm border-none cursor-pointer hover:brightness-110"
            >
              Yes, mark all
            </button>
            <button
              type="button"
              onClick={handleCancelMarkAll}
              className="text-[0.7rem] px-3 py-1.5 bg-surface text-ink rounded-sm border border-line cursor-pointer hover:bg-surface"
            >
              No, only the status
            </button>
          </div>
        </div>
      )}

      {localStatus && isMovie && setLocalWatchedAt && (
        <div className="mt-4">
          <p className="text-[0.7rem] text-ink-3 uppercase tracking-wider m-0 mb-1.5">Watched on</p>
          <input
            type="date"
            value={localWatchedAt ?? ""}
            max={today}
            onChange={(e) => setLocalWatchedAt(e.target.value || null)}
            className="text-[0.8rem] bg-bg border border-line rounded-sm px-2 py-1.5 text-ink outline-none focus:border-accent hover:border-line-strong"
          />
        </div>
      )}

      {showRating && (
        <div className="flex justify-center mt-4">
          <RatingKnob value={localRating} ratingMode={ratingMode} onChange={setLocalRating} />
        </div>
      )}

      {showReplay && localReplayCount > 0 && (
        <div className="flex items-center gap-2 mt-4">
          <ReplayBadge replayCount={localReplayCount} />
          <IconButton
            variant="ghost"
            size="compact"
            onClick={() => setLocalReplayCount(Math.max(0, localReplayCount - 1))}
            title="Decrement replay count"
          >
            <Minus size={14} weight="bold" />
          </IconButton>
        </div>
      )}

      {children && (
        <div className="mt-4 overflow-visible max-h-none sm:max-h-[80vh] sm:overflow-y-auto">
          {children}
        </div>
      )}

      {localStatus && (
        <TrackingSaveBar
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
