import { getRouteApi, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { Button } from "~/components/Button";
import { Choice } from "~/components/Choice";
import { ProgressBar } from "~/components/ProgressBar";
import { RelativeDay } from "~/components/RelativeDay";
import { SectionHeading } from "~/components/SectionHeading";
import { Tabs } from "~/components/Tabs";
import { type EntryStatus, STATUS_ORDER } from "~/db/words";
import { daysInARow, type Streak } from "~/features/activity/activity";
import type { ListView } from "~/features/display/display";
import { useDisplay } from "~/features/display/display.queries";
import {
  EntryTitleCell,
  EntryWall,
  entryLink,
  entryTitle,
  NewMark,
} from "~/features/entries/components/EntryTitleCell";
import type { CatalogEntry } from "~/features/entries/entries.functions";
import { useGoAgain, useLogNextEpisode } from "~/features/entries/entries.mutations";
import {
  countWatchedEpisodes,
  currentEpisodes,
  isOneSitting,
  lastEpisode,
  shownMarks,
  timesDoneLabel,
} from "~/features/entries/entries.tracking";
import { nextStep } from "~/features/welcome/next-step";
import { CoverThumb } from "~/features/works/components/CoverThumb";
import { typesIn, useFilters } from "~/features/works/components/Filters";
import { genreRows } from "~/features/works/genre-words";
import { filtersFrom, passes } from "~/features/works/works.filters";
import { lengthOf, playedFor, STATUS_LABELS, typeLabel } from "~/features/works/works.format";
import { cn } from "~/lib/cn";
import { m } from "~/paraglide/messages";

const route = getRouteApi("/");

const VIEW_OPTIONS = [
  {
    value: "table",
    get label() {
      return m.table();
    },
  },
  {
    value: "posters",
    get label() {
      return m.posters();
    },
  },
  {
    value: "list",
    get label() {
      return m.list();
    },
  },
] as const;

/** The sections of "All". What is in the archive is kept out of the way, on its own tab. */
const ON_ALL: readonly EntryStatus[] = ["current", "next", "done"];
/** How much of a section "All" shows: the rest is one click away, on the section's tab. */
const ROWS_ON_ALL = 10;
const TILES_ON_ALL = 24;
const NAMES_ON_ALL = 30;

/**
 * Where you are in a title that comes in parts: the furthest episode watched or volume read,
 * and how many of all. A podcast's episodes are one run, counted from its feed.
 */
function progressOf(item: CatalogEntry) {
  const episodic = item.kind === "tv" || item.kind === "podcast";
  if (!episodic) {
    if (!item.volumeCount || item.volumeCount < 2) return null;
    const read = Math.min(item.episodeProgress ?? 0, item.volumeCount);
    return { at: read ? m.vol_at({ n: read }) : null, watched: read, total: item.volumeCount };
  }
  const fromFeed =
    item.kind === "podcast" &&
    item.seasons?.reduce((sum, season) => sum + (season.episodeCount ?? 0), 0);
  const total = fromFeed || item.episodeCount;
  if (!total) return null;
  const watched = currentEpisodes(item.times);
  const last = lastEpisode(watched);
  const at = last
    ? item.kind === "podcast"
      ? `E${last.episode}`
      : `S${last.season} E${last.episode}`
    : null;
  return { at, watched: countWatchedEpisodes(watched), total };
}

/** What marks a title beyond its rating: "100%", "3 times", "812 h". */
function marksOf(item: CatalogEntry): string {
  const marks = shownMarks(item.marks, isOneSitting(item.kind, item.volumeCount));
  return [...marks, timesDoneLabel(item.times), playedFor(item.minutesPlayed)]
    .filter(Boolean)
    .join(" · ");
}

/** Your catalog: what is current, with its next step, then what is next and done. */
export function Catalog({ entries, streak }: { entries: CatalogEntry[]; streak?: Streak }) {
  const search = route.useSearch();
  const { status } = search;
  const [{ catalog: view }, setDisplay] = useDisplay();
  const navigate = route.useNavigate();

  const filters = useFilters({
    search,
    onChange: (change) => navigate({ search: (prev) => ({ ...prev, ...change }), replace: true }),
    genres: useMemo(
      () =>
        genreRows([...new Set(entries.flatMap((entry) => entry.genreIds))]).sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
      [entries],
    ),
    types: useMemo(() => typesIn(entries.map((entry) => entry.type)), [entries]),
    mine: "rating",
  });
  const passing = useMemo(() => {
    const wanted = filtersFrom(search);
    return entries.filter((entry) => passes(entry, wanted));
  }, [entries, search]);

  const byStatus = useMemo(() => {
    const groups = Object.fromEntries(STATUS_ORDER.map((s) => [s, [] as CatalogEntry[]]));
    for (const entry of passing) groups[entry.status]?.push(entry);
    return groups as Record<EntryStatus, CatalogEntry[]>;
  }, [passing]);

  const tabs = [
    { value: "all" as const, label: m.all(), count: passing.length },
    ...STATUS_ORDER.map((s) => ({ value: s, label: STATUS_LABELS[s], count: byStatus[s].length })),
  ];
  const shown = status ? [status] : ON_ALL.filter((s) => byStatus[s].length > 0);

  return (
    <div className="page py-4 sm:py-6">
      <div className="ph">
        <div>
          <h1 className="page-title">{m.your_catalog()}</h1>
          {/* A streak worth keeping, on a day with nothing yet. */}
          {streak && streak.now > 1 && !streak.today && (
            <p className="meta m-0">
              {daysInARow(streak.now)} · {m.nothing_today()}
            </p>
          )}
        </div>
        <span className="flex items-center gap-4">
          {filters.button}
          <Choice
            label={m.view()}
            size="small"
            options={VIEW_OPTIONS}
            value={view}
            onChange={(next) => setDisplay({ catalog: next })}
          />
        </span>
      </div>
      {filters.row}
      <Tabs
        label={m.status()}
        tabs={tabs}
        value={status ?? "all"}
        onChange={(next) => {
          navigate({
            search: (prev) => ({ ...prev, status: next === "all" ? undefined : next }),
            replace: true,
          });
        }}
      />
      {!status && <NextStep entries={entries} />}
      {shown.length === 0 && <p className="meta m-0 py-4">{m.no_titles_here()}</p>}
      {shown.map((s) => (
        <Section key={s} status={s} items={byStatus[s]} whole={!!status} view={view} />
      ))}
    </div>
  );
}

/** One line for a new catalog: what to do now. Gone once it is done. */
function NextStep({ entries }: { entries: CatalogEntry[] }) {
  const step = nextStep(entries);
  if (!step) return null;
  return (
    <p className="m-0 mt-3">
      {step === "current" ? (
        <>
          {m.what_are_you_on_now()} <Link to="/search">{m.find_it()}</Link>
        </>
      ) : (
        <>
          {m.now_rate_one()} <Link {...entryLink(step.rate)}>{entryTitle(step.rate)}</Link>
        </>
      )}
    </p>
  );
}

function Section({
  status,
  items,
  whole,
  view,
}: {
  status: EntryStatus;
  items: CatalogEntry[];
  /** On the status's own tab: every title, and no heading (the tab says it). */
  whole: boolean;
  view: ListView;
}) {
  const body =
    items.length === 0 ? (
      <p className="meta m-0 py-2">{m.no_titles_here()}</p>
    ) : view === "posters" ? (
      <EntryWall
        items={whole ? items : items.slice(0, TILES_ON_ALL)}
        className={cn("wall dense mt-2", !whole && "clip")}
      />
    ) : view === "list" ? (
      <Names items={whole ? items : items.slice(0, NAMES_ON_ALL)} />
    ) : status === "current" ? (
      <Going items={whole ? items : items.slice(0, ROWS_ON_ALL)} />
    ) : (
      <EntriesTable items={whole ? items : items.slice(0, ROWS_ON_ALL)} />
    );
  if (whole) return <section className="mt-2">{body}</section>;
  return (
    <section className="mt-4">
      <SectionHeading
        end={
          <Link to="/" search={(prev) => ({ ...prev, status })}>
            {m.all()} {items.length}
          </Link>
        }
      >
        {STATUS_LABELS[status]}
      </SectionHeading>
      {body}
    </section>
  );
}

/**
 * The columns of both tables, so they line up from one section to the next: each has a set width
 * and the title takes what is left. Where you are and the progress are together as wide as what
 * they stand in for: the country, the length and the marks (from 1280 wide), the length and the
 * marks (from 1024), or the year and the marks.
 */
const COL = {
  type: "w-[68px] sm:w-[80px]",
  year: "num w-[48px] sm:w-[52px]",
  genre: "max-lg:hidden lg:w-[132px] xl:w-[156px]",
  country: "max-xl:hidden w-[116px]",
  length: "num max-lg:hidden w-[72px]",
  marks: "max-sm:hidden w-[128px] lg:w-[154px] xl:w-[140px]",
  where: "w-[100px] xl:w-[116px]",
  progress: "w-[80px] lg:w-[126px] xl:w-[212px]",
  logged: "max-sm:hidden w-[112px]",
  rating: "num w-[60px]",
  act: "max-md:hidden w-[128px]",
};

/** Titles by name alone, in columns: the most of a catalog that fits on a screen. */
function Names({ items }: { items: CatalogEntry[] }) {
  return (
    <ul className="names">
      {items.map((item) => (
        <li key={item.id}>
          <Link {...entryLink(item)} className="seen">
            {entryTitle(item)}
          </Link>
          {item.news && <NewMark news={item.news} />}
          <span className="n">{item.rating}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * What is current, with where you are and the button that moves you on: a table from 768
 * wide, rows a thumb can hit under it.
 */
function Going({ items }: { items: CatalogEntry[] }) {
  const logNext = useLogNextEpisode();
  const rows = items.map((item) => {
    const progress = progressOf(item);
    return {
      item,
      progress,
      button: progress && progress.watched < progress.total && (
        <Button
          size="small"
          onClick={() => {
            logNext.mutate({ wikidataId: item.workWikidataId });
          }}
        >
          {m.log_next()}
        </Button>
      ),
    };
  });

  return (
    <>
      <table className="rt tight table-fixed max-md:hidden">
        <thead>
          <tr>
            <th>{m.title()}</th>
            <th className={COL.type}>{m.type_2()}</th>
            <th className={cn(COL.year, "max-lg:hidden")}>{m.year()}</th>
            <th className={COL.genre}>{m.genre()}</th>
            <th className={COL.where}>{m.where_you_are()}</th>
            <th className={COL.progress}>{m.progress()}</th>
            <th className={COL.logged}>{m.last_logged()}</th>
            <th className={COL.rating}>{m.rating()}</th>
            <th className={COL.act}>
              <span className="sr-only">{m.log()}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ item, progress, button }) => (
            <tr key={item.id}>
              <td>
                <EntryTitleCell item={item} />
              </td>
              <td>{typeLabel(item.type)}</td>
              <td className="num max-lg:hidden">{item.startYear}</td>
              <td className="max-lg:hidden">{item.genres.join(", ")}</td>
              <td>{progress?.at ?? playedFor(item.minutesPlayed) ?? "–"}</td>
              <td className="wbar max-xl:[&>.pbar]:w-10 max-lg:[&>.pbar]:hidden">
                {progress ? (
                  <>
                    <ProgressBar
                      label={m.episodes_watched()}
                      value={progress.watched}
                      max={progress.total}
                    />
                    <span className="tabular-nums">
                      {m.n_of_total({ n: progress.watched, total: progress.total })}
                    </span>
                  </>
                ) : (
                  "–"
                )}
              </td>
              <td className="when">
                <RelativeDay date={item.loggedAt} none="–" />
              </td>
              <td className="num">
                <b className="text-ink">{item.rating}</b>
              </td>
              <td className="act">{button}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="rows md:hidden">
        {rows.map(({ item, progress, button }) => (
          <li key={item.id} className="row">
            <Link {...entryLink(item)} className="seen">
              <span className="row-poster">
                <CoverThumb
                  title={entryTitle(item)}
                  type={item.type}
                  year={item.startYear}
                  genre={item.genre}
                  size={80}
                  posterUrl={item.posterUrl ?? undefined}
                />
              </span>
              <span className="rb">
                <span className="rt1">
                  {entryTitle(item)}
                  {item.news && <NewMark news={item.news} />}
                </span>
                <span className="rm">
                  {progress?.at && `${progress.at} · `}
                  {item.minutesPlayed && `${playedFor(item.minutesPlayed)} · `}
                  {progress && `${m.n_of_total({ n: progress.watched, total: progress.total })} · `}
                  <RelativeDay date={item.loggedAt} none="–" />
                </span>
                {progress && (
                  <ProgressBar
                    label={m.episodes_watched()}
                    value={progress.watched}
                    max={progress.total}
                  />
                )}
              </span>
            </Link>
            {button}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Next, done or archive titles as a table: what each is, when you last touched it, your rating. A narrow screen keeps the first columns. */
function EntriesTable({ items }: { items: CatalogEntry[] }) {
  const goAgain = useGoAgain();
  const anyDone = items.some((item) => item.status === "done");
  return (
    <table className="rt tight table-fixed">
      <thead>
        <tr>
          <th>{m.title()}</th>
          <th className={COL.type}>{m.type_2()}</th>
          <th className={COL.year}>{m.year()}</th>
          <th className={COL.genre}>{m.genre()}</th>
          <th className={COL.country}>{m.country()}</th>
          <th className={COL.length}>{m.length()}</th>
          <th className={COL.marks}>{m.marks()}</th>
          <th className={COL.logged}>{m.last_logged()}</th>
          <th className={COL.rating}>{m.rating()}</th>
          <th className={COL.act}>{anyDone && <span className="sr-only">{m.again()}</span>}</th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr key={item.id}>
            <td>
              <EntryTitleCell item={item} />
            </td>
            <td>{typeLabel(item.type)}</td>
            <td className="num">{item.startYear}</td>
            <td className="max-lg:hidden">{item.genres.join(", ")}</td>
            <td className="max-xl:hidden">{item.country}</td>
            <td className="num max-lg:hidden">{lengthOf(item)}</td>
            <td className="max-sm:hidden">{marksOf(item)}</td>
            <td className="when max-sm:hidden">
              <RelativeDay date={item.loggedAt} none="–" />
            </td>
            <td className="num">
              <b className="text-ink">{item.rating}</b>
            </td>
            <td className="act max-md:hidden">
              {item.status === "done" && (
                <Button
                  size="small"
                  disabled={goAgain.isPending}
                  onClick={() => goAgain.mutate(item.workWikidataId)}
                >
                  {m.again()}
                </Button>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
