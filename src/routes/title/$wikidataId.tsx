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
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "~/components/Button";
import { LinkButton } from "~/components/LinkButton";
import { PageScroll } from "~/components/PageScroll";
import { SectionHeading } from "~/components/SectionHeading";
import { Spinner } from "~/components/Spinner";
import { entryOptions, trackedIdsOptions } from "~/features/entries/entries.queries";
import {
  countWatchedEpisodes,
  currentRunWatched,
  flattenForSave,
  nextEpisode,
  normalizeRuns,
  type RunWatchedEpisodes,
  todayISO,
  type WatchedEpisodes,
} from "~/features/entries/entries.tracking";
import { CoverThumb } from "~/features/works/components/CoverThumb";
import { KindWord } from "~/features/works/components/KindWord";
import { More } from "~/features/works/components/More";
import { RelatedSections } from "~/features/works/components/RelatedWorks";
import type { EntityRole } from "~/features/works/works.entities";
import { displayMediaType, mediaTypeLabel } from "~/features/works/works.format";
import type { getWork } from "~/features/works/works.functions";
import { getRandomWorkId } from "~/features/works/works.functions";
import { workOptions } from "~/features/works/works.queries";
import { useHotkey } from "~/lib/hotkeys/use-hotkey";
import { prefetchImage } from "~/lib/image-prefetch";
import { ogTags, pageTitle } from "~/lib/og";
import { SoundEngine } from "~/lib/sound";
import { EpisodeTracker } from "./-episodes";
import { TrackingPanel } from "./-tracking";

const rootRoute = getRouteApi("__root__");

type Work = NonNullable<Awaited<ReturnType<typeof getWork>>>;

