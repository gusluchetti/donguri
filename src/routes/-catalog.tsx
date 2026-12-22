import { getRouteApi, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { Button } from "~/components/Button";
import { Choice } from "~/components/Choice";
import { ProgressBar } from "~/components/ProgressBar";
import { RelativeDay } from "~/components/RelativeDay";
import { SectionHeading } from "~/components/SectionHeading";
import { Tabs } from "~/components/Tabs";
import { useDisplay } from "~/features/display/display.queries";
import {
  EntryTitleCell,
  EntryWall,
  entryLink,
  entryTitle,
  entryType,
} from "~/features/entries/components/EntryTitleCell";
import type { CatalogEntry } from "~/features/entries/entries.functions";
import { useGoAgain, useLogNextEpisode } from "~/features/entries/entries.mutations";
import {
  countWatchedEpisodes,
  currentEpisodes,
  lastEpisode,
  STATUS_LABELS,
  STATUS_ORDER,
  type StatusValue,
  TAG_LABELS,
  timesDoneLabel,
} from "~/features/entries/entries.tracking";
import { CoverThumb } from "~/features/works/components/CoverThumb";
import { lengthOf, mediaTypeLabel } from "~/features/works/works.format";
import { cn } from "~/lib/cn";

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

/**
 * Where you are in a title that comes in parts: the furthest episode watched or volume read,
 * and how many of all. A podcast's episodes are one run, counted from its feed.
 */
function progressOf(item: CatalogEntry) {
  const episodic = item.mediaType === "tv_series" || item.mediaType === "podcast";
  if (!episodic) {
    if (!item.volumeCount || item.volumeCount < 2) return null;
    const read = Math.min(item.episodeProgress ?? 0, item.volumeCount);
    return { at: read ? `Vol ${read}` : null, watched: read, total: item.volumeCount };
  }
  const fromFeed =
    item.mediaType === "podcast" &&
    item.seasons?.reduce((sum, season) => sum + (season.episodeCount ?? 0), 0);
  const total = fromFeed || item.episodeCount;
  if (!total) return null;
  const watched = currentEpisodes(item.times);
  const last = lastEpisode(watched);
  const at = last
    ? item.mediaType === "podcast"
      ? `E${last.episode}`
      : `S${last.season} E${last.episode}`
    : null;
  return { at, watched: countWatchedEpisodes(watched), total };
}

/** What marks a done title beyond its rating: "100%", "Done 3 times". */
function marksOf(item: CatalogEntry): string {
  const tag = item.tags.at(-1);
  return [tag && TAG_LABELS[tag], timesDoneLabel(item.times)].filter(Boolean).join(" · ");
}

/** Your catalog: what you have started, with its next step, then what is planned and done. */
export function Catalog({ entries }: { entries: CatalogEntry[] }) {
  const { status } = route.useSearch();
  const [{ catalog: view }, setDisplay] = useDisplay();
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
    <div className="page py-4 sm:py-6">
      <div className="ph">
        <h1 className="page-title">Your catalog</h1>
        <Choice
          label="View"
          size="small"
          options={VIEW_OPTIONS}
          value={view}
          onChange={(next) => setDisplay({ catalog: next })}
        />
      </div>
      <Tabs
        label="Status"
        tabs={tabs}
        value={status ?? "all"}
        onChange={(next) => {
          navigate({
            search: (prev) => ({ ...prev, status: next === "all" ? undefined : next }),
            replace: true,
          });
        }}
      />
      {shown.map((s) => (
        <Section key={s} status={s} items={byStatus[s]} whole={!!status} view={view} />
      ))}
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
    ) : view === "posters" ? (
      <EntryWall
        items={whole ? items : items.slice(0, TILES_ON_ALL)}
        className={cn("wall dense mt-2", !whole && "clip")}
      />
    ) : status === "started" ? (
      <Going items={items} />
    ) : (
      <EntriesTable items={whole ? items : items.slice(0, ROWS_ON_ALL)} />
    );
  if (whole) return <section className="mt-2">{body}</section>;
  return (
    <section className="mt-4">
      <SectionHeading
        end={
          (status !== "started" || view === "posters") && (
            <Link to="/" search={{ status }}>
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
            <th className="max-lg:hidden">Genre</th>
            <th>Where you are</th>
            <th>Progress</th>
            <th>Last logged</th>
            <th className="num">Rating</th>
            <th>
              <span className="sr-only">Log</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ item, progress, button }) => (
            <tr key={item.id}>
              <td>
                <EntryTitleCell item={item} />
              </td>
              <td>{mediaTypeLabel(entryType(item))}</td>
              <td className="max-lg:hidden">{item.genres.join(", ")}</td>
              <td>{progress?.at ?? "–"}</td>
              <td className="wbar">
                {progress ? (
                  <>
                    <ProgressBar
                      label="Episodes watched"
                      value={progress.watched}
                      max={progress.total}
                    />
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
            <Link {...entryLink(item)} className="seen">
              <span className="row-poster">
                <CoverThumb
                  title={entryTitle(item)}
                  mediaType={entryType(item)}
                  year={item.startYear}
                  genre={item.genre}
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
                {progress && (
                  <ProgressBar
                    label="Episodes watched"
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

/** Planned, done or archived titles as a table: what each is, when you last touched it, your rating. A narrow screen keeps the first columns. */
function EntriesTable({ items }: { items: CatalogEntry[] }) {
  const goAgain = useGoAgain();
  const anyDone = items.some((item) => item.status === "done");
  return (
    <table className="rt tight">
      <thead>
        <tr>
          <th>Title</th>
          <th>Type</th>
          <th className="num">Year</th>
          <th className="max-lg:hidden">Genre</th>
          <th className="max-lg:hidden">Country</th>
          <th className="num max-md:hidden">Length</th>
          <th className="max-sm:hidden">Marks</th>
          <th className="max-sm:hidden">Last logged</th>
          <th className="num">Rating</th>
          {anyDone && (
            <th className="max-md:hidden">
              <span className="sr-only">Again</span>
            </th>
          )}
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
            <td className="max-lg:hidden">{item.genres.join(", ")}</td>
            <td className="max-lg:hidden">{item.country}</td>
            <td className="num max-md:hidden">{lengthOf(item)}</td>
            <td className="max-sm:hidden">{marksOf(item)}</td>
            <td className="when max-sm:hidden">
              <RelativeDay date={item.updatedAt} />
            </td>
            <td className="num">
              <b className="text-ink">{item.rating}</b>
            </td>
            {anyDone && (
              <td className="act max-md:hidden">
                {item.status === "done" && (
                  <Button
                    size="small"
                    disabled={goAgain.isPending}
                    onClick={() => goAgain.mutate(item.workWikidataId)}
                  >
                    Again
                  </Button>
                )}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
