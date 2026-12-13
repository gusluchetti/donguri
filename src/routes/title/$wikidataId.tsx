import { ArrowLeft, Shuffle } from "@phosphor-icons/react";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import {
  ClientOnly,
  createFileRoute,
  getRouteApi,
  redirect,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { IconButton } from "~/components/IconButton";
import { InfoCard } from "~/components/InfoCard";
import { LinkButton } from "~/components/LinkButton";
import { Spinner } from "~/components/Spinner";
import { entryOptions, trackedIdsOptions } from "~/features/entries/entries.queries";
import {
  countWatchedEpisodes,
  currentRunWatched,
  flattenForSave,
  normalizeRuns,
  type RunWatchedEpisodes,
  type WatchedEpisodes,
} from "~/features/entries/entries.tracking";
import { Chips, More } from "~/features/works/components/Chips";
import { CoverThumb } from "~/features/works/components/CoverThumb";
import { RelatedSections } from "~/features/works/components/RelatedWorks";
import { StampBadge } from "~/features/works/components/StampBadge";
import type { EntityRole } from "~/features/works/works.entities";
import { displayMediaType, mediaTypeLabel } from "~/features/works/works.format";
import type { getWork } from "~/features/works/works.functions";
import { getRandomWorkId } from "~/features/works/works.functions";
import { workOptions } from "~/features/works/works.queries";
import { cn } from "~/lib/cn";
import { useHotkey } from "~/lib/hotkeys/use-hotkey";
import { prefetchImage } from "~/lib/image-prefetch";
import { ogTags, pageTitle } from "~/lib/og";
import { SoundEngine } from "~/lib/sound";
import { EpisodeTracker } from "./-episodes";
import { TrackingPanel } from "./-tracking";

const rootRoute = getRouteApi("__root__");

type FullLoaderData = {
  kind: "full";
  work: NonNullable<Awaited<ReturnType<typeof getWork>>>;
};

type StubLoaderData = {
  kind: "stub";
  stub: {
    wikidataId: string;
    title: string;
    mediaType: string | null;
    animationOrigin?: string | null;
  };
};

type LoaderData = FullLoaderData | StubLoaderData;

export const Route = createFileRoute("/title/$wikidataId")({
  loader: async ({ params, context }): Promise<LoaderData> => {
    if (context.auth) {
      context.queryClient.ensureQueryData(trackedIdsOptions()).then(
        () => {
          context.queryClient.prefetchQuery(entryOptions(params.wikidataId));
        },
        () => {},
      );
    }

    const work = await context.queryClient.ensureQueryData(workOptions(params.wikidataId));

    // A title merged into another on Wikidata comes back under the surviving id.
    if (work && work.wikidataId !== params.wikidataId) {
      throw redirect({
        to: "/title/$wikidataId",
        params: { wikidataId: work.wikidataId },
        replace: true,
      });
    }

    if (work?.posterUrl) {
      prefetchImage(work.posterUrl);
    }

    if (work) {
      return { kind: "full", work };
    }

    throw new Error("Title not found");
  },
  pendingComponent: WorkSkeleton,
  head: ({ loaderData }) => {
    const title =
      loaderData?.kind === "full"
        ? loaderData.work.title
        : loaderData?.kind === "stub"
          ? loaderData.stub.title
          : "WorkView";

    // The year tells a remake from the original, as film sites do.
    const year = loaderData?.kind === "full" ? loaderData.work.startYear : null;
    const tab = pageTitle(year ? `${title} (${year})` : title);
    let description = "";
    let ogType = "website";
    let wikidataId = "";

    if (loaderData?.kind === "full") {
      const m = loaderData.work;
      wikidataId = m.wikidataId;
      description = m.description ?? "";

      if (!description) {
        const parts: string[] = [];
        if (m.startYear) parts.push(String(m.startYear));
        parts.push(mediaTypeLabel(m.mediaType));
        if (m.genres?.length > 0)
          parts.push(m.genres.map((g: { name: string }) => g.name).join(", "));
        description = `${parts.join(" \u00b7 ")} \u2014 Track on donguri`;
      }

      if (m.mediaType === "movie") ogType = "video.movie";
      else if (m.mediaType === "tv_series") ogType = "video.tv_show";
    } else if (loaderData?.kind === "stub") {
      wikidataId = loaderData.stub.wikidataId;
      description = "Track on donguri";
    }

    return {
      meta: [
        { title: tab },
        { name: "description", content: description },
        ...ogTags({
          title: tab,
          description,
          path: wikidataId ? `/title/${wikidataId}` : "/search",
          type: ogType,
        }),
      ],
    };
  },
  component: WorkRoute,
});

function useNavBack() {
  return useCallback(() => {
    SoundEngine.navBack();
    window.history.back();
  }, []);
}

function useShuffleNav() {
  const navigate = useNavigate();
  return useCallback(async () => {
    SoundEngine.dice();
    const id = await getRandomWorkId();
    if (id) {
      navigate({ to: "/title/$wikidataId", params: { wikidataId: id }, state: { back: true } });
    }
  }, [navigate]);
}

function WorkRoute() {
  const loaderData = Route.useLoaderData();
  if (loaderData.kind === "stub") return <WorkStubPage stub={loaderData.stub} />;
  return <WorkPage wikidataId={loaderData.work.wikidataId} />;
}

const INFO_CARD_CLASS = "rounded border border-dg-border-subtle bg-dg-surface mb-g3 sm:mb-g4";
const INFO_CARD_PAD = "clamp(8px, 2%, 16px)";

// Same size as the shuffle button on the search page; the card pins them to its corner.
const ACTION_CLASS = "rounded! -ml-px";

/**
 * The opening of the Wikipedia article, with the link and license notice its license asks for.
 * In the card's column on a wide screen it is one justified block, cut with an ellipsis at the
 * number of lines that fit beside the poster, so it never makes the card taller.
 */
function Summary({ text, article }: { text: string; article: string }) {
  const source = (
    <a
      href={`https://en.wikipedia.org/wiki/${encodeURIComponent(article.replaceAll(" ", "_"))}`}
      target="_blank"
      rel="noopener noreferrer"
      title="Text from Wikipedia, under the CC BY-SA 4.0 license"
      className="text-xs font-mono text-dg-text-tertiary hover:text-dg-accent no-underline whitespace-nowrap"
    >
      wikipedia, cc by-sa {"\u2197"}
    </a>
  );
  return (
    <div className="text-[0.8rem] text-dg-text-secondary font-body leading-relaxed">
      <p className="m-0 lg:text-justify lg:hyphens-auto lg:line-clamp-14">
        {text} <span className="lg:hidden">{source}</span>
      </p>
      <div className="hidden lg:block text-right">{source}</div>
    </div>
  );
}

/**
 * Top right of the title card: shuffle, and "back" once this title was reached from another
 * one (a shuffle or a related title). Search is in the navigation, so it is not repeated here.
 */
function TitleActions() {
  const back = useNavBack();
  const shuffle = useShuffleNav();
  const cameFromTitle = useRouterState({ select: (state) => state.location.state.back === true });
  return (
    <>
      {/* History state only exists in the browser, so the server never draws this one. */}
      <ClientOnly>
        {cameFromTitle && (
          <IconButton title="Back to the previous title" onClick={back} className={ACTION_CLASS}>
            <ArrowLeft size={17} weight="bold" />
          </IconButton>
        )}
      </ClientOnly>
      <IconButton title="Random title" onClick={shuffle} className={ACTION_CLASS}>
        <Shuffle size={17} weight="bold" />
      </IconButton>
    </>
  );
}

function WorkSkeleton() {
  return (
    <div className="text-dg-text flex-1 overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable_both-edges]">
      <div className="max-w-[1100px] mx-auto px-g1 sm:px-g3 pt-2 sm:pt-3 pb-g3 sm:pb-g4">
        <InfoCard
          actions={<TitleActions />}
          posterSlot={<div className="w-full h-full bg-dg-elevated" />}
        >
          <div className="flex items-center justify-center h-full">
            <Spinner />
          </div>
        </InfoCard>
      </div>
    </div>
  );
}

function WorkStubPage({
  stub,
}: {
  stub: {
    wikidataId: string;
    title: string;
    mediaType: string | null;
    animationOrigin?: string | null;
  };
}) {
  const { auth } = rootRoute.useRouteContext();
  const displayType = displayMediaType(stub.mediaType ?? "movie", stub.animationOrigin ?? null);

  return (
    <div className="text-dg-text flex-1 overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable_both-edges]">
      <div className="max-w-[1100px] mx-auto px-g1 sm:px-g3 pt-2 sm:pt-3 pb-g3 sm:pb-g4">
        <InfoCard
          actions={<TitleActions />}
          posterSlot={
            <CoverThumb title={stub.title} mediaType={displayType} size={160} loading="eager" />
          }
        >
          {stub.mediaType && (
            <div>
              <StampBadge type={displayType} />
            </div>
          )}
          <h1
            className="font-display font-normal m-0 leading-[1.15] tracking-[-0.03em]"
            style={{ fontSize: "clamp(1.4rem, 4vw, 2.25rem)" }}
          >
            {stub.title}
          </h1>
          <p className="text-[0.8rem] text-dg-text-tertiary m-0">
            This title is not in donguri yet. Its details will appear after the next update from
            Wikidata.
          </p>
          <div className="flex flex-wrap gap-1.5">
            <a
              href={`https://www.wikidata.org/wiki/${stub.wikidataId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-dg-accent/70 no-underline py-1 px-2 border border-dg-accent/15 rounded-sm lowercase"
            >
              Wikidata {"\u2197"}
            </a>
          </div>
        </InfoCard>

        {auth && (
          <TrackingPanel wikidataId={stub.wikidataId} mediaType={stub.mediaType ?? undefined} />
        )}
      </div>
    </div>
  );
}

/** What each kind of link from a work is called on its page. */
const ENTITY_LABELS: Record<EntityRole, string> = {
  director: "director",
  creator: "creator",
  composer: "music",
  developer: "developer",
  publisher: "publisher",
  company: "studio",
  broadcaster: "network",
  subject: "about",
  location: "set in",
};

/** Long lists few readers want at a glance: shown once asked for. */
const DETAIL_ROLES: ReadonlySet<EntityRole> = new Set(["subject", "location"]);

type Fact = { text: string; more?: string[]; bold?: boolean; hint?: string };

function buildExternalLinks(
  data: NonNullable<Awaited<ReturnType<typeof getWork>>>,
): { label: string; url: string }[] {
  const links: { label: string; url: string }[] = [];
  const isAnime = data.animationOrigin === "anime";
  const isGame = data.mediaType === "game";
  const isTv = data.mediaType === "tv_series";

  if (data.imdbId) links.push({ label: "IMDb", url: `https://www.imdb.com/title/${data.imdbId}` });
  if (data.tmdbId && !isGame)
    links.push({ label: "TMDB", url: `https://www.themoviedb.org/${data.tmdbId}` });
  if (data.letterboxdId)
    links.push({ label: "Letterboxd", url: `https://letterboxd.com/film/${data.letterboxdId}/` });
  if (data.rottenTomatoesId)
    links.push({
      label: "Rotten Tomatoes",
      url: `https://www.rottentomatoes.com/${data.rottenTomatoesId}`,
    });
  if (data.malId && isAnime)
    links.push({ label: "MyAnimeList", url: `https://myanimelist.net/anime/${data.malId}` });
  if (data.anilistId && isAnime)
    links.push({ label: "AniList", url: `https://anilist.co/anime/${data.anilistId}` });
  if (data.anidbId && isAnime)
    links.push({ label: "AniDB", url: `https://anidb.net/anime/${data.anidbId}` });
  if (data.annId && isAnime)
    links.push({
      label: "ANN",
      url: `https://www.animenewsnetwork.com/encyclopedia/anime.php?id=${data.annId}`,
    });
  if (data.igdbId && isGame)
    links.push({ label: "IGDB", url: `https://www.igdb.com/games/${data.igdbId}` });
  if (data.hltbId)
    links.push({ label: "HowLongToBeat", url: `https://howlongtobeat.com/game/${data.hltbId}` });
  if (data.tvdbId && isTv) {
    const isNumeric = /^\d+$/.test(data.tvdbId);
    links.push({
      label: "TheTVDB",
      url: isNumeric
        ? `https://thetvdb.com/dereferrer/series/${data.tvdbId}`
        : `https://thetvdb.com/series/${data.tvdbId}`,
    });
  }
  links.push({ label: "Wikidata", url: `https://www.wikidata.org/wiki/${data.wikidataId}` });
  return links;
}

function buildMetaParts(data: NonNullable<Awaited<ReturnType<typeof getWork>>>): Fact[] {
  const parts: Fact[] = [];
  if (data.startYear) {
    parts.push({
      text:
        data.endYear && data.endYear !== data.startYear
          ? `${data.startYear}\u2013${data.endYear}`
          : String(data.startYear),
      bold: true,
      // The full dates, as far as Wikidata knows them, on hover.
      hint: [data.released, data.ended].filter(Boolean).join(" \u2013 ") || undefined,
    });
  }
  if (data.countries.length > 0)
    parts.push({ text: data.countries[0], more: data.countries.slice(1) });
  if (data.runtimeMinutes && data.mediaType === "movie")
    parts.push({ text: `${data.runtimeMinutes} min` });
  if (data.seasonCount) parts.push({ text: `${data.seasonCount} seasons` });
  if (data.episodeCount && data.episodeCount > 1)
    parts.push({ text: `${data.episodeCount} episodes` });
  if (data.ageRatings.length > 0)
    parts.push({ text: data.ageRatings[0], more: data.ageRatings.slice(1) });
  return parts;
}

function buildActivityItems(
  entry: { createdAt?: Date | null; watchedAt?: string | null },
  watchedEpisodes?: WatchedEpisodes | null,
  seasons?: { seasonNumber: number; episodeCount: number | null }[],
): { date: string; label: string }[] {
  const items: { date: string; label: string }[] = [];

  if (watchedEpisodes && seasons) {
    const dateGroups: Record<string, { season: number; eps: number[] }[]> = {};
    for (const [sn, eps] of Object.entries(watchedEpisodes)) {
      for (const [ep, date] of Object.entries(eps)) {
        if (!dateGroups[date]) dateGroups[date] = [];
        let group = dateGroups[date].find((g) => g.season === Number(sn));
        if (!group) {
          group = { season: Number(sn), eps: [] };
          dateGroups[date].push(group);
        }
        group.eps.push(Number(ep));
      }
    }
    for (const [date, groups] of Object.entries(dateGroups)) {
      for (const g of groups) {
        g.eps.sort((a, b) => a - b);
        const epRange =
          g.eps.length === 1
            ? `E${String(g.eps[0]).padStart(2, "0")}`
            : `E${String(g.eps[0]).padStart(2, "0")}\u2013E${String(g.eps[g.eps.length - 1]).padStart(2, "0")}`;
        items.push({
          date,
          label: `Watched S${String(g.season).padStart(2, "0")}${epRange}`,
        });
      }
    }
  }

  if (entry.watchedAt) {
    items.push({ date: entry.watchedAt, label: "Watched" });
  }

  if (entry.createdAt) {
    items.push({
      date: new Date(entry.createdAt).toISOString().slice(0, 10),
      label: "Added",
    });
  }

  items.sort((a, b) => b.date.localeCompare(a.date));
  return items.slice(0, 10);
}

function ActivityTimeline({
  entry,
  watchedEpisodes,
  seasons,
}: {
  entry: { createdAt?: Date | null; watchedAt?: string | null };
  watchedEpisodes?: WatchedEpisodes | null;
  seasons?: { seasonNumber: number; episodeCount: number | null }[];
}) {
  const visible = useMemo(
    () => buildActivityItems(entry, watchedEpisodes, seasons),
    [entry, watchedEpisodes, seasons],
  );

  if (visible.length === 0) return null;

  return (
    <div className={INFO_CARD_CLASS} style={{ padding: INFO_CARD_PAD }}>
      <h3 className="text-[0.7rem] text-dg-text-tertiary uppercase tracking-wider m-0 mb-3">
        Activity
      </h3>
      <div className="space-y-1.5">
        {visible.map((item) => {
          const dotColor = item.label.startsWith("Watched")
            ? "bg-dg-enroute"
            : item.label === "Added to list"
              ? "bg-dg-charted"
              : "bg-dg-stamped";
          return (
            <div
              key={`${item.label}-${item.date}`}
              className="flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2">
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotColor}`} />
                <span className="text-[0.75rem] text-dg-text-secondary">{item.label}</span>
              </div>
              <span className="text-[0.65rem] font-mono text-dg-text-tertiary tabular-nums shrink-0">
                {item.date}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function WorkPage({ wikidataId }: { wikidataId: string }) {
  const { data } = useSuspenseQuery(workOptions(wikidataId));
  if (!data) throw new Error("Title not found");
  const { auth } = rootRoute.useRouteContext();
  const { trackedIds } = rootRoute.useLoaderData();
  const handleBack = useNavBack();

  const [localIsFavorite, setLocalIsFavorite] = useState(false);
  const [localRunsData, setLocalRunsData] = useState<RunWatchedEpisodes>({ runs: [{}] });
  const [localReplayCount, setLocalReplayCount] = useState(0);
  const [localWatchedAt, setLocalWatchedAt] = useState<string | null>(null);
  const [localStatus, setLocalStatus] = useState<string | null>(null);

  const entryQuery = useQuery({
    ...entryOptions(wikidataId),
    enabled: !!auth,
  });

  useHotkey("H", handleBack);
  useHotkey("ArrowLeft", handleBack);
  useHotkey("Backspace", handleBack);
  useHotkey("F", () => setLocalIsFavorite((v) => !v), {
    enabled: !!auth && !!localStatus,
  });

  const isTv = data.mediaType === "tv_series";
  const totalEps =
    isTv && data.seasons && data.seasons.length > 0
      ? data.seasons.reduce(
          (sum: number, s: { episodeCount: number | null }) => sum + (s.episodeCount ?? 0),
          0,
        )
      : 0;
  const hasSeasons = isTv && data.seasons && data.seasons.length > 0;

  const currentRunIndex = localReplayCount;
  const currentRunWatchedEps = useMemo(
    () => currentRunWatched(localRunsData, currentRunIndex),
    [localRunsData, currentRunIndex],
  );
  const flattenedForSave = useMemo(() => flattenForSave(localRunsData), [localRunsData]);

  const handleWatchedEpisodesChange = useCallback(
    (newWatched: WatchedEpisodes) => {
      setLocalRunsData((prev) => {
        const runs = [...prev.runs];
        while (runs.length <= currentRunIndex) runs.push({});
        runs[currentRunIndex] = newWatched;
        return { runs };
      });
      if (!localStatus) setLocalStatus("in_progress");
    },
    [localStatus, currentRunIndex],
  );

  const handleRewatch = useCallback(() => {
    setLocalRunsData((prev) => {
      const runs = [...prev.runs];
      runs.push({});
      return { runs };
    });
  }, []);

  const handleWatchedEpisodesSet = useCallback(
    (w: WatchedEpisodes) => setLocalRunsData(normalizeRuns(w)),
    [],
  );

  useEffect(() => {
    if (localStatus === "in_progress" && totalEps > 0) {
      if (countWatchedEpisodes(currentRunWatchedEps) >= totalEps) {
        setLocalStatus("completed");
      }
    }
  }, [localStatus, currentRunWatchedEps, totalEps]);

  const mediaDisplayType = displayMediaType(data.mediaType, data.animationOrigin);
  const externalLinks = useMemo(() => buildExternalLinks(data), [data]);
  const metaParts = useMemo(() => buildMetaParts(data), [data]);
  const [showDetails, setShowDetails] = useState(false);
  const hasDetails = data.entities.some((group) => DETAIL_ROLES.has(group.role));
  const entities = showDetails
    ? data.entities
    : data.entities.filter((group) => !DETAIL_ROLES.has(group.role));

  // Beside the facts on a wide screen, among them on a narrow one.
  const summary = data.summary && <Summary {...data.summary} />;

  return (
    <div className="text-dg-text flex-1 overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable_both-edges]">
      <div className="max-w-[1100px] mx-auto px-g1 sm:px-g3 pt-2 sm:pt-3 pb-g3 sm:pb-g4">
        <InfoCard
          actions={<TitleActions />}
          aside={summary}
          posterSlot={
            <CoverThumb
              title={data.title}
              year={data.startYear}
              mediaType={mediaDisplayType}
              posterUrl={data.posterUrl ?? undefined}
              size={160}
              loading="eager"
            />
          }
        >
          <StampBadge type={mediaDisplayType} />
          <h1
            className="font-display font-normal m-0 leading-[1.15] tracking-[-0.03em]"
            style={{ fontSize: "clamp(1.4rem, 4vw, 2.25rem)" }}
          >
            {data.title}
          </h1>
          {data.originalTitle && (
            <p className="text-[0.85rem] text-dg-text-secondary font-body m-0">
              {data.originalTitle}
            </p>
          )}
          {metaParts.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.9rem] text-dg-text-tertiary font-mono">
              {metaParts.map((part, i) => (
                <span
                  key={part.text}
                  title={part.hint}
                  className={cn(
                    "flex items-center gap-2",
                    part.bold && "font-bold text-dg-text-secondary",
                  )}
                >
                  {i > 0 && (
                    <span className="hidden sm:inline" aria-hidden>
                      &middot;
                    </span>
                  )}
                  {part.text}
                  {part.more && <More names={part.more} />}
                </span>
              ))}
            </div>
          )}
          {data.platforms.length > 0 && <Chips items={data.platforms} max={1} />}
          {data.genres.length > 0 && <Chips items={data.genres} />}
          {data.tags.length > 0 && <Chips items={data.tags} quiet />}
          {summary && <div className="lg:hidden">{summary}</div>}
          {entities.length > 0 && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 m-0 text-xs font-mono">
              {entities.map((group) => (
                <Fragment key={group.role}>
                  <dt className="text-dg-text-tertiary">{ENTITY_LABELS[group.role]}</dt>
                  <dd className="m-0 text-dg-text-secondary">
                    {group.items.map((item) => item.name).join(", ")}
                  </dd>
                </Fragment>
              ))}
            </dl>
          )}
          {hasDetails && (
            <button
              type="button"
              onClick={() => setShowDetails(!showDetails)}
              className="self-start p-0 bg-transparent border-0 cursor-pointer text-xs font-mono text-dg-text-tertiary hover:text-dg-accent"
            >
              {showDetails ? "less" : "more"}
            </button>
          )}
          <div className="flex flex-wrap gap-1.5 sm:mt-auto">
            {externalLinks.map((link) => (
              <a
                key={link.label}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-mono text-dg-accent/70 no-underline py-1 px-2 border border-dg-accent/15 rounded-sm lowercase"
              >
                {link.label} {"\u2197"}
              </a>
            ))}
          </div>
        </InfoCard>

        {auth && (
          <TrackingPanel
            wikidataId={data.wikidataId}
            mediaType={data.mediaType}
            statusState={{ value: localStatus, set: setLocalStatus }}
            favoriteState={{ value: localIsFavorite, set: setLocalIsFavorite }}
            replayCountState={{ value: localReplayCount, set: setLocalReplayCount }}
            watchedEpisodesState={{
              value: flattenedForSave as WatchedEpisodes,
              set: handleWatchedEpisodesSet,
            }}
            watchedAtState={{ value: localWatchedAt, set: setLocalWatchedAt }}
            onRewatch={handleRewatch}
            isMovie={data.mediaType === "movie"}
            totalEpisodes={totalEps}
            seasons={hasSeasons ? data.seasons : []}
          >
            {hasSeasons && data.seasons ? (
              <EpisodeTracker
                seasons={data.seasons}
                watchedEpisodes={currentRunWatchedEps}
                onWatchedChange={handleWatchedEpisodesChange}
              />
            ) : isTv ? (
              <div className="text-[0.7rem] text-dg-text-tertiary font-body py-2">
                no episode list yet
              </div>
            ) : null}
          </TrackingPanel>
        )}

        {auth && localStatus && (
          <ActivityTimeline
            entry={entryQuery.data ?? {}}
            watchedEpisodes={currentRunWatchedEps}
            seasons={hasSeasons ? data.seasons : undefined}
          />
        )}

        <RelatedSections related={data.related} currentId={data.wikidataId} tracked={trackedIds} />

        {!auth && (
          <div
            className="rounded mb-g3 sm:mb-g4 px-g2 sm:px-g3 py-g2 sm:py-g3"
            style={{
              background: "var(--color-dg-accent-soft)",
              border: "1px solid color-mix(in srgb, var(--color-dg-accent) 20%, transparent)",
            }}
          >
            <p className="text-[0.85rem] sm:text-[0.9rem] text-dg-text-secondary m-0">
              <LinkButton
                to="/login"
                variant="primary"
                size="compact"
                onClick={() => SoundEngine.click()}
                className="mr-1.5"
              >
                Sign in
              </LinkButton>{" "}
              to track and rate this title.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
