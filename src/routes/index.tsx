import { Star } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, getRouteApi, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { AcornIcon } from "~/components/AcornIcon";
import { LinkButton } from "~/components/LinkButton";
import { RelativeDay } from "~/components/RelativeDay";
import { SectionHeader } from "~/components/SectionHeader";
import { StatusIcon } from "~/features/entries/components/StatusIcon";
import { trackedIdsOptions, watchlistOptions } from "~/features/entries/entries.queries";
import {
  normalizeRuns,
  type RunWatchedEpisodes,
  ratingColor,
  replayCountLabel,
  STATUS_LABELS,
  STATUS_ORDER,
  type StatusValue,
  TAG_LABELS,
  type TagValue,
  type WatchedEpisodes,
} from "~/features/entries/entries.tracking";
import { InstallBanner } from "~/features/install/InstallOffer";
import { CoverThumb } from "~/features/works/components/CoverThumb";
import { StampBadge } from "~/features/works/components/StampBadge";
import { WorkCard } from "~/features/works/components/WorkCard";
import { displayMediaType, STAMP_COLORS } from "~/features/works/works.format";
import { homepageSampleOptions } from "~/features/works/works.queries";
import { ogTags, pageTitle } from "~/lib/og";
import { SoundEngine } from "~/lib/sound";

const rootRoute = getRouteApi("__root__");

type EntryRow = {
  id: string;
  workWikidataId: string;
  status: string | null;
  tags: TagValue[];
  rating: number | null;

  episodeProgress: number | null;
  isFavorite: boolean;
  replayCount: number;
  updatedAt: Date | string | null;
  workTitle: string | null;
  mediaType: string | null;
  animationOrigin: string | null;
  watchedEpisodes: WatchedEpisodes | RunWatchedEpisodes | null;
  episodeCount: number | null;
  seasonCount: number | null;
  posterUrl: string | null;
  startYear: number | null;
  mediaUpdatedAt: Date | string | null;
};

/** Check if the work has been updated since the user last edited the entry — kept for future notification system */
function _hasWorkUpdate(item: EntryRow): boolean {
  if (!item.mediaUpdatedAt || !item.updatedAt) return false;
  return new Date(item.mediaUpdatedAt).getTime() > new Date(item.updatedAt).getTime();
}

/** Compute "on s01e05" or "on ep 05" from watchedEpisodes map. */
function episodePosition(item: EntryRow): string | null {
  if (!item.watchedEpisodes) return null;
  if (item.mediaType !== "tv_series") return null;
  // A done title has no position to show
  if (item.status === "done") return null;

  // Normalize: if runs shape, use the last run; if flat, use as-is
  const normalized = normalizeRuns(item.watchedEpisodes);
  const flat = normalized.runs[normalized.runs.length - 1] ?? {};

  // Find the highest season with watched episodes
  const seasons = Object.entries(flat)
    .map(([s, eps]) => ({
      season: Number.parseInt(s, 10),
      maxEp: Math.max(...Object.keys(eps).map(Number)),
    }))
    .sort((a, b) => b.season - a.season);

  if (seasons.length === 0) return null;

  const { season, maxEp } = seasons[0];
  const nextEp = maxEp + 1;
  const pad = (n: number) => String(n).padStart(2, "0");

  if ((item.seasonCount ?? 1) > 1) {
    return `on s${pad(season)}e${pad(nextEp)}`;
  }
  return `on ep ${pad(nextEp)}`;
}

export const Route = createFileRoute("/")({
  loader: async ({ context }) => {
    await context.queryClient.prefetchQuery(homepageSampleOptions());
    if (!context.auth) return { entries: [] as EntryRow[] };
    try {
      await context.queryClient.ensureQueryData(trackedIdsOptions());
      const entries = await context.queryClient
        .fetchQuery(watchlistOptions())
        .catch(() => [] as EntryRow[]);
      return { entries };
    } catch {
      return { entries: [] as EntryRow[] };
    }
  },
  staleTime: 5 * 60 * 1000,
  head: () => ({
    meta: [
      { title: pageTitle() },
      ...ogTags({
        title: "donguri — track movies, TV, anime, and games",
        description:
          "Track movies, TV, anime and games in one catalog. Rate what you have watched and keep a list of what is next.",
        path: "/",
      }),
    ],
  }),
  component: HomePage,
});

