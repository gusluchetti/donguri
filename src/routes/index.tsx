import { useQuery } from "@tanstack/react-query";
import { createFileRoute, getRouteApi, Link } from "@tanstack/react-router";
import * as z from "zod/mini";
import { AcornIcon } from "~/components/AcornIcon";
import { LinkButton } from "~/components/LinkButton";
import { PageScroll } from "~/components/PageScroll";
import type { CatalogEntry } from "~/features/entries/entries.functions";
import { trackedIdsOptions, watchlistOptions } from "~/features/entries/entries.queries";
import { STATUS_ORDER } from "~/features/entries/entries.tracking";
import { InstallBanner } from "~/features/install/InstallOffer";
import { WorkCard } from "~/features/works/components/WorkCard";
import { homepageSampleOptions } from "~/features/works/works.queries";
import { ogTags, pageTitle } from "~/lib/og";
import { SoundEngine } from "~/lib/sound";
import { Catalog } from "./-catalog";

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
        <LinkButton to="/search" variant="primary" onClick={() => SoundEngine.click()}>
          Search titles
        </LinkButton>
        <InstallBanner className="mt-6" />
      </div>
    </PageScroll>
  );
}

function HomePage() {
  const { auth } = rootRoute.useRouteContext();
  const { entries } = Route.useLoaderData();

  if (!auth) {
    return <LoggedOutView />;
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

const TYPE_CARDS = [
  { type: "movie", label: "Movies", count: "340k+" },
  { type: "tv_series", label: "TV", count: "120k+" },
  { type: "anime", label: "Anime", count: "7k+" },
  { type: "game", label: "Games", count: "175k+" },
] as const;

function LoggedOutView() {
  return (
    <PageScroll>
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
          <LinkButton to="/search" onClick={() => SoundEngine.click()}>
            Search titles →
          </LinkButton>
        </div>
      </section>

      {/* One card per type */}
      <section className="py-3 sm:py-6 page">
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
      <section className="py-5 sm:py-8 page">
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
    </PageScroll>
  );
}

function CarouselSection() {
  const { data: samples } = useQuery(homepageSampleOptions());
  if (!samples || samples.length === 0) return null;

  return (
    <section className="pt-4 sm:pt-6 pb-4 sm:pb-6 overflow-hidden">
      <div className="flex items-center justify-between mb-3 page">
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
