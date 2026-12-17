import { createFileRoute, notFound } from "@tanstack/react-router";
import { LinkButton } from "~/components/LinkButton";
import { PageScroll } from "~/components/PageScroll";
import { RatingChart } from "~/features/entries/components/RatingChart";
import { sharedCardOptions } from "~/features/profile/profile.queries";
import { cardName, sharePath, sharePicturePath } from "~/features/profile/share";
import { KindBars } from "~/features/works/components/KindWord";
import { ogTags, pageTitle } from "~/lib/og";

/** A shared card: a few lines and two graphs of one person's catalog, for anyone with the link. */
export const Route = createFileRoute("/u/$name")({
  loader: async ({ context, params }) => {
    const card = await context.queryClient.ensureQueryData(sharedCardOptions(params.name));
    // Nobody shares under this name, or they stopped.
    if (!card) throw notFound();
    return { card };
  },
  head: ({ loaderData }) => {
    const card = loaderData?.card;
    if (!card) return { meta: [{ title: pageTitle("Not shared") }] };
    const title = pageTitle(cardName(card));
    const description = [
      card.topGenre && `Top genre: ${card.topGenre}`,
      card.latest && `Latest done: ${card.latest}`,
      `Done in ${card.year}: ${card.thisYear}`,
    ]
      .filter(Boolean)
      .join(" · ");
    return {
      meta: [
        { title },
        { name: "description", content: description },
        ...ogTags({
          title,
          description,
          path: sharePath(card.name),
          image: sharePicturePath(card.name),
          type: "profile",
        }),
      ],
    };
  },
  component: SharedCardPage,
});

function SharedCardPage() {
  const { card } = Route.useLoaderData();
  const { auth } = Route.useRouteContext();
  const lines = [
    ["top genre", card.topGenre ?? "–"],
    ["latest done", card.latest ?? "–"],
    [`done in ${card.year}`, card.thisYear],
  ] as const;
  const rated = card.ratings.some((count) => count > 0);

  return (
    <PageScroll>
      <div className="page py-4 sm:py-6">
        <h1 className="page-title">{cardName(card)}</h1>
        <p className="meta m-0">
          {[card.handle && `@${card.handle}`, card.since && `on donguri since ${card.since}`]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <dl className="stats three">
          {lines.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-6 grid gap-6 sm:grid-cols-2">
          <section>
            <h2 className="sh">By kind</h2>
            <KindBars counts={card.kinds} />
          </section>
          {rated && (
            <section>
              <h2 className="sh">Ratings</h2>
              <RatingChart counts={card.ratings} />
            </section>
          )}
        </div>
        {!auth && (
          <LinkButton to="/login" variant="primary" className="mt-6">
            Start your own
          </LinkButton>
        )}
      </div>
    </PageScroll>
  );
}
