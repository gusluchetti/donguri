import { getRouteApi, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { Button } from "~/components/Button";
import { Choice } from "~/components/Choice";
import { ProgressBar } from "~/components/ProgressBar";
import { RelativeDay } from "~/components/RelativeDay";
import { SectionHeading } from "~/components/SectionHeading";
import { Tabs } from "~/components/Tabs";
import {
  EntryTitleCell,
  EntryWall,
  entryLink,
  entryTitle,
  entryType,
} from "~/features/entries/components/EntryTitleCell";
import { RatingChart } from "~/features/entries/components/RatingChart";
import type { CatalogEntry } from "~/features/entries/entries.functions";
import { useLogNextEpisode } from "~/features/entries/entries.mutations";
import { averageRating, doneIn, kindCounts, ratingCounts } from "~/features/entries/entries.stats";
import {
  countWatchedEpisodes,
  currentRunWatched,
  lastEpisode,
  normalizeRuns,
  replayCountLabel,
  STATUS_LABELS,
  STATUS_ORDER,
  type StatusValue,
  TAG_LABELS,
} from "~/features/entries/entries.tracking";
import { CoverThumb } from "~/features/works/components/CoverThumb";
import { KindBars } from "~/features/works/components/KindWord";
import { mediaTypeLabel } from "~/features/works/works.format";
import { cn } from "~/lib/cn";
import { howLong } from "~/lib/relative-day";
import { SoundEngine } from "~/lib/sound";

const route = getRouteApi("/");

const VIEW_OPTIONS = [
  { value: "table", label: "Table" },
  { value: "posters", label: "Posters" },
] as const;

/** The sections of "All". What is archived is kept out of the way, on its own tab. */
const ON_ALL: readonly StatusValue[] = ["started", "planned", "done"];
/** How much of a section "All" shows: the rest is one click away, on the section's tab. */
const ROWS_ON_ALL = 10;
const TILES_ON_ALL = 24;
const WAITING_SHOWN = 4;

/** Where you are in a series: the furthest episode watched, and how many of all. */
function progressOf(item: CatalogEntry) {
  if (item.mediaType !== "tv_series" || !item.episodeCount) return null;
  const watched = currentRunWatched(normalizeRuns(item.watchedEpisodes), item.replayCount);
  const last = lastEpisode(watched);
  return {
    at: last ? `S${last.season} E${last.episode}` : null,
    watched: countWatchedEpisodes(watched),
    total: item.episodeCount,
  };
}

/** What marks a done title beyond its rating: "100%", "Done 3 times". */
function marksOf(item: CatalogEntry): string {
  const tag = item.tags.at(-1);
  return [tag && TAG_LABELS[tag], replayCountLabel(item.replayCount)].filter(Boolean).join(" · ");
}

/** Your catalog: what you have started, with its next step, then what is planned and done. */
export function Catalog({ entries }: { entries: CatalogEntry[] }) {
  const { status, view = "posters" } = route.useSearch();
  const navigate = route.useNavigate();

  const byStatus = useMemo(() => {
    const groups = Object.fromEntries(STATUS_ORDER.map((s) => [s, [] as CatalogEntry[]]));
    for (const entry of entries) groups[entry.status]?.push(entry);
    return groups as Record<StatusValue, CatalogEntry[]>;
  }, [entries]);

  const tabs = [
    { value: "all" as const, label: "All", count: entries.length },
    ...STATUS_ORDER.map((s) => ({ value: s, label: STATUS_LABELS[s], count: byStatus[s].length })),
  ];
  const shown = status ? [status] : ON_ALL.filter((s) => byStatus[s].length > 0);

  return (
    <div className="page railed">
      <main>
        <div className="ph">
          <h1 className="page-title">Your catalog</h1>
          <Choice
            label="View"
            size="small"
            options={VIEW_OPTIONS}
            value={view}
            onChange={(next) => {
              SoundEngine.click();
              navigate({
                search: (prev) => ({ ...prev, view: next === "table" ? next : undefined }),
                replace: true,
              });
            }}
          />
        </div>
        <Tabs
          label="Status"
          tabs={tabs}
          value={status ?? "all"}
          onChange={(next) => {
            SoundEngine.click();
            navigate({
              search: (prev) => ({ ...prev, status: next === "all" ? undefined : next }),
              replace: true,
            });
          }}
        />
        {shown.map((s) => (
          <Section key={s} status={s} items={byStatus[s]} whole={!!status} view={view} />
        ))}
      </main>
      <Rail entries={entries} waiting={byStatus.planned} />
    </div>
  );
}

function Section({
  status,
  items,
  whole,
  view,
}: {
  status: StatusValue;
  items: CatalogEntry[];
  /** On the status's own tab: every title, and no heading (the tab says it). */
  whole: boolean;
  view: "table" | "posters";
}) {
  const body =
    items.length === 0 ? (
      <p className="meta m-0 py-2">No titles here yet.</p>
    ) : status === "started" ? (
      <Going items={items} />
    ) : view === "table" ? (
      <EntriesTable items={whole ? items : items.slice(0, ROWS_ON_ALL)} />
    ) : (
      <EntryWall
        items={whole ? items : items.slice(0, TILES_ON_ALL)}
        className={cn("wall dense mt-2", !whole && "clip")}
      />
    );
  if (whole) return <section className="mt-2">{body}</section>;
  return (
    <section className="mt-4">
      <SectionHeading
        end={
          status !== "started" && (
            <Link to="/" search={{ status, view: view === "table" ? view : undefined }}>
              All {items.length}
            </Link>
          )
        }
      >
        {STATUS_LABELS[status]}
      </SectionHeading>
      {body}
    </section>
  );
}

/**
 * What you have started, with where you are and the button that moves you on: a table from 640
 * wide, rows a thumb can hit under it.
 */
function Going({ items }: { items: CatalogEntry[] }) {
  const logNext = useLogNextEpisode();
  const rows = items.map((item) => {
    const progress = progressOf(item);
    const busy = logNext.isPending && logNext.variables?.wikidataId === item.workWikidataId;
    return {
      item,
      progress,
      button: progress && progress.watched < progress.total && (
        <Button
          size="small"
          disabled={busy}
          onClick={() => {
            SoundEngine.stamp();
            logNext.mutate({ wikidataId: item.workWikidataId });
          }}
        >
          Log next
        </Button>
      ),
    };
  });

  return (
    <>
      <table className="rt tight max-sm:hidden">
        <thead>
          <tr>
            <th>Title</th>
            <th>Type</th>
            <th>Where you are</th>
            <th>Progress</th>
            <th>Last logged</th>
            <th className="num">Yours</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map(({ item, progress, button }) => (
            <tr key={item.id}>
              <td>
                <EntryTitleCell item={item} />
              </td>
              <td>{mediaTypeLabel(entryType(item))}</td>
              <td>{progress?.at ?? "–"}</td>
              <td className="wbar">
                {progress ? (
                  <>
                    <ProgressBar value={progress.watched} max={progress.total} />
                    <span className="tabular-nums">
                      {progress.watched} of {progress.total}
                    </span>
                  </>
                ) : (
                  "–"
                )}
              </td>
              <td className="when">
                <RelativeDay date={item.updatedAt} />
              </td>
              <td className="num">
                <b className="text-ink">{item.rating}</b>
              </td>
              <td className="act">{button}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="rows sm:hidden">
        {rows.map(({ item, progress, button }) => (
          <li key={item.id} className="row">
            <Link {...entryLink(item)} className="seen" onClick={() => SoundEngine.navForward()}>
              <span className="row-poster">
                <CoverThumb
                  title={entryTitle(item)}
                  mediaType={entryType(item)}
                  year={item.startYear}
                  size={80}
                  posterUrl={item.posterUrl ?? undefined}
                />
              </span>
              <span className="rb">
                <span className="rt1">{entryTitle(item)}</span>
                <span className="rm">
                  {progress?.at && `${progress.at} · `}
                  {progress && `${progress.watched} of ${progress.total} · `}
                  <RelativeDay date={item.updatedAt} />
                </span>
                {progress && <ProgressBar value={progress.watched} max={progress.total} />}
              </span>
            </Link>
            {button}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Planned, done or archived titles as a table: what each is, when you last touched it, your rating. */
function EntriesTable({ items }: { items: CatalogEntry[] }) {
  return (
    <table className="rt tight">
      <thead>
        <tr>
          <th>Title</th>
          <th>Type</th>
          <th className="num">Year</th>
          <th className="max-sm:hidden">Marks</th>
          <th className="max-sm:hidden">Last logged</th>
          <th className="num">Yours</th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr key={item.id}>
            <td>
              <EntryTitleCell item={item} />
            </td>
            <td>{mediaTypeLabel(entryType(item))}</td>
            <td className="num">{item.startYear}</td>
            <td className="max-sm:hidden">{marksOf(item)}</td>
            <td className="when max-sm:hidden">
              <RelativeDay date={item.updatedAt} />
            </td>
            <td className="num">
              <b className="text-ink">{item.rating}</b>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Small figures beside the catalog: this year, your ratings, and what has waited the longest. */
function Rail({ entries, waiting }: { entries: CatalogEntry[]; waiting: CatalogEntry[] }) {
  const figures = useMemo(() => {
    const thisYear = doneIn(entries, new Date().getUTCFullYear());
    return {
      done: thisYear.length,
      average: averageRating(thisYear),
      kinds: kindCounts(thisYear),
      ratings: ratingCounts(entries),
      rated: entries.some((entry) => entry.rating != null),
    };
  }, [entries]);
  const longest = useMemo(
    () =>
      [...waiting]
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
        .slice(0, WAITING_SHOWN),
    [waiting],
  );

  return (
    <aside className="rail">
      <h2 className="sh">This year</h2>
      <p className="big">
        <b>{figures.done}</b> {figures.done === 1 ? "title" : "titles"} done
        {figures.average != null && (
          <>
            , average rating <b>{figures.average}</b>
          </>
        )}
      </p>
      {figures.done > 0 && <KindBars counts={figures.kinds} />}
      {figures.rated && (
        <>
          <h2 className="sh">Your ratings</h2>
          <RatingChart counts={figures.ratings} />
        </>
      )}
      {longest.length > 0 && (
        <>
          <h2 className="sh">Planned the longest</h2>
          <ul className="mini">
            {longest.map((item) => (
              <li key={item.id}>
                <Link {...entryLink(item)} className="seen">
                  {entryTitle(item)}
                </Link>
                <span className="n">
                  <RelativeDay date={item.createdAt} words={howLong} />
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </aside>
  );
}
