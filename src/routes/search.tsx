import { CircleNotch } from "@phosphor-icons/react";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import {
  createFileRoute,
  getRouteApi,
  Link,
  useElementScrollRestoration,
  useNavigate,
} from "@tanstack/react-router";
import { useVirtualizer } from "@tanstack/react-virtual";
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import * as z from "zod/mini";
import { Button } from "~/components/Button";
import { Tabs } from "~/components/Tabs";
import { useSaveEntry } from "~/features/entries/entries.mutations";
import { STATUS_LABELS, type StatusValue } from "~/features/entries/entries.tracking";
import { CoverThumb } from "~/features/works/components/CoverThumb";
import { KindWord } from "~/features/works/components/KindWord";
import { SearchField, useRandomTitle } from "~/features/works/components/SearchField";
import { displayMediaType, mediaTypeLabel } from "~/features/works/works.format";
import { workListOptions } from "~/features/works/works.queries";
import type { WorkView } from "~/features/works/works.view";
import { useListCursor } from "~/hooks/use-list-cursor";
import { cn } from "~/lib/cn";
import { useHotkey, useHotkeySequence } from "~/lib/hotkeys/use-hotkey";
import { ogTags, pageTitle } from "~/lib/og";
import { SoundEngine } from "~/lib/sound";

const rootRoute = getRouteApi("__root__");

const catalogSearchSchema = z.object({
  q: z.catch(z.optional(z.string()), undefined),
  type: z.catch(z.optional(z.enum(["movie", "tv_series", "anime", "game"])), undefined),
});

const KIND_TABS = [
  { value: "all", label: "All" },
  { value: "movie", label: "Movies" },
  { value: "tv_series", label: "TV" },
  { value: "anime", label: "Anime" },
  { value: "game", label: "Games" },
] as const;

/** A result is a table row from this width, and a taller row under a thumb below it (layouts.css). */
const TABLE_FROM = "(min-width: 640px)";
const ROW_HEIGHT = { table: 32, list: 72 };

export const Route = createFileRoute("/search")({
  validateSearch: catalogSearchSchema,
  loaderDeps: ({ search }) => ({ mediaType: search.type }),
  loader: async ({ deps, context }) => {
    const { mediaType } = deps;

    await context.queryClient.prefetchInfiniteQuery(workListOptions(mediaType, undefined));
    return {};
  },
  staleTime: 5 * 60 * 1000,
  head: ({ match }) => ({
    meta: [
      { title: pageTitle(match.search.q ? `${match.search.q} · Search` : "Search") },
      {
        name: "description",
        content: "Search 640k movies, TV series, anime and games, and add them to your catalog.",
      },
      ...ogTags({
        title: pageTitle("Search"),
        description:
          "Search 640k movies, TV series, anime and games, and add them to your catalog.",
        path: "/search",
      }),
    ],
  }),
  component: SearchPage,
});

type FilterType = "movie" | "tv_series" | "anime" | "game" | undefined;

/** Puts a title in the catalog from its row: a movie as planned, anything else as started. */
function useQuickAdd() {
  const mutation = useSaveEntry();
  const [adding, setAdding] = useState<ReadonlySet<string>>(new Set());
  const add = useCallback(
    (wikidataId: string, mediaType: string) => {
      setAdding((prev) => new Set(prev).add(wikidataId));
      mutation.mutate(
        { wikidataId, status: mediaType === "movie" ? "planned" : "started" },
        {
          onSettled: () =>
            setAdding((prev) => {
              const next = new Set(prev);
              next.delete(wikidataId);
              return next;
            }),
        },
      );
    },
    [mutation],
  );
  return { adding, add };
}

/** True once `on` has stayed true for `ms`, so quick work shows no indicator at all. */
function useLingering(on: boolean, ms: number): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!on) {
      setShown(false);
      return;
    }
    const timer = setTimeout(() => setShown(true), ms);
    return () => clearTimeout(timer);
  }, [on, ms]);
  return on && shown;
}

/**
 * How tall a result is at this width. The rows themselves are sized in CSS, so the server and
 * the first paint need no answer; this only tells the list how far apart they are.
 */
function useRowHeight(): number {
  const [table, setTable] = useState(false);
  useLayoutEffect(() => {
    const query = window.matchMedia(TABLE_FROM);
    const read = () => setTable(query.matches);
    read();
    query.addEventListener("change", read);
    return () => query.removeEventListener("change", read);
  }, []);
  return table ? ROW_HEIGHT.table : ROW_HEIGHT.list;
}