/** The furthest tag a title carries ("100%" over "Finished"), or nothing. */
const topTag = (item: EntryRow) => {
  const tag = item.tags.at(-1);
  return tag ? TAG_LABELS[tag] : null;
};

function EmptyLibrary() {
  return (
    <div className="text-ink flex-1 overflow-y-auto grid place-items-center">
      <div className="max-w-[420px] px-6 py-10 text-center">
        <h1 className="font-serif text-[1.6rem] font-normal m-0">your catalog is empty</h1>
        <p className="text-[0.9rem] text-ink-2 mt-2 mb-5 leading-relaxed">
          Search for something you have watched, or want to, and add it.
        </p>
        <Link
          to="/search"
          className="inline-block border border-accent text-accent rounded px-4 py-2 text-[0.85rem] no-underline hover:bg-surface"
        >
          search titles
        </Link>
        <InstallBanner className="mt-6" />
      </div>
    </div>
  );
}

function HomePage() {
  const { auth } = rootRoute.useRouteContext();
  const { entries } = Route.useLoaderData();

  if (!auth) {
    return <LoggedOutView />;
  }

  if (entries.length === 0) {
    return <EmptyLibrary />;
  }

  return (
    <div className="text-ink flex-1 overflow-y-auto">
      <div className="max-w-[1100px] mx-auto px-6 py-4 sm:py-6">
        <InstallBanner className="mb-4" />
        <LoggedInView />
      </div>
    </div>
  );
}

const TYPE_CARDS = [
  { type: "movie", label: "Movies", count: "340k+" },
  { type: "tv_series", label: "TV", count: "120k+" },
  { type: "anime", label: "Anime", count: "7k+" },
  { type: "game", label: "Games", count: "175k+" },
] as const;

