import { useQuery } from "@tanstack/react-query";
import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import * as z from "zod/mini";
import { LinkButton } from "~/components/LinkButton";
import { PageScroll } from "~/components/PageScroll";
import type { CatalogEntry } from "~/features/entries/entries.functions";
import { trackedIdsOptions, watchlistOptions } from "~/features/entries/entries.queries";
import { STATUS_ORDER } from "~/features/entries/entries.tracking";
import { InstallBanner } from "~/features/install/InstallOffer";
import { homepageSampleOptions } from "~/features/works/works.queries";
import { ogTags, pageTitle } from "~/lib/og";
import { Catalog } from "./-catalog";
import { Landing } from "./-landing";

const rootRoute = getRouteApi("__root__");

const searchSchema = z.object({
  /** The catalog's tab: one status, or all of them. */
  status: z.catch(z.optional(z.enum(STATUS_ORDER)), undefined),
  /** Posters unless told otherwise. */
  view: z.catch(z.optional(z.enum(["table"])), undefined),
});

export const Route = createFileRoute("/")({
  validateSearch: searchSchema,
  loader: async ({ context }) => {
    await context.queryClient.prefetchQuery(homepageSampleOptions());
    if (!context.auth) return { entries: [] as CatalogEntry[] };
    try {
      await context.queryClient.ensureQueryData(trackedIdsOptions());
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
        title: "donguri — track movies, TV, anime, and games",
        description:
          "Track movies, TV, anime and games in one catalog. Rate what you have watched and keep a list of what is next.",
        path: "/",
      }),
    ],
  }),
  component: HomePage,
});

function EmptyCatalog() {
  return (
    <PageScroll>
      <div className="page py-4 sm:py-6">
        <h1 className="page-title">Your catalog is empty</h1>
        <p className="m-0 mt-1 mb-3 text-ink-2">
          Search for something you have watched or played, or want to, and add it.
        </p>
        <LinkButton to="/search" variant="primary">
          Search titles
        </LinkButton>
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

  if (!auth) {
    return <Landing />;
  }

  if (entries.length === 0) {
    return <EmptyCatalog />;
  }

  return (
    <PageScroll>
      <InstallBanner className="page pt-3" />
      <Catalog entries={entries} />
    </PageScroll>
  );
}
