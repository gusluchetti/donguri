import { ArrowLeft } from "@phosphor-icons/react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, getRouteApi, notFound } from "@tanstack/react-router";
import { Button } from "~/components/Button";
import { PageScroll } from "~/components/PageScroll";
import { RelatedRow, useAdultTitles } from "~/features/works/components/RelatedWorks";
import { collectionOptions } from "~/features/works/works.queries";
import { ogTags, pageTitle } from "~/lib/og";

const rootRoute = getRouteApi("__root__");

const TYPE_LABEL = { series: "Series", franchise: "Franchise", universe: "Universe" };

export const Route = createFileRoute("/collection/$wikidataId")({
  loader: async ({ params, context }) => {
    const collection = await context.queryClient.ensureQueryData(
      collectionOptions(params.wikidataId),
    );
    if (!collection) throw notFound();
    return { title: collection.title, wikidataId: collection.wikidataId };
  },
  staleTime: 5 * 60 * 1000,
  head: ({ loaderData }) => {
    const title = pageTitle(loaderData?.title ?? "Collection");
    return {
      meta: [
        { title },
        ...ogTags({
          title,
          description: "Every title in this collection, in order.",
          path: loaderData ? `/collection/${loaderData.wikidataId}` : "/search",
          type: "website",
        }),
      ],
    };
  },
  component: CollectionPage,
});

function CollectionPage() {
  const { wikidataId } = Route.useParams();
  const { data } = useSuspenseQuery(collectionOptions(wikidataId));
  const { trackedIds } = rootRoute.useLoaderData();
  const { visible, toggle } = useAdultTitles(data?.members ?? []);
  if (!data) return null;

  const members = visible(data.members);
  const tracked = members.filter((work) => trackedIds[work.wikidataId]).length;
  const numbered = members.some((work) => work.ordinal !== null);

  return (
    <PageScroll className="overflow-x-hidden">
      <div className="max-w-[1100px] mx-auto px-6 py-6 sm:py-8">
        <div className="flex items-center gap-1.5 mb-4">
          <Button
            variant="secondary"
            size="compact"
            onClick={() => window.history.back()}
            className="text-[0.8rem]! h-[34px]"
          >
            <ArrowLeft size={14} weight="bold" /> back
          </Button>
        </div>

        <div
          className="rounded border border-line bg-surface mb-6 sm:mb-8"
          style={{ padding: "clamp(8px, 2%, 16px)" }}
        >
          <div className="text-[0.7rem] text-ink-3 uppercase tracking-wider">
            {TYPE_LABEL[data.type]}
          </div>
          <h1
            className="font-serif font-normal m-0 leading-[1.15] tracking-[-0.03em]"
            style={{ fontSize: "clamp(1.4rem, 4vw, 2.25rem)" }}
          >
            {data.title}
          </h1>
          {data.description && (
            <p className="text-[0.8rem] text-ink-2 m-0 mt-1">{data.description}</p>
          )}
          <div className="text-[0.75rem] text-ink-3 mt-2">
            {members.length} titles
            {tracked > 0 ? ` · ${tracked} tracked` : ""}
          </div>
        </div>

        <div
          className="rounded border border-line bg-surface mb-6 sm:mb-8"
          style={{ padding: "clamp(8px, 2%, 16px)" }}
        >
          {members.length === 0 ? (
            <p className="text-[0.8rem] text-ink-3 m-0">
              Nothing from this collection is in donguri yet.
            </p>
          ) : (
            members.map((work) => (
              <RelatedRow
                key={work.wikidataId}
                work={work}
                tracked={trackedIds}
                showOrdinal={numbered}
              />
            ))
          )}
        </div>
        {toggle}
      </div>
    </PageScroll>
  );
}