export const Route = createFileRoute("/title/$wikidataId")({
  loader: async ({ params, context }) => {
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

    if (!work) throw new Error("Title not found");
    return { work };
  },
  pendingComponent: WorkSkeleton,
  head: ({ loaderData }) => {
    const work = loaderData?.work;
    const title = work?.title ?? "Title";

    // The year tells a remake from the original, as film sites do.
    const tab = pageTitle(work?.startYear ? `${title} (${work.startYear})` : title);
    let description = work?.description ?? "";
    let ogType = "website";

    if (work && !description) {
      const parts: string[] = [];
      if (work.startYear) parts.push(String(work.startYear));
      parts.push(mediaTypeLabel(work.mediaType));
      if (work.genres.length > 0) parts.push(work.genres.map((g) => g.name).join(", "));
      description = `${parts.join(" \u00b7 ")} \u2014 Track on donguri`;
    }
    if (work?.mediaType === "movie") ogType = "video.movie";
    else if (work?.mediaType === "tv_series") ogType = "video.tv_show";

    return {
      meta: [
        { title: tab },
        { name: "description", content: description },
        ...ogTags({
          title: tab,
          description,
          path: work ? `/title/${work.wikidataId}` : "/search",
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
  const { work } = Route.useLoaderData();
  return <WorkPage wikidataId={work.wikidataId} />;
}

/** The opening of the Wikipedia article, with the link and license notice its license asks for. */
function Lead({ text, article }: { text: string; article: string }) {
  return (
    <p className="title-lead">
      {text}{" "}
      <a
        href={`https://en.wikipedia.org/wiki/${encodeURIComponent(article.replaceAll(" ", "_"))}`}
        target="_blank"
        rel="noopener noreferrer"
        title="Text from Wikipedia, under the CC BY-SA 4.0 license"
        className="text-meta whitespace-nowrap"
      >
        Wikipedia, CC BY-SA
      </a>
    </p>
  );
}

/**
 * Beside the title: shuffle, and "back" once this title was reached from another one (a shuffle
 * or a related title).
 */
function TitleActions() {
  const back = useNavBack();
  const shuffle = useShuffleNav();
  const cameFromTitle = useRouterState({ select: (state) => state.location.state.back === true });
  return (
    <div className="flex flex-none gap-1.5">
      {/* History state only exists in the browser, so the server never draws this one. */}
      <ClientOnly>
        {cameFromTitle && (
          <Button icon size="small" title="Back to the previous title" onClick={back}>
            <ArrowLeft size={14} />
          </Button>
        )}
      </ClientOnly>
      <Button icon size="small" title="Random title" onClick={shuffle}>
        <Shuffle size={14} />
      </Button>
    </div>
  );
}

function WorkSkeleton() {
  return (
    <PageScroll>
      <div className="page py-16 flex justify-center">
        <Spinner />
      </div>
    </PageScroll>
  );
}

/** What each kind of link from a work is called on its page. */
const ENTITY_LABELS: Record<EntityRole, string> = {
  director: "Director",
  creator: "Creator",
  composer: "Music",
  developer: "Developer",
  publisher: "Publisher",
  company: "Studio",
  broadcaster: "Network",
  subject: "About",
  location: "Set in",
};

/** Long lists few readers want at a glance: shown once asked for. */
const DETAIL_ROLES: ReadonlySet<EntityRole> = new Set(["subject", "location"]);

type Fact = { text: string; more?: string[]; hint?: string };

function buildExternalLinks(data: Work): { label: string; url: string }[] {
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

function buildMetaParts(data: Work): Fact[] {
  const parts: Fact[] = [];
  if (data.startYear) {
    parts.push({
      text:
        data.endYear && data.endYear !== data.startYear
          ? `${data.startYear}\u2013${data.endYear}`
          : String(data.startYear),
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
    <section className="mt-6">
      <SectionHeading>Activity</SectionHeading>
      <ul className="m-0 p-0 list-none text-cell">
        {visible.map((item) => (
          <li
            key={`${item.label}-${item.date}`}
            className="flex justify-between gap-2 py-1 border-b border-line text-ink-2"
          >
            {item.label}
            <span className="text-meta text-ink-3 tabular-nums whitespace-nowrap">{item.date}</span>
          </li>
        ))}
      </ul>
    </section>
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
      if (!localStatus) setLocalStatus("started");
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
    if (localStatus === "started" && totalEps > 0) {
      if (countWatchedEpisodes(currentRunWatchedEps) >= totalEps) {
        setLocalStatus("done");
      }
    }
  }, [localStatus, currentRunWatchedEps, totalEps]);

  const next = useMemo(
    () => (hasSeasons ? nextEpisode(data.seasons, currentRunWatchedEps) : null),
    [hasSeasons, data.seasons, currentRunWatchedEps],
  );
  const logNext = () => {
    if (!next) return;
    const season = String(next.season);
    SoundEngine.stamp();
    handleWatchedEpisodesChange({
      ...currentRunWatchedEps,
      [season]: { ...currentRunWatchedEps[season], [String(next.episode)]: todayISO() },
    });
  };
  const progress =
    totalEps > 0
      ? {
          label: next ? `Season ${next.season}, episode ${next.episode}` : "All watched",
          watched: countWatchedEpisodes(currentRunWatchedEps),
          total: totalEps,
          onLogNext: next ? logNext : undefined,
        }
      : undefined;

  const mediaDisplayType = displayMediaType(data.mediaType, data.animationOrigin);
  const externalLinks = useMemo(() => buildExternalLinks(data), [data]);
  const metaParts = useMemo(() => buildMetaParts(data), [data]);
  const [showDetails, setShowDetails] = useState(false);
  const hasDetails = data.entities.some((group) => DETAIL_ROLES.has(group.role));
  const entities = showDetails
    ? data.entities
    : data.entities.filter((group) => !DETAIL_ROLES.has(group.role));
  const names = (items: { name: string }[]) => items.map((item) => item.name).join(", ");
  // What the title is, in a line: its genres, after Wikidata's own description when there is
  // no opening from Wikipedia to say the same at length.
  const about = [data.summary ? null : data.description, names(data.genres)]
    .filter(Boolean)
    .join(". ");

  return (
    <PageScroll>
      <div className="page title-page">
        <aside className="infobox">
          <b className="cap">{data.title}</b>
          <div className="title-poster aspect-[2/3]">
            <CoverThumb
              title={data.title}
              year={data.startYear}
              mediaType={mediaDisplayType}
              posterUrl={data.posterUrl ?? undefined}
              size={160}
              loading="eager"
            />
          </div>
          <div className="title-about">
            <SectionHeading>About</SectionHeading>
            <dl className="facts">
              {entities.map((group) => (
                <div key={group.role}>
                  <dt>{ENTITY_LABELS[group.role]}</dt>
                  <dd>{names(group.items)}</dd>
                </div>
              ))}
              {data.platforms.length > 0 && (
                <div>
                  <dt>Platforms</dt>
                  <dd>{names(data.platforms)}</dd>
                </div>
              )}
              {data.tags.length > 0 && (
                <div>
                  <dt>Tags</dt>
                  <dd>{names(data.tags)}</dd>
                </div>
              )}
            </dl>
            {hasDetails && (
              <button
                type="button"
                className="linklike text-meta mt-1"
                onClick={() => setShowDetails(!showDetails)}
              >
                {showDetails ? "Fewer facts" : "More facts"}
              </button>
            )}
            <p className="src">
              <span className="font-mono text-[11.5px]">{data.wikidataId}</span>
              {externalLinks.map((link) => (
                <a key={link.label} href={link.url} target="_blank" rel="noopener noreferrer">
                  {link.label}
                </a>
              ))}
            </p>
          </div>
        </aside>

        <header className="title-head">
          <div className="flex items-start justify-between gap-3">
            <h1 className="m-0 font-serif text-[24px] leading-[28px] font-medium sm:text-title">
              {data.title}
            </h1>
            <TitleActions />
          </div>
          {data.originalTitle && <p className="m-0 text-ink-2">{data.originalTitle}</p>}
          <p className="meta m-0 mt-0.5">
            <KindWord type={mediaDisplayType} />
            {metaParts.map((part) => (
              <span key={part.text} title={part.hint}>
                {" \u00b7 "}
                {part.text}
                {part.more && <More names={part.more} className="ml-1" />}
              </span>
            ))}
          </p>
          {about && <p className="m-0 mt-1">{about}</p>}
        </header>
        {data.summary && <Lead {...data.summary} />}

        <div className="title-body">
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
              progress={progress}
            >
              {isTv && (
                <section className="mt-4">
                  {hasSeasons ? (
                    <EpisodeTracker
                      seasons={data.seasons}
                      watchedEpisodes={currentRunWatchedEps}
                      onWatchedChange={handleWatchedEpisodesChange}
                    />
                  ) : (
                    <>
                      <SectionHeading>Episodes</SectionHeading>
                      <p className="meta m-0 py-2">No episode list yet.</p>
                    </>
                  )}
                </section>
              )}
            </TrackingPanel>
          )}

          {auth && localStatus && (
            <ActivityTimeline
              entry={entryQuery.data ?? {}}
              watchedEpisodes={currentRunWatchedEps}
              seasons={hasSeasons ? data.seasons : undefined}
            />
          )}

          <RelatedSections
            related={data.related}
            currentId={data.wikidataId}
            tracked={trackedIds}
          />

          {!auth && (
            <p className="m-0 py-2 border-y border-line-strong">
              <LinkButton
                to="/login"
                variant="primary"
                size="small"
                onClick={() => SoundEngine.click()}
                className="mr-2"
              >
                Sign in
              </LinkButton>
              to track and rate this title.
            </p>
          )}
        </div>
      </div>
    </PageScroll>
  );
}
