import { createFileRoute, notFound } from "@tanstack/react-router";
import { LinkButton } from "~/components/LinkButton";
import { PageScroll } from "~/components/PageScroll";
import { sharedCardOptions } from "~/features/profile/profile.queries";
import { sharePath, sharePicturePath, shortHandle } from "~/features/profile/share";
import { ogTags, pageTitle } from "~/lib/og";

/** A shared card: one person's handle and four figures, for anyone with the link (issue 291). */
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
    const title = pageTitle(shortHandle(card.handle));
    const description = `${card.titles} titles in the catalog, ${card.done} done.`;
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
  const stats = [
    [card.titles, "titles in the catalog"],
    [card.done, "done"],
    [card.average ?? "–", "average rating"],
    [card.thisYear, "done this year"],
  ] as const;

  return (
    <PageScroll>
      <div className="page py-4 sm:py-6">
        <h1 className="page-title">{shortHandle(card.handle)}</h1>
        <p className="meta m-0">
          @{card.handle}
          {card.since && ` · on donguri since ${card.since}`}
        </p>
        <dl className="stats">
          {stats.map(([value, label]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {!auth && (
          <>
            <p className="m-0 mt-4 mb-3 text-ink-2">
              donguri is one catalog for movies, TV, anime and games.
            </p>
            <LinkButton to="/login" variant="primary">
              Start your own
            </LinkButton>
          </>
        )}
      </div>
    </PageScroll>
  );
}
