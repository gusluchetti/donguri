import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, getRouteApi, notFound, redirect } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo } from "react";
import { LinkButton } from "~/components/LinkButton";
import { PageScroll } from "~/components/PageScroll";
import { SectionHeading } from "~/components/SectionHeading";
import { Spinner } from "~/components/Spinner";
import { type EntryView, markMySeen } from "~/features/entries/entries.functions";
import { entryOptions, trackedIdsOptions } from "~/features/entries/entries.queries";
import type { Time, WatchedEpisodes } from "~/features/entries/entries.tracking";
import { CoverThumb } from "~/features/works/components/CoverThumb";
import { Facts } from "~/features/works/components/Facts";
import { KindWord } from "~/features/works/components/KindWord";
import { More } from "~/features/works/components/More";
import { RelatedSections } from "~/features/works/components/RelatedWorks";
import {
  displayMediaType,
  genrePair,
  mediaTypeLabel,
  subkindLabel,
} from "~/features/works/works.format";
import type { FullWork } from "~/features/works/works.functions";
import { workOptions } from "~/features/works/works.queries";
import { useHotkey } from "~/lib/hotkeys/use-hotkey";
import { prefetchImage } from "~/lib/image-prefetch";
import { ogTags, pageTitle } from "~/lib/og";
import { libraryChanged } from "~/lib/query";
import { m } from "~/paraglide/messages";
import { Seasons } from "./-episodes";
import { useTitleLog } from "./-log";
import { NoteSection } from "./-note";
import { Times } from "./-times";
import { TrackingPanel } from "./-tracking";

const rootRoute = getRouteApi("__root__");

type Work = FullWork;

export const Route = createFileRoute("/title/$wikidataId")({
  loader: async ({ params, context }) => {
    // The log is part of the page. This person's entry is asked for beside the title, so the
    // page is drawn once and whole: nothing under the title arrives late and moves the rest.
    // A title not in their catalog has none to ask for. Without an answer (the request failed)
    // the log band asks again for itself.
    const { queryClient } = context;
    const [work, entry] = await Promise.all([
      queryClient.ensureQueryData(workOptions(params.wikidataId)),
      context.auth
        ? queryClient
            .fetchQuery(trackedIdsOptions())
            .then((tracked) =>
              tracked[params.wikidataId]
                ? queryClient.fetchQuery(entryOptions(params.wikidataId))
                : null,
            )
            .catch(() => undefined)
        : undefined,
    ]);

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

    // Not an error: the page says so and answers 404, as a collection's does.
    if (!work) throw notFound();
    return { work, entry };
  },
  pendingComponent: WorkSkeleton,
  head: ({ loaderData }) => {
    const work = loaderData?.work;
    const title = work?.title ?? m.title();

    // The year tells a remake from the original, as film sites do.
    const tab = pageTitle(work?.startYear ? `${title} (${work.startYear})` : title);
    let description = work?.description ?? "";
    let ogType = "website";

    if (work && !description) {
      const parts: string[] = [];
      if (work.startYear) parts.push(String(work.startYear));
      parts.push(mediaTypeLabel(work.mediaType));
      if (work.genres.length > 0) parts.push(work.genres.map((g) => g.name).join(", "));
      description = m.track_on({ facts: parts.join(" \u00b7 ") });
    }
    if (work?.mediaType === "movie") ogType = "video.movie";
    else if (work?.mediaType === "tv_series") ogType = "video.tv_show";
    else if (work?.mediaType === "book") ogType = "book";
    else if (work?.mediaType === "album") ogType = "music.album";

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
    window.history.back();
  }, []);
}

function WorkRoute() {
  const { work, entry } = Route.useLoaderData();
  // One page per title. Going from one title straight to another (Shuffle, a related title)
  // starts the page again, so the log on screen is never the last title's, and what was unsaved
  // there is saved to the title it was made on.
  return <WorkPage key={work.wikidataId} wikidataId={work.wikidataId} entry={entry} />;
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
        title={m.text_from_wikipedia_under_the_cc()}
        className="text-meta whitespace-nowrap"
      >
        Wikipedia, CC BY-SA
      </a>
    </p>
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
  links.push(...data.links);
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
    parts.push({ text: m.minutes({ n: data.runtimeMinutes }) });
  const subkind = subkindLabel(data.subkind);
  if (subkind) parts.push({ text: subkind });
  if (data.volumeCount && data.volumeCount > 1)
    parts.push({ text: m.n_volumes({ n: data.volumeCount }) });
  if (data.seasonCount) parts.push({ text: m.n_seasons({ count: data.seasonCount }) });
  // A podcast's feed knows its episodes better than Wikidata's count does.
  const fromFeed = data.seasons.find((season) => season.dataSource === "feed")?.episodeCount;
  const episodes = fromFeed ?? data.episodeCount;
  if (episodes && episodes > 1) parts.push({ text: m.n_episodes({ n: episodes }) });
  if (data.ageRatings.length > 0)
    parts.push({ text: data.ageRatings[0], more: data.ageRatings.slice(1) });
  return parts;
}

const two = (n: number) => String(n).padStart(2, "0");

/** "Watched S01E02–E05": the episodes of one season watched on one day. A podcast's are heard. */
function episodesLabel(season: number, episodes: number[], mediaType?: string): string {
  const first = Math.min(...episodes);
  const last = Math.max(...episodes);
  const several = first !== last;
  if (mediaType === "podcast") {
    return several ? m.heard_episodes({ first, last }) : m.heard_episode({ n: first });
  }
  return m.watched_code({
    code: `S${two(season)}E${two(first)}${several ? `\u2013E${two(last)}` : ""}`,
  });
}

type Activity = { date: string; label: string };

