import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, getRouteApi, notFound } from "@tanstack/react-router";
import * as z from "zod/mini";
import { Choice } from "~/components/Choice";
import { PageScroll } from "~/components/PageScroll";
import { ProgressBar } from "~/components/ProgressBar";
import { Tabs } from "~/components/Tabs";
import { SeriesTable, useAdultTitles } from "~/features/works/components/RelatedWorks";
import { filterSearch } from "~/features/works/works.filters";
import { displayMediaType } from "~/features/works/works.format";
import { collectionOptions } from "~/features/works/works.queries";
import type { RelatedWork } from "~/features/works/works.related";
import { storyOrder } from "~/features/works/works.story";
import { kindTabs, mediaTypeOf } from "~/features/works/works.view";
import { ogTags, pageTitle } from "~/lib/og";
import { m } from "~/paraglide/messages";

const rootRoute = getRouteApi("__root__");

const TYPE_LABEL = {
  get series() {
    return m.series();
  },
  get franchise() {
    return m.franchise();
  },
  get universe() {
    return m.universe();
  },
};

const ORDERS = ["series", "release", "story"] as const;

export const Route = createFileRoute("/collection/$wikidataId")({
  validateSearch: z.object({
    type: filterSearch.type,
    order: z.catch(z.optional(z.enum(ORDERS)), undefined),
  }),
  loader: async ({ params, context }) => {
    const collection = await context.queryClient.ensureQueryData(
      collectionOptions(params.wikidataId),
    );
    if (!collection) throw notFound();
    return { title: collection.title, wikidataId: collection.wikidataId };
  },
  staleTime: 5 * 60 * 1000,
  head: ({ loaderData }) => {
    const title = pageTitle(loaderData?.title ?? m.collection());
    return {
      meta: [
        { title },
        ...ogTags({
          title,
          description: m.every_title_in_this_collection_in(),
          path: loaderData ? `/collection/${loaderData.wikidataId}` : "/search",
          type: "website",
        }),
      ],
    };
  },
  component: CollectionPage,
});

type Order = (typeof ORDERS)[number];
const ORDER_LABEL: Record<Order, string> = {
  get series() {
    return m.series();
  },
  get release() {
    return m.release();
  },
  get story() {
    return m.story();
  },
};

/**
 * The orders these titles can be read in, the usual one first: as the series numbers them, as
 * they came out, as the story goes. One that would list the same titles the same way is left out.
 */
function ordersOf(members: RelatedWork[]): { order: Order; members: RelatedWork[] }[] {
  const byRelease = [...members].sort((a, b) =>
    (a.released ?? "9").localeCompare(b.released ?? "9"),
  );
  const story = storyOrder(members)?.map((work, i) => ({ ...work, ordinal: i + 1 }));
  const found: { order: Order; members: RelatedWork[] }[] = [];
  const add = (order: Order, list: RelatedWork[]) => {
    const key = (works: RelatedWork[]) => works.map((work) => work.wikidataId).join(" ");
    if (!found.some((other) => key(other.members) === key(list)))
      found.push({ order, members: list });
  };
  // A number on a few of them orders nothing.
  if (members.filter((work) => work.ordinal !== null).length * 2 > members.length) {
    add("series", members);
  }
  add("release", byRelease);
  if (story) add("story", story);
  return found;
}

function CollectionPage() {
  const { wikidataId } = Route.useParams();
  const { type, order } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data } = useSuspenseQuery(collectionOptions(wikidataId));
  const { trackedIds } = rootRoute.useLoaderData();
  const { visible, toggle } = useAdultTitles(data?.members ?? []);
  if (!data) return null;

  const all = visible(data.members);
  const typeOf = (work: RelatedWork) =>
    displayMediaType(mediaTypeOf(work.kind), work.isAnime ? "anime" : null);
  const count = (value: string) => all.filter((work) => typeOf(work) === value).length;
  const tabs = kindTabs()
    .map((tab) => ({
      ...tab,
      count: tab.value === "all" ? all.length : count(tab.value),
    }))
    .filter((tab) => tab.count > 0);
  const orders = ordersOf(type ? all.filter((work) => typeOf(work) === type) : all);
  const { order: shown, members } = orders.find((one) => one.order === order) ?? orders[0];
  const done = members.filter((work) => trackedIds[work.wikidataId] === "done").length;

  return (
    <PageScroll className="overflow-x-hidden">
      <div className="page py-4 sm:py-6">
        <h1 className="page-title">{data.title}</h1>
        <p className="meta m-0 mt-0.5">
          {TYPE_LABEL[data.type]} · {m.titles_n({ count: all.length })}
        </p>
        {data.description && <p className="m-0 mt-1 mb-3">{data.description}</p>}

        {/* All, and one kind: the tabs would say the same thing twice. */}
        {tabs.length > 2 && (
          <Tabs
            label={m.kind()}
            tabs={tabs}
            value={type ?? "all"}
            onChange={(next) =>
              navigate({
                search: (prev) => ({ ...prev, type: next === "all" ? undefined : next }),
                replace: true,
              })
            }
          />
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2">
          {done > 0 && (
            <div className="flex items-center gap-2">
              <span className="w-32">
                <ProgressBar label={m.done()} value={done} max={members.length} />
              </span>
              <span className="meta tabular-nums">
                {m.n_of_total_done({ n: done, total: members.length })}
              </span>
            </div>
          )}
          {orders.length > 1 && (
            <Choice
              label={m.order()}
              size="small"
              className="ml-auto"
              options={orders.map((one) => ({ value: one.order, label: ORDER_LABEL[one.order] }))}
              value={shown}
              onChange={(next) =>
                navigate({
                  search: (prev) => ({
                    ...prev,
                    order: next === orders[0].order ? undefined : next,
                  }),
                  replace: true,
                })
              }
            />
          )}
        </div>

        {members.length === 0 ? (
          <p className="meta m-0">{m.no_titles_here()}</p>
        ) : (
          <SeriesTable members={members} tracked={trackedIds} />
        )}
        {toggle}
      </div>
    </PageScroll>
  );
}