function LoggedOutView() {
  return (
    <div className="text-ink flex-1 overflow-y-auto">
      {/* Hero */}
      <section className="pt-3 sm:pt-6 pb-5 sm:pb-8 px-6 text-center">
        <h1 className="font-serif text-[2.5rem] sm:text-[3.5rem] font-normal tracking-[-0.04em] mb-3 text-ink flex items-center justify-center">
          d
          <span className="text-accent inline-flex items-center" style={{ margin: "0 -0.06em" }}>
            <span className="sm:hidden">
              <AcornIcon size={38} />
            </span>
            <span className="hidden sm:inline-flex">
              <AcornIcon size={52} />
            </span>
          </span>
          nguri
        </h1>
        <p className="text-ink-2 text-[1rem] sm:text-[1.1rem] leading-relaxed max-w-[480px] mx-auto mb-2">
          All your media in one place.
        </p>
        <p className="text-ink-3 text-[0.85rem] leading-relaxed max-w-[420px] mx-auto mb-5">
          Track movies, TV, anime and games in one catalog.
          <br />
          Sign in with Bluesky and it is saved to your own account, in the open{" "}
          <a
            href="https://atproto.com"
            target="_blank"
            rel="noopener noreferrer"
            className="text-ink-2 hover:text-accent underline decoration-line-strong underline-offset-2"
          >
            AT Protocol
          </a>{" "}
          format.
        </p>
        <div className="flex items-center justify-center gap-3 flex-wrap">
          <LinkButton to="/login" variant="primary" onClick={() => SoundEngine.click()}>
            Sign in
          </LinkButton>
          <LinkButton to="/search" variant="secondary" onClick={() => SoundEngine.click()}>
            Search titles →
          </LinkButton>
        </div>
      </section>

      {/* One card per type */}
      <section className="py-3 sm:py-6 max-w-[1100px] mx-auto px-6">
        <div className="text-[0.75rem] text-ink-3 uppercase tracking-wider mb-3">What is in it</div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
          {TYPE_CARDS.map((t) => (
            <Link
              key={t.type}
              to="/search"
              search={{ type: t.type }}
              className="dg-press border border-line rounded bg-surface p-4 text-center no-underline hover:border-line-strong"
              onClick={() => SoundEngine.click()}
            >
              <div className="text-[0.85rem] font-medium text-ink mb-1">{t.label}</div>
              <div className="text-[0.7rem] text-ink-3">{t.count} titles</div>
            </Link>
          ))}
        </div>
      </section>

      {/* Catalog sample — right under type cards */}
      <CarouselSection />

      {/* Value props */}
      <section className="py-5 sm:py-8 max-w-[1100px] mx-auto px-6">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="border border-line rounded bg-surface p-4 sm:p-5">
            <div className="text-[0.85rem] font-semibold text-ink mb-1">Yours to keep</div>
            <div className="text-[0.8rem] text-ink-2 leading-relaxed">
              Sign in with Bluesky and your catalog is saved to your own account, in the open{" "}
              <a
                href="https://atproto.com"
                target="_blank"
                rel="noopener noreferrer"
                className="text-ink-2 hover:text-accent underline decoration-line-strong underline-offset-2"
              >
                AT Protocol
              </a>{" "}
              format. Other apps can read it, and you can leave with it.
            </div>
          </div>
          <div className="border border-line rounded bg-surface p-4 sm:p-5">
            <div className="text-[0.85rem] font-semibold text-ink mb-1">640k titles</div>
            <div className="text-[0.8rem] text-ink-2 leading-relaxed">
              From Wikidata, updated three times a day.
            </div>
          </div>
          <div className="border border-line rounded bg-surface p-4 sm:p-5">
            <div className="text-[0.85rem] font-semibold text-ink mb-1">Free and open source</div>
            <div className="text-[0.8rem] text-ink-2 leading-relaxed">
              No ad networks, no tracking. Tracking your titles stays free.
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function CarouselSection() {
  const { data: samples } = useQuery(homepageSampleOptions());
  if (!samples || samples.length === 0) return null;

  return (
    <section className="pt-4 sm:pt-6 pb-4 sm:pb-6 overflow-hidden">
      <div className="flex items-center justify-between mb-3 max-w-[1100px] mx-auto px-6">
        <div className="text-[0.75rem] text-ink-3 uppercase tracking-wider">Popular</div>
        <Link to="/search" className="text-[0.7rem] text-accent no-underline">
          Search all →
        </Link>
      </div>
      <div className="flex gap-3 overflow-x-auto pb-1">
        {samples.map((item, index) => (
          <WorkCard key={item.id} item={item} index={index} />
        ))}
      </div>
    </section>
  );
}

function LoggedInView() {
  const { entries } = Route.useLoaderData();

  const grouped = useMemo(() => {
    const map = new Map<string, EntryRow[]>();
    for (const status of STATUS_ORDER) {
      const items = entries
        .filter((e) => e.status === status)
        .sort((a, b) => {
          const tA = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
          const tB = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
          if (tB !== tA) return tB - tA;
          return (a.mediaType ?? "").localeCompare(b.mediaType ?? "");
        });
      if (items.length > 0) map.set(status, items);
    }
    return map;
  }, [entries]);

  return (
    <div>
      {grouped.size === 0 ? (
        <div className="border border-line rounded p-4 sm:p-5 bg-surface">
          <p className="text-ink-2 text-[0.85rem] leading-relaxed">
            Your catalog is empty. Search for a title to add it.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {STATUS_ORDER.map((status) => {
            const items = grouped.get(status);
            if (!items) return null;
            return <WatchlistSection key={status} status={status} items={items} />;
          })}
        </div>
      )}
    </div>
  );
}

function WatchlistSection({ status, items }: { status: string; items: EntryRow[] }) {
  const s = status as StatusValue;
  const header = (
    <SectionHeader
      label={STATUS_LABELS[s] ?? status}
      color="var(--color-ink-2)"
      count={items.length}
      icon={<StatusIcon status={s} size={12} />}
    />
  );
  // Archived titles are kept but out of the way: the section opens when asked.
  if (s === "archived") {
    return (
      <details>
        <summary className="cursor-pointer list-none">{header}</summary>
        <WatchlistList items={items} />
      </details>
    );
  }
  return (
    <div>
      {header}
      {/* Done titles are shown as covers; the rest as rows. */}
      {s === "done" ? <WatchlistGrid items={items} /> : <WatchlistList items={items} />}
    </div>
  );
}

/** Cover grid for the done section */
function WatchlistGrid({ items }: { items: EntryRow[] }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-2">
      {items.map((item, i) => (
        <Link
          key={item.id}
          to="/title/$wikidataId"
          params={{ wikidataId: item.workWikidataId }}
          className="no-underline text-inherit cursor-pointer group"
          onClick={() => SoundEngine.navForward()}
        >
          <div className="w-full aspect-[2/3] rounded overflow-hidden relative">
            <div className="w-full h-full group-hover:scale-[1.03]">
              <CoverThumb
                title={item.workTitle ?? "?"}
                mediaType={
                  item.mediaType
                    ? displayMediaType(item.mediaType, item.animationOrigin)
                    : undefined
                }
                year={item.startYear}
                size={200}
                posterUrl={item.posterUrl ?? undefined}
                loading="eager"
              />
            </div>
          </div>
          <div className="mt-1 text-xs font-medium text-ink truncate group-hover:text-accent">
            {item.isFavorite && (
              <Star size={10} weight="fill" className="text-accent mr-0.5 inline-block" />
            )}
            {item.workTitle ?? item.workWikidataId}
            {/* TODO: replace with dismissible notification (track WHAT changed; persist dismissal in browser state)
            {hasWorkUpdate(item) && (
              <span
                className="inline-block w-1.5 h-1.5 rounded-full bg-accent ml-1 align-middle"
                role="img"
                aria-label="details changed since you last edited"
                title="details changed since you last edited"
              />
            )}
            */}
          </div>
          <div className="mt-0.5 flex items-center gap-1">
            <StampBadge
              type={displayMediaType(item.mediaType ?? "", item.animationOrigin)}
              index={i}
            />
          </div>
          {item.rating != null && (
            <div
              className="text-[0.65rem] tabular-nums mt-0.5"
              style={{ color: ratingColor(item.rating) ?? "var(--color-accent)" }}
            >
              {item.rating}/100
            </div>
          )}
          <div className="text-[0.65rem] text-ink-3 mt-0.5">
            {topTag(item)}
            {topTag(item) && " · "}
            <RelativeDay date={item.updatedAt} />
          </div>
        </Link>
      ))}
    </div>
  );
}

function WatchlistListItem({ item, index }: { item: EntryRow; index: number }) {
  const pos = episodePosition(item);
  const replay = replayCountLabel(item.replayCount);
  const tag = topTag(item);
  const typeColor =
    STAMP_COLORS[displayMediaType(item.mediaType ?? "", item.animationOrigin)] ??
    "var(--color-accent)";

  return (
    <Link
      key={item.id}
      to="/title/$wikidataId"
      params={{ wikidataId: item.workWikidataId }}
      className="flex items-center gap-3 px-3 sm:px-6 py-3 sm:py-2.5 no-underline text-inherit relative group hover:bg-surface hover:translate-x-[3px]"
      onClick={() => SoundEngine.navForward()}
      onMouseEnter={() => SoundEngine.tick()}
      style={
        {
          "--line-color": typeColor,
        } as React.CSSProperties
      }
    >
      <div className="absolute left-0 top-[15%] bottom-[15%] w-[2.5px] rounded-r-sm bg-transparent group-hover:bg-[var(--line-color)] group-hover:shadow-[0_0_8px_var(--line-color)]" />
      <StampBadge
        type={displayMediaType(item.mediaType ?? "", item.animationOrigin)}
        index={index}
      />
      <span className="text-[0.85rem] text-ink truncate flex-1 font-medium">
        {item.isFavorite && (
          <Star size={11} weight="fill" className="text-accent mr-1 inline-block" />
        )}
        {item.workTitle ?? item.workWikidataId}
        {/* TODO: replace with dismissible notification (track WHAT changed; persist dismissal in browser state)
        {hasWorkUpdate(item) && (
          <span
            className="inline-block w-1.5 h-1.5 rounded-full bg-accent ml-1.5 align-middle"
            role="img"
            aria-label="details changed since you last edited"
            title="details changed since you last edited"
          />
        )}
        */}
      </span>
      {pos && <span className="text-[0.65rem] text-ink-3 tabular-nums shrink-0">{pos}</span>}
      {tag && <span className="text-[0.65rem] text-ink-3 shrink-0">{tag}</span>}
      {replay && <span className="text-[0.65rem] text-ink-3 shrink-0">{replay}</span>}
      <span className="text-[0.65rem] text-ink-3 tabular-nums shrink-0" title="Last updated">
        <RelativeDay date={item.updatedAt} />
      </span>
      {item.rating != null && (
        <span
          className="text-[0.75rem] tabular-nums shrink-0"
          style={{ color: ratingColor(item.rating) ?? "var(--color-accent)" }}
        >
          {item.rating}/100
        </span>
      )}
    </Link>
  );
}

/** List rows for the started, planned and archived sections */
function WatchlistList({ items }: { items: EntryRow[] }) {
  return (
    <div className="border border-line rounded bg-surface divide-y divide-line overflow-hidden">
      {items.map((item, i) => (
        <WatchlistListItem key={item.id} item={item} index={i} />
      ))}
    </div>
  );
}
