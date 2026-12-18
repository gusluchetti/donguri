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
import { Choice } from "~/components/Choice";
import { Tabs } from "~/components/Tabs";
import { useDisplay } from "~/features/display/display.queries";
import { useSaveEntry } from "~/features/entries/entries.mutations";
import { STATUS_LABELS, type StatusValue } from "~/features/entries/entries.tracking";
import { CoverThumb } from "~/features/works/components/CoverThumb";
import { KindWord } from "~/features/works/components/KindWord";
import { PosterTile } from "~/features/works/components/PosterTile";
import { SearchField, useRandomTitle } from "~/features/works/components/SearchField";
import {
  displayMediaType,
  genrePair,
  lengthOf,
  mediaTypeLabel,
  TITLE_COUNT,
} from "~/features/works/works.format";
import { workListOptions } from "~/features/works/works.queries";
import {
  FILTER_TYPES,
  type FilterType,
  type WorkSort,
  type WorkView,
} from "~/features/works/works.view";
import { useListCursor } from "~/hooks/use-list-cursor";
import { useMedia } from "~/hooks/use-media";
import { cn } from "~/lib/cn";
import { useHotkey, useHotkeySequence } from "~/lib/hotkeys/use-hotkey";
import { ogTags, pageTitle } from "~/lib/og";
import { HITS_SCROLL_ID, scrollKey } from "~/lib/scroll";
import { Preview } from "./-preview";

const rootRoute = getRouteApi("__root__");

const catalogSearchSchema = z.object({
  q: z.catch(z.optional(z.string()), undefined),
  type: z.catch(z.optional(z.enum(FILTER_TYPES)), undefined),
  // The usual order is not written in the address.
  sort: z.catch(z.optional(z.enum(["newest", "oldest"])), undefined),
});

const KIND_TABS = [
  { value: "all", label: "All" },
  { value: "movie", label: "Movies" },
  { value: "tv_series", label: "TV" },
  { value: "anime", label: "Anime" },
  { value: "game", label: "Games" },
  { value: "book", label: "Books" },
  { value: "manga", label: "Manga" },
  { value: "comic", label: "Comics" },
  { value: "album", label: "Albums" },
  { value: "podcast", label: "Podcasts" },
] as const;

/** The two views of the results. Under 640 wide the table is a list of taller rows. */
const VIEW_OPTIONS = [
  {
    value: "table",
    label: (
      <>
        <span className="sm:hidden">List</span>
        <span className="max-sm:hidden">Table</span>
      </>
    ),
  },
  { value: "posters", label: "Posters" },
] as const;

/** A result is a table row from this width, and a taller row under a thumb below it (layouts.css). */
const TABLE_FROM = "(min-width: 640px)";
/** From this width the picked row opens beside the table. */
const PREVIEW_FROM = "(min-width: 1024px)";
const ROW_HEIGHT = { table: 32, list: 72 };

const SEARCH_DESCRIPTION = `Search ${TITLE_COUNT} movies, TV series, games, books, manga, albums and podcasts, and add them to your catalog.`;

export const Route = createFileRoute("/search")({
  validateSearch: catalogSearchSchema,
  loaderDeps: ({ search }) => ({ mediaType: search.type, sort: search.sort }),
  loader: async ({ deps, context }) => {
    const { mediaType, sort } = deps;

    await context.queryClient.prefetchInfiniteQuery(workListOptions(mediaType, undefined, sort));
    return {};
  },
  staleTime: 5 * 60 * 1000,
  head: ({ match }) => ({
    meta: [
      { title: pageTitle(match.search.q ? `${match.search.q} · Search` : "Search") },
      {
        name: "description",
        content: SEARCH_DESCRIPTION,
      },
      ...ogTags({
        title: pageTitle("Search"),
        description: SEARCH_DESCRIPTION,
        path: "/search",
      }),
    ],
  }),
  component: SearchPage,
});

/** Kinds taken in at one go: adding one from its row plans it; any other kind is started. */
const ONE_SITTING: ReadonlySet<string> = new Set(["movie", "album"]);

