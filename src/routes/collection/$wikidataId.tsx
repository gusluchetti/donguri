import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, getRouteApi, notFound } from "@tanstack/react-router";
import { PageScroll } from "~/components/PageScroll";
import { TitlesTable, useAdultTitles } from "~/features/works/components/RelatedWorks";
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
      <div className="page py-4 sm:py-6">
        <h1 className="page-title">{data.title}</h1>
        <p className="meta m-0 mt-0.5">
          {TYPE_LABEL[data.type]} · {members.length} {members.length === 1 ? "title" : "titles"}
          {tracked > 0 && ` · ${tracked} in your catalog`}
        </p>
        {data.description && <p className="m-0 mt-1 mb-3">{data.description}</p>}

        {members.length === 0 ? (
          <p className="meta m-0">Nothing from this collection is in donguri yet.</p>
        ) : (
          <TitlesTable
            rows={members.map((work) => ({ work, lead: work.ordinal }))}
            tracked={trackedIds}
            lead={numbered ? { heading: "No.", numeric: true } : undefined}
          />
        )}
        {toggle}
      </div>
    </PageScroll>
  );
}
