import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import * as z from "zod/mini";
import { Button } from "~/components/Button";
import { Choice } from "~/components/Choice";
import { Tabs } from "~/components/Tabs";
import { useDisplay } from "~/features/display/display.queries";
import { useSaveEntry } from "~/features/entries/entries.mutations";
import { STATUS_LABELS, type StatusValue } from "~/features/entries/entries.tracking";
import { CoverThumb } from "~/features/works/components/CoverThumb";
import { useFilters } from "~/features/works/components/Filters";
import { KindWord } from "~/features/works/components/KindWord";
import { PosterTile } from "~/features/works/components/PosterTile";
import { SearchField, useRandomTitle } from "~/features/works/components/SearchField";
import { genresOfKinds } from "~/features/works/genre-words";
import { type FilterSearch, filterSearch, filtersFrom } from "~/features/works/works.filters";
import {
  displayMediaType,
  genrePair,
  lengthOf,
  mediaTypeLabel,
} from "~/features/works/works.format";
import { workListOptions } from "~/features/works/works.queries";
import {
  type FilterType,
  filterForMediaType,
  kindTabs,
  PAGES,
  type WorkSort,
  type WorkView,
} from "~/features/works/works.view";
import { useListCursor } from "~/hooks/use-list-cursor";
import { useMedia } from "~/hooks/use-media";
import { useSettled } from "~/hooks/use-settled";
import { cn } from "~/lib/cn";
import { useHotkey, useHotkeySequence } from "~/lib/hotkeys/use-hotkey";
import { ogTags, pageTitle } from "~/lib/og";
import { HITS_SCROLL_ID } from "~/lib/scroll";
import { m } from "~/paraglide/messages";
import { Preview, usePreviewPrefetch } from "./-preview";

const rootRoute = getRouteApi("__root__");

const catalogSearchSchema = z.object({
  q: z.catch(z.optional(z.string()), undefined),
  ...filterSearch,
  // The usual order is not written in the address.
  sort: z.catch(z.optional(z.enum(["newest", "oldest"])), undefined),
  // Nor is the first page.
  page: z.catch(z.optional(z.number().check(z.int(), z.minimum(2), z.maximum(PAGES))), undefined),
});

/** The two views of the results. Under 640 wide the table is a list of taller rows. */
const VIEW_OPTIONS = [
  {
    value: "table",
    get label() {
      return (
        <>
          <span className="sm:hidden">{m.list()}</span>
          <span className="max-sm:hidden">{m.table()}</span>
        </>
      );
    },
  },
  {
    value: "posters",
    get label() {
      return m.posters();
    },
  },
] as const;

/** From this width the picked row opens beside the table. */
const PREVIEW_FROM = "(min-width: 1024px)";

const searchDescription = () => m.search_about({ n: m.title_count() });