/** What was watched, a line for each day and season. */
function episodeActivity(episodes: WatchedEpisodes, mediaType?: string): Activity[] {
  const groups = new Map<string, { date: string; season: number; numbers: number[] }>();
  for (const [season, watched] of Object.entries(episodes)) {
    for (const [number, date] of Object.entries(watched)) {
      if (!date) continue;
      const key = `${date} ${season}`;
      const group = groups.get(key) ?? { date, season: Number(season), numbers: [] };
      group.numbers.push(Number(number));
      groups.set(key, group);
    }
  }
  return [...groups.values()].map(({ date, season, numbers }) => ({
    date,
    label: episodesLabel(season, numbers, mediaType),
  }));
}

function buildActivityItems(
  entry: { createdAt?: Date | null },
  times: Time[],
  mediaType?: string,
): Activity[] {
  const items = times.flatMap(({ startedOn, finishedOn, episodes }) => [
    ...episodeActivity(episodes ?? {}, mediaType),
    ...(startedOn ? [{ date: startedOn, label: m.started() }] : []),
    ...(finishedOn
      ? [{ date: finishedOn, label: mediaType === "movie" ? m.watched() : m.done() }]
      : []),
  ]);
  if (entry.createdAt) {
    items.push({ date: new Date(entry.createdAt).toISOString().slice(0, 10), label: m.added() });
  }
  return items.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);
}

function ActivityTimeline({
  entry,
  times,
  mediaType,
}: {
  entry: { createdAt?: Date | null };
  times: Time[];
  mediaType?: string;
}) {
  const visible = useMemo(
    () => buildActivityItems(entry, times, mediaType),
    [entry, times, mediaType],
  );

  if (visible.length === 0) return null;

  return (
    <section className="mt-6">
      <SectionHeading>{m.activity()}</SectionHeading>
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

function WorkPage({
  wikidataId,
  entry,
}: {
  wikidataId: string;
  /** This person's entry as the loader found it: null for none, undefined when it is not known. */
  entry: EntryView | null | undefined;
}) {
  const { data } = useSuspenseQuery(workOptions(wikidataId));
  if (!data) throw new Error(m.title_not_found());
  const { auth } = rootRoute.useRouteContext();
  const { trackedIds } = rootRoute.useLoaderData();
  const handleBack = useNavBack();

  const entryQuery = useQuery({
    ...entryOptions(wikidataId),
    enabled: !!auth,
  });
  const queryClient = useQueryClient();
  // Opened: what was new about it is seen now.
  const news = entryQuery.data?.news;
  useEffect(() => {
    if (news) {
      markMySeen({ data: { wikidataId } }).then(
        () => libraryChanged(queryClient),
        () => {}, // Still marked in the catalog, so the next visit tries again.
      );
    }
  }, [news, wikidataId, queryClient]);

  // The log starts from the entry the loader brought, so it is drawn with the page.
  const log = useTitleLog(data, entry);
  const { isTv, hasSeasons } = log;

  useHotkey("H", handleBack);
  useHotkey("ArrowLeft", handleBack);
  useHotkey("Backspace", handleBack);
  useHotkey("F", log.toggleFavorite, { enabled: !!auth && !!log.status });

  const mediaDisplayType = displayMediaType(data.mediaType, data.animationOrigin);
  const externalLinks = useMemo(() => buildExternalLinks(data), [data]);
  const metaParts = useMemo(() => buildMetaParts(data), [data]);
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
          <div className="title-poster aspect-[2/3]" data-title-poster={data.wikidataId}>
            <CoverThumb
              title={data.title}
              year={data.startYear}
              genre={genrePair(data.genres)}
              mediaType={mediaDisplayType}
              posterUrl={data.posterUrl ?? undefined}
              size={160}
              loading="eager"
            />
          </div>
          <div className="title-about">
            <SectionHeading>{m.about()}</SectionHeading>
            <Facts work={data} />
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
          <h1 className="page-title">{data.title}</h1>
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
          {auth ? (
            <TrackingPanel {...log.panel} />
          ) : (
            <p className="m-0 py-2 border-y border-line-strong">
              <LinkButton to="/login" variant="primary" size="small" className="mr-2">
                {m.sign_in_2()}
              </LinkButton>
              {m.to_track_and_rate_this_title()}
            </p>
          )}

          <div className="split">
            <div>
              {hasSeasons && (
                <Seasons
                  seasons={data.seasons}
                  watched={auth ? log.watched : undefined}
                  onWatchedChange={auth ? log.setWatched : undefined}
                />
              )}
              {isTv && !hasSeasons && (
                <section className="mt-6">
                  <SectionHeading>
                    {data.mediaType === "podcast" ? m.episodes() : m.seasons()}
                  </SectionHeading>
                  <p className="meta m-0 py-2">{m.no_episode_list_yet()}</p>
                </section>
              )}
              {/* A title done once at one go has its day in the band above. */}
              {auth && log.status && log.times.length > (log.oneSitting ? 1 : 0) && (
                <Times times={log.times} oneSitting={log.oneSitting} onChange={log.changeTimes} />
              )}
              {auth && log.status && (
                <ActivityTimeline
                  entry={entryQuery.data ?? {}}
                  times={log.times}
                  mediaType={data.mediaType}
                />
              )}
            </div>
            <div>
              {auth && log.status && entryQuery.data && (
                <NoteSection
                  wikidataId={wikidataId}
                  entry={entryQuery.data}
                  canPublish={!!auth.did}
                />
              )}
              <RelatedSections
                related={data.related}
                currentId={data.wikidataId}
                tracked={trackedIds}
              />
            </div>
          </div>
        </div>
      </div>
    </PageScroll>
  );
}
