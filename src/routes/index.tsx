import { useQuery } from "@tanstack/react-query";
import { createFileRoute, getRouteApi, Link, redirect } from "@tanstack/react-router";
import * as z from "zod/mini";
import { Button } from "~/components/Button";
import { LinkButton } from "~/components/LinkButton";
import { PageScroll } from "~/components/PageScroll";
import { SectionHeading } from "~/components/SectionHeading";
import { activityOptions } from "~/features/activity/activity.queries";
import type { CatalogEntry } from "~/features/entries/entries.functions";
import { useSaveEntry } from "~/features/entries/entries.mutations";
import { trackedIdsOptions, watchlistOptions } from "~/features/entries/entries.queries";
import { InstallBanner } from "~/features/install/InstallOffer";
import { welcomeTitlesOptions } from "~/features/welcome/welcome.queries";
import { PosterTile } from "~/features/works/components/PosterTile";
import { filterSearch } from "~/features/works/works.filters";
import { displayMediaType, genrePair } from "~/features/works/works.format";
import { homepageSampleOptions } from "~/features/works/works.queries";
import { ogTags, pageTitle } from "~/lib/og";
import { Catalog } from "./-catalog";
import { Landing } from "./-landing";

const rootRoute = getRouteApi("__root__");

/** The catalog's filters; the status is its tab: one of them, or all. */
const searchSchema = z.object(filterSearch);

export const Route = createFileRoute("/")({
  validateSearch: searchSchema,
  // Someone who has just signed in for the first time sees the welcome once.
  beforeLoad: ({ context }) => {
    if (context.auth && !context.auth.welcomed) throw redirect({ to: "/welcome" });
  },
  loader: async ({ context }) => {
    await context.queryClient.prefetchQuery(homepageSampleOptions());
    if (context.auth) await context.queryClient.prefetchQuery(welcomeTitlesOptions([]));
    if (!context.auth) return { entries: [] as CatalogEntry[] };
    try {
      await context.queryClient.ensureQueryData(trackedIdsOptions());
      await context.queryClient.prefetchQuery(activityOptions());
      const entries = await context.queryClient
        .fetchQuery(watchlistOptions())
        .catch(() => [] as CatalogEntry[]);
      return { entries };
    } catch {
      return { entries: [] as CatalogEntry[] };
    }
  },
  staleTime: 5 * 60 * 1000,
  head: () => ({
    meta: [
      { title: pageTitle() },
      ...ogTags({
        title: "donguri — track movies, TV, anime, games, books, manga, comics, music and podcasts",
        description:
          "Track movies, TV, anime, games, books, manga, comics, music and podcasts in one catalog. Rate what you have finished and keep a list of what is next.",
        path: "/",
      }),
    ],
  }),
  component: HomePage,
});

/** A catalog with nothing in it says how to fill it, and offers a few titles most people know. */
function EmptyCatalog() {
  const { data: known = [] } = useQuery(welcomeTitlesOptions([]));
  const save = useSaveEntry();
  return (
    <PageScroll>
      <div className="page py-4 sm:py-6">
        <h1 className="page-title">Your catalog</h1>
        <p className="m-0 mt-1 mb-3 text-ink-2">
          Nothing here yet. Search for a title, or add one of these.
        </p>
        <LinkButton to="/search" variant="primary">
          Search titles
        </LinkButton>
        {known.length > 0 && (
          <section className="mt-4">
            <SectionHeading end={<Link to="/search">More</Link>}>Well known</SectionHeading>
            <div className="wall clip mt-2">
              {known.map((work) => (
                <div key={work.id} className="min-w-0 pb-3">
                  <PosterTile
                    wikidataId={work.wikidataId}
                    title={work.title}
                    type={displayMediaType(work.mediaType, work.animationOrigin)}
                    year={work.startYear}
                    genre={genrePair(work.genres)}
                    posterUrl={work.posterUrl}
                  />
                  <Button
                    size="small"
                    className="mt-1"
                    disabled={save.isPending}
                    onClick={() => save.mutate({ wikidataId: work.wikidataId, status: "planned" })}
                  >
                    Add
                  </Button>
                </div>
              ))}
            </div>
          </section>
        )}
        <section className="mt-6 max-w-[560px]">
          <SectionHeading>How a catalog works</SectionHeading>
          <ul className="mini mt-1">
            <li>Add a title from search or from its page.</li>
            <li>Set its status: planned, started or done.</li>
            <li>Rate it out of 100, and mark your favorites.</li>
          </ul>
        </section>
        <InstallBanner className="mt-6" />
      </div>
    </PageScroll>
  );
}

function HomePage() {
  const { auth } = rootRoute.useRouteContext();
  const loaded = Route.useLoaderData().entries;
  // The list as the app holds it, which a press of "Log next" changes before the server answers.
  const { data: entries = loaded } = useQuery({ ...watchlistOptions(), enabled: !!auth });

  const { data: activity } = useQuery({ ...activityOptions(), enabled: !!auth });

  if (!auth) {
    return <Landing />;
  }

  if (entries.length === 0) {
    return <EmptyCatalog />;
  }

  return (
    <PageScroll>
      <InstallBanner className="page pt-3" />
      <Catalog entries={entries} streak={activity?.streak} />
    </PageScroll>
  );
}