export const Route = createFileRoute("/search")({
  validateSearch: catalogSearchSchema,
  loaderDeps: ({ search: { q, sort, page, ...filters } }) => ({
    filters,
    sort,
    page: q ? undefined : page,
  }),
  loader: async ({ deps, context }) => {
    const { filters, sort, page } = deps;
    await context.queryClient.prefetchQuery(
      workListOptions(filtersFrom(filters), undefined, sort, page),
    );
    return {};
  },
  staleTime: 5 * 60 * 1000,
  head: ({ match }) => ({
    meta: [
      { title: pageTitle(match.search.q ? m.q_search({ q: match.search.q }) : m.search()) },
      {
        name: "description",
        content: searchDescription(),
      },
      ...ogTags({
        title: pageTitle(m.search()),
        description: searchDescription(),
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
  const { q, sort = "popular", page = 1, ...filterParams } = Route.useSearch();
  const mediaType = filterParams.type;
  const [display, setDisplay] = useDisplay();
  const posters = display.search === "posters";
  const navigate = useNavigate({ from: "/search" });
  const randomTitle = useRandomTitle();

  const { data, isFetching, isPlaceholderData } = useQuery({
    ...workListOptions(filtersFrom(filterParams), q || undefined, sort, page),
    placeholderData: keepPreviousData,
  });
  // Most searches answer faster than the eye; only a slow one dims the list and says so.
  const isSearching = useLingering(isFetching && isPlaceholderData, 200);
  const allItems = data?.items ?? [];

  const { adding, add } = useQuickAdd();
  const parentRef = useRef<HTMLDivElement>(null);

  const changeFilters = useCallback(
    (change: Partial<FilterSearch>) => {
      navigate({ search: (prev) => ({ ...prev, ...change, page: undefined }) });
    },
    [navigate],
  );
  const handleTypeChange = (type: FilterType | undefined) => changeFilters({ type });
  const kind = filterForMediaType(mediaType).kind;
  const filters = useFilters({
    search: filterParams,
    onChange: changeFilters,
    genres: genresOfKinds(mediaType === "anime" ? ["movie", "tv"] : kind ? [kind] : []),
    mine: auth ? "status and rating" : undefined,
  });

  const hasPreview = useMedia(PREVIEW_FROM) && display.preview === "shown";

  const { selectedIndex, setSelectedIndex } = useListCursor({ itemCount: allItems.length });

  // A different list: nothing in it is picked yet.
  const listed = JSON.stringify([q, filterParams, sort, page]);
  const prevListed = useRef(listed);
  useEffect(() => {
    if (listed !== prevListed.current) {
      setSelectedIndex(-1);
      prevListed.current = listed;
      // A new page opens at its top.
      parentRef.current?.scrollTo({ top: 0 });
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

  // The keyboard's place is kept on screen, on the wall of posters and in the table alike.
  const wall = useRef<HTMLDivElement>(null);
  const rows = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (selectedIndex < 0) return;
    (posters ? wall : rows).current?.children[selectedIndex]?.scrollIntoView({ block: "nearest" });
  }, [posters, selectedIndex]);

  // Beside the results: the one the keyboard or a click picked, or the first until one is.
  const previewed = hasPreview ? (allItems[selectedIndex] ?? allItems[0]) : undefined;

  // The preview opens a title it already holds with no wait. So the titles likely to be picked
  // next are fetched ahead: the rows on either side of the picked one, for the keyboard, once
  // the pick rests; the row a pointer stops on; and a row as it is pressed.
  const prefetch = usePreviewPrefetch(!!auth, trackedIds);
  const restedIndex = useSettled(Math.max(selectedIndex, 0), 150);
  useEffect(() => {
    if (!hasPreview) return;
    prefetch(allItems[restedIndex + 1]);
    prefetch(allItems[restedIndex - 1]);
  }, [hasPreview, prefetch, allItems, restedIndex]);
  const pointed = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(pointed.current), []);
  const itemAt = (event: React.PointerEvent) => {
    const list = (posters ? wall : rows).current;
    let el = event.target as Element | null;
    while (el && el.parentElement !== list) el = el.parentElement;
    return el && list ? allItems[Array.prototype.indexOf.call(list.children, el)] : undefined;
  };
  const prefetchPointed = (event: React.PointerEvent) => {
    const item = itemAt(event);
    clearTimeout(pointed.current);
    // A pointer crossing the list on its way elsewhere asks for nothing.
    pointed.current = setTimeout(() => prefetch(item), 60);
  };
  const prefetchPressed = (event: React.PointerEvent) => prefetch(itemAt(event));

  const pickTile = (event: React.MouseEvent<HTMLDivElement>) => {
    const poster = (event.target as Element).closest(".tile-poster");
    // A click with a key held, or the middle button, still opens the title in its own tab.
    if (!poster || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    setSelectedIndex(Array.prototype.indexOf.call(event.currentTarget.children, poster.parentNode));
  };

  return (
    <main className="flex-1 flex flex-col overflow-hidden">
      <h1 className="sr-only">{m.search()}</h1>
      <div className="page">
        <SearchField className="sm:hidden pt-3 pb-2" />
        <div className="flex flex-wrap items-center gap-x-4 sm:pt-2">
          <Tabs
            label={m.kind()}
            tabs={kindTabs()}
            value={mediaType ?? "all"}
            onChange={(kind) => handleTypeChange(kind === "all" ? undefined : kind)}
            className="flex-1"
          />
          <span className="flex items-center gap-3 sm:hidden">
            {filters.button}
            <button type="button" className="linklike text-meta" {...randomTitle}>
              {m.shuffle()}
            </button>
          </span>
          <span className="ml-auto flex items-center gap-4 max-sm:my-2 max-sm:w-full max-sm:flex-wrap max-sm:justify-between max-sm:gap-2">
            <span className="max-sm:hidden">{filters.button}</span>
            <button
              type="button"
              className="linklike text-meta max-lg:hidden"
              onClick={() => setDisplay({ preview: hasPreview ? "hidden" : "shown" })}
            >
              {hasPreview ? m.hide_preview() : m.show_preview()}
            </button>
            <Choice
              label={m.order()}
              size="small"
              options={[
                // With words typed, the usual order is how well a title matches them.
                { value: "popular", label: q ? m.best_match() : m.popular() },
                { value: "newest", label: m.newest() },
                { value: "oldest", label: m.oldest() },
              ]}
              value={sort}
              onChange={(next: WorkSort) =>
                navigate({
                  search: (prev) => ({
                    ...prev,
                    sort: next === "popular" ? undefined : next,
                    page: undefined,
                  }),
                })
              }
            />
            <Choice
              label={m.view()}
              size="small"
              options={VIEW_OPTIONS}
              value={posters ? "posters" : "table"}
              onChange={(next) => setDisplay({ search: next })}
            />
          </span>
        </div>
        {filters.row}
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
              <span className="col-span-2">{m.title()}</span>
              <span>{m.type_2()}</span>
              <span className="num">{m.year()}</span>
              <span className="c-genre">{m.genre()}</span>
              <span className="num">{m.length()}</span>
              <span>{auth ? m.status() : null}</span>
            </div>
          )}
          <div
            ref={parentRef}
            data-scroll-restoration-id={HITS_SCROLL_ID}
            onPointerOver={hasPreview ? prefetchPointed : undefined}
            onPointerDown={hasPreview ? prefetchPressed : undefined}
            className={cn("flex-1 min-h-0 overflow-auto dg-scrollbar", isSearching && "opacity-60")}
          >
            {allItems.length === 0 && !isFetching && (
              <p className="meta m-0 px-4 py-6 sm:px-2">
                {q ? m.no_match({ q }) : m.no_titles_here()}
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
              </div>
            ) : (
              <div ref={rows}>
                {allItems.map((item, index) => {
                  const status = (trackedIds[item.wikidataId] as StatusValue | null) ?? null;
                  return (
                    <Hit
                      key={item.id}
                      item={item}
                      index={index}
                      status={status}
                      picked={index === selectedIndex}
                      previewed={item === previewed}
                      canAdd={!!auth && !status}
                      adding={adding.has(item.wikidataId)}
                      onAdd={add}
                      onPick={setSelectedIndex}
                    />
                  );
                })}
              </div>
            )}
            {(page > 1 || data?.more) && (
              <nav aria-label={m.pages()} className="pager">
                {page > 1 ? (
                  <Link
                    from="/search"
                    search={(prev) => ({ ...prev, page: page > 2 ? page - 1 : undefined })}
                    rel="prev"
                  >
                    {m.previous()}
                  </Link>
                ) : (
                  <span aria-hidden="true">{m.previous()}</span>
                )}
                <span className="tabular-nums">{m.page_n({ n: page })}</span>
                {data?.more ? (
                  <Link from="/search" search={(prev) => ({ ...prev, page: page + 1 })} rel="next">
                    {m.next()}
                  </Link>
                ) : (
                  <span aria-hidden="true">{m.next()}</span>
                )}
              </nav>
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
                {m.add()}
              </Button>
            )}
      </span>
    </div>
  );
});