/** Puts a title in the catalog from its row. */
function useQuickAdd() {
  const mutation = useSaveEntry();
  const [adding, setAdding] = useState<ReadonlySet<string>>(new Set());
  const add = useCallback(
    (wikidataId: string, mediaType: string) => {
      setAdding((prev) => new Set(prev).add(wikidataId));
      mutation.mutate(
        { wikidataId, status: ONE_SITTING.has(mediaType) ? "planned" : "started" },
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

function SearchPage() {
  const { auth } = rootRoute.useRouteContext();
  const { trackedIds } = rootRoute.useLoaderData();
  const { q, type: mediaType, sort = "popular" } = Route.useSearch();
  const [display, setDisplay] = useDisplay();
  const posters = display.search === "posters";
  const navigate = useNavigate({ from: "/search" });
  const randomTitle = useRandomTitle();

  const { data, fetchNextPage, hasNextPage, isFetching, isFetchingNextPage, isPlaceholderData } =
    useInfiniteQuery({
      ...workListOptions(mediaType, q || undefined, sort),
      placeholderData: keepPreviousData,
    });
  // Most searches answer faster than the eye; only a slow one dims the list and says so.
  const isSearching = useLingering(isFetching && !isFetchingNextPage && isPlaceholderData, 200);
  const allItems = data?.pages.flatMap((p) => p.items) ?? [];

  const { adding, add } = useQuickAdd();
  const parentRef = useRef<HTMLDivElement>(null);

  const handleTypeChange = useCallback(
    (type: FilterType | undefined) => {
      navigate({ search: (prev) => ({ ...prev, type }) });
    },
    [navigate],
  );

  // Found by name, not by the box itself, so the place is known before the box is drawn.
  const scrollEntry = useElementScrollRestoration({ id: HITS_SCROLL_ID, getKey: scrollKey });

  // Restore scroll position after data is available and virtualizer has rendered
  const didRestore = useRef(false);
  useLayoutEffect(() => {
    if (didRestore.current || !scrollEntry || allItems.length === 0) return;
    didRestore.current = true;
    const el = parentRef.current;
    if (!el || scrollEntry.scrollY === 0) return;
    el.scrollTop = scrollEntry.scrollY;
  }, [allItems.length, scrollEntry]);

  // The rows are sized in CSS, so the first paint needs no answer here; this only tells the
  // list how far apart they are.
  const rowHeight = useMedia(TABLE_FROM) ? ROW_HEIGHT.table : ROW_HEIGHT.list;
  const hasPreview = useMedia(PREVIEW_FROM) && display.preview === "shown";
  const virtualizer = useVirtualizer({
    count: posters ? 0 : allItems.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => rowHeight,
    overscan: 10,
    // Coming back, the rows at the remembered place are drawn in the first frame.
    initialOffset: scrollEntry?.scrollY ?? 0,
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

  // A different list: nothing in it is picked yet.
  const listed = `${q} ${mediaType} ${sort}`;
  const prevListed = useRef(listed);
  useEffect(() => {
    if (listed !== prevListed.current) {
      setSelectedIndex(-1);
      prevListed.current = listed;
    }
  }, [listed, setSelectedIndex]);

  const openSelected = useCallback(() => {
    const item = allItems[selectedIndex];
    if (item) {
      navigate({ to: "/title/$wikidataId", params: { wikidataId: item.wikidataId } });
    }
  }, [allItems, selectedIndex, navigate]);

  useHotkey("Enter", openSelected, { ignoreInputs: true });
  useHotkey("L", openSelected, { enabled: selectedIndex >= 0 });
  useHotkey("ArrowRight", openSelected, { enabled: selectedIndex >= 0 });
  useHotkey("Escape", () => setSelectedIndex(-1));

  // f + key — type filter sequences
  const applyTypeFilter = (type: FilterType | undefined) => () => handleTypeChange(type);
  useHotkeySequence(["F", "F"], applyTypeFilter(undefined));
  useHotkeySequence(["F", "M"], applyTypeFilter("movie"));
  useHotkeySequence(["F", "T"], applyTypeFilter("tv_series"));
  useHotkeySequence(["F", "A"], applyTypeFilter("anime"));
  useHotkeySequence(["F", "G"], applyTypeFilter("game"));
  useHotkeySequence(["F", "B"], applyTypeFilter("book"));
  useHotkeySequence(["F", "N"], applyTypeFilter("manga"));
  useHotkeySequence(["F", "C"], applyTypeFilter("comic"));
  useHotkeySequence(["F", "L"], applyTypeFilter("album"));
  useHotkeySequence(["F", "P"], applyTypeFilter("podcast"));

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

  // The wall of posters asks for more when its end comes near the screen.
  const wallEnd = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const end = wallEnd.current;
    if (!posters || !end || !hasNextPage || isFetchingNextPage) return;
    const observer = new IntersectionObserver(
      (entries) => entries[0].isIntersecting && fetchNextPage(),
      { root: parentRef.current, rootMargin: "600px" },
    );
    observer.observe(end);
    return () => observer.disconnect();
  }, [posters, hasNextPage, isFetchingNextPage, fetchNextPage]);

  // The keyboard's place on the wall is kept on screen, as the table keeps its row.
  const wall = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (posters && selectedIndex >= 0) {
      wall.current?.children[selectedIndex]?.scrollIntoView({ block: "nearest" });
    }
  }, [posters, selectedIndex]);

  // Beside the results: the one the keyboard or a click picked, or the first until one is.
  const previewed = hasPreview ? (allItems[selectedIndex] ?? allItems[0]) : undefined;

  const pickTile = (event: React.MouseEvent<HTMLDivElement>) => {
    const poster = (event.target as Element).closest(".tile-poster");
    // A click with a key held, or the middle button, still opens the title in its own tab.
    if (!poster || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    setSelectedIndex(Array.prototype.indexOf.call(event.currentTarget.children, poster.parentNode));
  };

  return (
    <main className="flex-1 flex flex-col overflow-hidden">
      <h1 className="sr-only">Search</h1>
      <div className="page">
        <SearchField className="sm:hidden pt-3 pb-2" />
        <div className="flex flex-wrap items-center gap-x-4 sm:pt-2">
          <Tabs
            label="Kind"
            tabs={KIND_TABS}
            value={mediaType ?? "all"}
            onChange={(kind) => handleTypeChange(kind === "all" ? undefined : kind)}
            className="flex-1"
          />
          <button type="button" className="linklike text-meta sm:hidden" {...randomTitle}>
            Shuffle
          </button>
          <span className="ml-auto flex items-center gap-4 max-sm:my-2 max-sm:w-full max-sm:justify-between">
            <button
              type="button"
              className="linklike text-meta max-lg:hidden"
              onClick={() => setDisplay({ preview: hasPreview ? "hidden" : "shown" })}
            >
              {hasPreview ? "Hide preview" : "Show preview"}
            </button>
            <Choice
              label="Order"
              size="small"
              options={[
                // With words typed, the usual order is how well a title matches them.
                { value: "popular", label: q ? "Best match" : "Popular" },
                { value: "newest", label: "Newest" },
                { value: "oldest", label: "Oldest" },
              ]}
              value={sort}
              onChange={(next: WorkSort) =>
                navigate({
                  search: (prev) => ({ ...prev, sort: next === "popular" ? undefined : next }),
                })
              }
            />
            <Choice
              label="View"
              size="small"
              options={VIEW_OPTIONS}
              value={posters ? "posters" : "table"}
              onChange={(next) => setDisplay({ search: next })}
            />
          </span>
        </div>
      </div>

      <div className={cn("page flex-1 min-h-0 flex max-sm:px-0", hasPreview && "with-preview")}>
        {previewed && (
          <Preview
            item={previewed}
            meta={[yearsOf(previewed), previewed.countries[0], lengthOf(previewed)]
              .filter(Boolean)
              .join(" \u00b7 ")}
            seen={!!trackedIds[previewed.wikidataId]}
            signedIn={!!auth}
          />
        )}
        <div className="hits flex-1 min-w-0 flex flex-col">
          {!posters && (
            <div className="hits-head max-sm:hidden">
              <span className="col-span-2">Title</span>
              <span>Type</span>
              <span className="num">Year</span>
              <span className="c-genre">Genre</span>
              <span className="num">Length</span>
              <span>{auth ? "Status" : null}</span>
            </div>
          )}
          <div
            ref={parentRef}
            data-scroll-restoration-id={HITS_SCROLL_ID}
            className={cn("flex-1 min-h-0 overflow-auto dg-scrollbar", isSearching && "opacity-60")}
          >
            {allItems.length === 0 && !isFetching && (
              <p className="meta m-0 px-4 py-6 sm:px-2">
                {q ? `No title matches "${q}".` : "No titles yet."}
              </p>
            )}
            {posters ? (
              // Beside the preview a click on a poster picks it, as a click on a table row does;
              // the tile's name and the keyboard open the title.
              <div
                ref={wall}
                className="wall max-sm:px-4 py-2"
                onClickCapture={hasPreview ? pickTile : undefined}
              >
                {allItems.map((item, index) => (
                  <PosterTile
                    key={item.id}
                    wikidataId={item.wikidataId}
                    title={item.title}
                    type={displayMediaType(item.mediaType, item.animationOrigin)}
                    year={item.startYear}
                    genre={genrePair(item.genres)}
                    posterUrl={item.posterUrl}
                    seen={!!trackedIds[item.wikidataId]}
                    picked={index === selectedIndex || item === previewed}
                  />
                ))}
                <div ref={wallEnd} />
              </div>
            ) : (
              // Rows sit in the page's own flow, pushed down past the ones not drawn.
              <div style={{ height: virtualizer.getTotalSize() }}>
                <div style={{ transform: `translateY(${virtualItems[0]?.start ?? 0}px)` }}>
                  {virtualItems.map((row) => {
                    const item = allItems[row.index];
                    const status = (trackedIds[item.wikidataId] as StatusValue | null) ?? null;
                    return (
                      <Hit
                        key={item.id}
                        item={item}
                        index={row.index}
                        status={status}
                        picked={row.index === selectedIndex}
                        previewed={item === previewed}
                        canAdd={!!auth && !status}
                        adding={adding.has(item.wikidataId)}
                        onAdd={add}
                        onPick={setSelectedIndex}
                      />
                    );
                  })}
                </div>
              </div>
            )}
            {isFetchingNextPage && (
              <div className="flex justify-center py-3">
                <CircleNotch size={16} className="animate-spin text-ink-3" />
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

/** A title's years: "1989", "2011\u20132019". */
function yearsOf(item: WorkView): string | null {
  if (!item.startYear) return null;
  return item.endYear && item.endYear !== item.startYear
    ? `${item.startYear}\u2013${item.endYear}`
    : String(item.startYear);
}

const nameOf = (named: { name: string }) => named.name;

/**
 * One result. From 640 wide it is a table row: poster chip, title, type, year, genre, length, status.
 * Under that it is a taller row: the poster, the title over one line of facts, its status at the end.
 * The title's link covers the whole row either way.
 */
const Hit = memo(function Hit({
  item,
  index,
  status,
  picked,
  previewed,
  canAdd,
  adding,
  onAdd,
  onPick,
}: {
  item: WorkView;
  index: number;
  status: StatusValue | null;
  /** The row the keyboard is on. */
  picked: boolean;
  /** The row open beside the table. */
  previewed: boolean;
  canAdd: boolean;
  adding: boolean;
  onAdd: (wikidataId: string, mediaType: string) => void;
  onPick: (index: number) => void;
}) {
  const type = displayMediaType(item.mediaType, item.animationOrigin);
  const year = yearsOf(item);
  const length = lengthOf(item);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a click picks the row for the preview; the title's link and the keyboard (j, k) do the same job
    // biome-ignore lint/a11y/useKeyWithClickEvents: as above
    <div
      className={cn("hit", picked && "picked", previewed && "previewed")}
      onClick={() => onPick(index)}
    >
      <span className="hit-poster">
        <CoverThumb
          title={item.title}
          genre={genrePair(item.genres)}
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
      <span className="c-genre">{item.genres.slice(0, 2).map(nameOf).join(", ")}</span>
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