function SearchPage() {
  const { auth } = rootRoute.useRouteContext();
  const { trackedIds } = rootRoute.useLoaderData();
  const { q, type: mediaType } = Route.useSearch();
  const navigate = useNavigate({ from: "/search" });
  const randomTitle = useRandomTitle();

  const { data, fetchNextPage, hasNextPage, isFetching, isFetchingNextPage, isPlaceholderData } =
    useInfiniteQuery({
      ...workListOptions(mediaType, q || undefined),
      placeholderData: keepPreviousData,
    });
  // Most searches answer faster than the eye; only a slow one dims the list and says so.
  const isSearching = useLingering(isFetching && !isFetchingNextPage && isPlaceholderData, 200);
  const allItems = data?.pages.flatMap((p) => p.items) ?? [];

  const { adding, add } = useQuickAdd();
  const parentRef = useRef<HTMLDivElement>(null);

  const handleTypeChange = useCallback(
    (type: FilterType) => {
      SoundEngine.click();
      navigate({ search: (prev) => ({ ...prev, type }) });
    },
    [navigate],
  );

  const scrollEntry = useElementScrollRestoration({
    getElement: () => parentRef.current,
  });

  // Restore scroll position after data is available and virtualizer has rendered
  const didRestore = useRef(false);
  useLayoutEffect(() => {
    if (didRestore.current || !scrollEntry || allItems.length === 0) return;
    didRestore.current = true;
    const el = parentRef.current;
    if (!el || scrollEntry.scrollY === 0) return;
    el.scrollTop = scrollEntry.scrollY;
  }, [allItems.length, scrollEntry]);

  const rowHeight = useRowHeight();
  const virtualizer = useVirtualizer({
    count: allItems.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => rowHeight,
    overscan: 10,
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: rows are placed again when their height changes
  useLayoutEffect(() => {
    virtualizer.measure();
  }, [rowHeight, virtualizer]);

  const virtualItems = virtualizer.getVirtualItems();

  const { selectedIndex, setSelectedIndex } = useListCursor({
    itemCount: allItems.length,
    virtualizer,
    fetchNextPage,
    hasNextPage,
  });

  const prevQ = useRef(q);
  const prevType = useRef(mediaType);
  useEffect(() => {
    if (q !== prevQ.current || mediaType !== prevType.current) {
      setSelectedIndex(-1);
      prevQ.current = q;
      prevType.current = mediaType;
    }
  }, [q, mediaType, setSelectedIndex]);

  const openSelected = useCallback(() => {
    const item = allItems[selectedIndex];
    if (item) {
      SoundEngine.navForward();
      navigate({ to: "/title/$wikidataId", params: { wikidataId: item.wikidataId } });
    }
  }, [allItems, selectedIndex, navigate]);

  useHotkey("Enter", openSelected, { ignoreInputs: true });
  useHotkey("L", openSelected, { enabled: selectedIndex >= 0 });
  useHotkey("ArrowRight", openSelected, { enabled: selectedIndex >= 0 });
  useHotkey("Escape", () => setSelectedIndex(-1));

  // f + key — type filter sequences
  const applyTypeFilter = (type: FilterType) => () => handleTypeChange(type);
  useHotkeySequence(["F", "F"], applyTypeFilter(undefined));
  useHotkeySequence(["F", "M"], applyTypeFilter("movie"));
  useHotkeySequence(["F", "T"], applyTypeFilter("tv_series"));
  useHotkeySequence(["F", "A"], applyTypeFilter("anime"));
  useHotkeySequence(["F", "G"], applyTypeFilter("game"));

  // a — quick-add selected item
  useHotkey(
    "A",
    () => {
      const item = allItems[selectedIndex];
      if (item && !trackedIds[item.wikidataId]) add(item.wikidataId, item.mediaType);
    },
    { enabled: selectedIndex >= 0 && !!auth },
  );

  useEffect(() => {
    const lastItem = virtualItems[virtualItems.length - 1];
    if (!lastItem) return;
    if (lastItem.index >= allItems.length - 1 && hasNextPage && !isFetchingNextPage) {
      fetchNextPage();
    }
  }, [virtualItems, allItems.length, hasNextPage, isFetchingNextPage, fetchNextPage]);

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="page">
        <SearchField className="sm:hidden pt-3 pb-2" />
        <div className="flex items-end justify-between gap-4 sm:pt-2">
          <Tabs
            label="Kind"
            tabs={KIND_TABS}
            value={mediaType ?? "all"}
            onChange={(kind) => handleTypeChange(kind === "all" ? undefined : kind)}
            className="flex-1"
          />
        </div>
        <div className="flex items-center justify-between h-8 text-meta text-ink-3 sm:hidden">
          <span>{isSearching ? "Searching" : null}</span>
          <button type="button" className="linklike" onClick={randomTitle}>
            Random title
          </button>
        </div>
      </div>

      <div className="page flex-1 min-h-0 flex flex-col max-sm:px-0">
        <div className="hits-head max-sm:hidden">
          <span className="col-span-2">Title</span>
          <span>Type</span>
          <span className="num">Year</span>
          <span className="num">Length</span>
          <span>{auth ? "Yours" : null}</span>
        </div>
        <div
          ref={parentRef}
          className={cn("flex-1 min-h-0 overflow-auto dg-scrollbar", isSearching && "opacity-60")}
        >
          {allItems.length === 0 && !isFetching && (
            <p className="meta m-0 px-4 py-6 sm:px-2">
              {q ? `No title matches "${q}".` : "No titles yet."}
            </p>
          )}
          {/* Rows sit in the page's own flow, pushed down past the ones not drawn. */}
          <div style={{ height: virtualizer.getTotalSize() }}>
            <div style={{ transform: `translateY(${virtualItems[0]?.start ?? 0}px)` }}>
              {virtualItems.map((row) => {
                const item = allItems[row.index];
                const status = (trackedIds[item.wikidataId] as StatusValue | null) ?? null;
                return (
                  <Hit
                    key={item.id}
                    item={item}
                    status={status}
                    picked={row.index === selectedIndex}
                    canAdd={!!auth && !status}
                    adding={adding.has(item.wikidataId)}
                    onAdd={add}
                  />
                );
              })}
            </div>
          </div>
          {isFetchingNextPage && (
            <div className="flex justify-center py-3">
              <CircleNotch size={16} className="animate-spin text-ink-3" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** How long a title runs, as short as a column allows: "814 ep", "125 min". */
function lengthOf(item: WorkView): string | null {
  if (item.mediaType === "tv_series" && item.episodeCount && item.episodeCount > 1)
    return `${item.episodeCount} ep`;
  if (item.mediaType === "movie" && item.runtimeMinutes) return `${item.runtimeMinutes} min`;
  return null;
}

/**
 * One result. From 640 wide it is a table row: poster chip, title, type, year, length, yours.
 * Under that it is a taller row: the poster, the title over one line of facts, yours at the end.
 * The title's link covers the whole row either way.
 */
const Hit = memo(function Hit({
  item,
  status,
  picked,
  canAdd,
  adding,
  onAdd,
}: {
  item: WorkView;
  status: StatusValue | null;
  picked: boolean;
  canAdd: boolean;
  adding: boolean;
  onAdd: (wikidataId: string, mediaType: string) => void;
}) {
  const type = displayMediaType(item.mediaType, item.animationOrigin);
  const year = item.startYear
    ? `${item.startYear}${item.endYear && item.endYear !== item.startYear ? `–${item.endYear}` : ""}`
    : null;
  const length = lengthOf(item);

  return (
    <div className={cn("hit", picked && "picked")}>
      <span className="hit-poster">
        <CoverThumb
          title={item.title}
          mediaType={type}
          year={item.startYear}
          size={80}
          posterUrl={item.posterUrl ?? undefined}
        />
      </span>
      <Link
        to="/title/$wikidataId"
        params={{ wikidataId: item.wikidataId }}
        preload="intent"
        className={cn("hit-title", status && "seen")}
        onClick={() => SoundEngine.navForward()}
      >
        {item.title}
      </Link>
      <span className="hit-meta sm:hidden">
        <KindWord type={type} />
        {year && ` · ${year}`}
        {length && ` · ${length}`}
      </span>
      <span className="max-sm:hidden">{mediaTypeLabel(type)}</span>
      <span className="num max-sm:hidden">{year}</span>
      <span className="num max-sm:hidden">{length ?? "–"}</span>
      <span className="hit-yours">
        {status
          ? STATUS_LABELS[status]
          : canAdd && (
              <Button
                size="small"
                disabled={adding}
                onClick={() => onAdd(item.wikidataId, item.mediaType)}
              >
                Add
              </Button>
            )}
      </span>
    </div>
  );
});
