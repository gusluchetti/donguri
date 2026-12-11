import { useSuspenseInfiniteQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "~/components/Button";
import { countryName, formatRuntime, kindLabel, releaseYear } from "~/features/works/works.format";
import type { WorkListItem } from "~/features/works/works.functions";
import { worksCountOptions, worksListOptions } from "~/features/works/works.queries";
import { ogTags, pageTitle } from "~/lib/og";

export const Route = createFileRoute("/works/")({
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureInfiniteQueryData(worksListOptions()),
      context.queryClient.ensureQueryData(worksCountOptions()),
    ]);
  },
  head: () => ({
    meta: [
      { title: pageTitle("Movies — donguri") },
      ...ogTags({
        title: "Movies — donguri",
        description: "Movies in the donguri catalog.",
        path: "/works",
      }),
    ],
  }),
  component: WorksPage,
});

function WorksPage() {
  const { data: total } = useSuspenseQuery(worksCountOptions());
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage } = useSuspenseInfiniteQuery(
    worksListOptions(),
  );
  const items = data.pages.flatMap((page) => page.items);

  return (
    <div className="text-dg-text flex-1 font-body overflow-y-auto overflow-x-hidden">
      <div className="max-w-[1100px] mx-auto w-full px-g1 sm:px-g3 py-g3 sm:py-g4">
        <div className="flex items-baseline gap-2 mb-g2">
          <h1 className="font-display text-[1.4rem] m-0">movies</h1>
          <span className="text-[0.75rem] text-dg-text-tertiary">
            {total.toLocaleString("en")} in the new catalog · best known first
          </span>
        </div>

        <ul className="list-none m-0 p-0 border border-dg-border rounded-md overflow-hidden bg-dg-surface">
          {items.map((work) => (
            <WorkRow key={work.wikidataId} work={work} />
          ))}
        </ul>

        {hasNextPage && (
          <div className="flex justify-center py-g3">
            <Button
              variant="secondary"
              onClick={() => fetchNextPage()}
              disabled={isFetchingNextPage}
            >
              {isFetchingNextPage ? "loading…" : "load more"}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function WorkRow({ work }: { work: WorkListItem }) {
  const meta = [
    releaseYear(work.releaseDate),
    kindLabel(work),
    formatRuntime(work.runtimeMinutes),
    work.countries.slice(0, 2).map(countryName).join(", ") || null,
  ].filter(Boolean);

  return (
    <li className="border-b border-dg-border-subtle last:border-b-0">
      <Link
        to="/works/$wikidataId"
        params={{ wikidataId: work.wikidataId }}
        className="flex flex-col sm:flex-row sm:items-baseline gap-x-3 px-3 py-2 no-underline text-dg-text hover:bg-dg-row-hover transition-colors duration-50"
      >
        <span className="min-w-0 flex-1 truncate text-[0.9rem]">
          {work.title}
          {work.originalTitle && (
            <span className="ml-2 text-[0.78rem] text-dg-text-tertiary">{work.originalTitle}</span>
          )}
        </span>
        <span className="shrink-0 text-[0.75rem] text-dg-text-secondary">{meta.join(" · ")}</span>
      </Link>
    </li>
  );
}
