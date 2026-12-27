import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { LinkButton } from "~/components/LinkButton";
import { PageScroll } from "~/components/PageScroll";
import { sharedYearOptions } from "~/features/profile/profile.queries";
import { cardName, shareYearPath, shareYearPicturePath } from "~/features/profile/share";
import { YearReview } from "~/features/stats/YearReview";
import { PosterTile } from "~/features/works/components/PosterTile";
import { ogTags, pageTitle } from "~/lib/og";
import { m } from "~/paraglide/messages";

/** A shared year in review, for anyone with the link. */
export const Route = createFileRoute("/u/$name_/$year")({
  loader: async ({ context, params }) => {
    if (!/^(19|20|21)\d{2}$/.test(params.year)) throw notFound();
    const shared = await context.queryClient.ensureQueryData(
      sharedYearOptions(params.name, Number(params.year)),
    );
    // Its owner does not share this year, or stopped.
    if (!shared) throw notFound();
    return { shared };
  },
  head: ({ loaderData }) => {
    const shared = loaderData?.shared;
    if (!shared) return { meta: [{ title: pageTitle(m.not_shared()) }] };
    const title = pageTitle(`${cardName(shared)}, ${shared.year}`);
    const [genre] = shared.genres;
    const description = [
      m.done_in_is({ year: String(shared.year), n: shared.done }),
      genre && m.top_genre_is({ genre: genre.name }),
    ]
      .filter(Boolean)
      .join(" \u00b7 ");
    return {
      meta: [
        { title },
        { name: "description", content: description },
        ...ogTags({
          title,
          description,
          path: shareYearPath(shared.name, shared.year),
          image: shareYearPicturePath(shared.name, shared.year),
          type: "profile",
        }),
      ],
    };
  },
  component: SharedYearPage,
});

function SharedYearPage() {
  const { shared } = Route.useLoaderData();
  const { auth } = Route.useRouteContext();
  return (
    <PageScroll>
      <div className="page py-4 sm:py-6">
        <div className="ph">
          <h1 className="page-title">
            {cardName(shared)}, {shared.year}
          </h1>
          {!auth && (
            <LinkButton to="/login" variant="primary" size="small">
              {m.start_your_own()}
            </LinkButton>
          )}
        </div>
        <p className="meta m-0">
          <Link to="/u/$name" params={{ name: shared.name }}>
            {shared.handle ? `@${shared.handle}` : m.profile()}
          </Link>
        </p>
        <YearReview
          year={shared.year}
          figures={shared}
          best={
            shared.best.length > 0 && (
              <div className="wall dense clip mt-2">
                {shared.best.map(({ rating, ...title }) => (
                  <PosterTile key={title.wikidataId} {...title} end={rating} />
                ))}
              </div>
            )
          }
        />
      </div>
    </PageScroll>
  );
}
