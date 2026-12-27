import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "~/components/Button";
import { PageScroll } from "~/components/PageScroll";
import { EntryWall } from "~/features/entries/components/EntryTitleCell";
import { profileDataOptions } from "~/features/profile/profile.queries";
import { ShareYearDialog } from "~/features/profile/ShareDialog";
import { toPlans, yearsOptions } from "~/features/stats/stats.queries";
import { YearReview } from "~/features/stats/YearReview";
import { ogTags, pageTitle } from "~/lib/og";
import { m } from "~/paraglide/messages";

export const Route = createFileRoute("/_authenticated/year/$year")({
  beforeLoad: ({ context, params }) => {
    if (!/^\d{4}$/.test(params.year)) throw notFound();
    if (!context.auth?.can.year) throw redirect({ to: "/plus" });
  },
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(yearsOptions()).catch(toPlans),
      context.queryClient.ensureQueryData(profileDataOptions()),
    ]);
  },
  staleTime: 5 * 60 * 1000,
  head: ({ params }) => ({
    meta: [
      { title: pageTitle(params.year) },
      ...ogTags({
        title: pageTitle(params.year),
        description: m.your_year_in_review(),
        path: `/year/${params.year}`,
      }),
    ],
  }),
  component: YearPage,
});

/** A year with nothing in it. */
const NOTHING = {
  done: 0,
  months: [],
  episodes: 0,
  average: null,
  types: {},
  genres: [],
  streak: 0,
  best: [],
};

function YearPage() {
  const year = Number(Route.useParams().year);
  const can = Route.useRouteContext().auth?.can;
  const { finished, reviews } = useSuspenseQuery(yearsOptions()).data;
  const review = reviews[year] ?? NOTHING;
  const { data: profile } = useSuspenseQuery(profileDataOptions());
  const [sharing, setSharing] = useState(false);

  return (
    <PageScroll>
      <div className="page py-4 sm:py-6">
        <div className="ph">
          <h1 className="page-title">{year}</h1>
          {review.done > 0 && (
            <Button size="small" variant="primary" onClick={() => setSharing(true)}>
              {m.share()}
            </Button>
          )}
        </div>
        <p className="m-0 mt-1 flex flex-wrap gap-x-3">
          {can?.stats && <Link to="/stats">{m.stats()}</Link>}
          {finished
            .filter((other) => other !== year)
            .map((other) => (
              <Link key={other} to="/year/$year" params={{ year: String(other) }}>
                {other}
              </Link>
            ))}
        </p>
        <YearReview
          year={year}
          figures={review}
          best={
            review.best.length > 0 && (
              <EntryWall items={review.best} className="wall dense clip mt-2" />
            )
          }
        />
      </div>
      {sharing && (
        <ShareYearDialog year={year} profile={profile} onClose={() => setSharing(false)} />
      )}
    </PageScroll>
  );
}
