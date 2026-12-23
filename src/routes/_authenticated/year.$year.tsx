import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound, redirect } from "@tanstack/react-router";
import { Figures } from "~/components/Figures";
import { PageScroll } from "~/components/PageScroll";
import { SectionHeading } from "~/components/SectionHeading";
import { EntryWall } from "~/features/entries/components/EntryTitleCell";
import { CompleteByMonth } from "~/features/stats/CompleteByMonth";
import { GenreRadar } from "~/features/stats/GenreRadar";
import { GenreTable } from "~/features/stats/GenreTable";
import { toPlans, yearsOptions } from "~/features/stats/stats.queries";
import { TypeBars } from "~/features/works/components/TypeWord";
import { ogTags, pageTitle } from "~/lib/og";
import { m } from "~/paraglide/messages";

export const Route = createFileRoute("/_authenticated/year/$year")({
  beforeLoad: ({ context, params }) => {
    if (!/^\d{4}$/.test(params.year)) throw notFound();
    if (!context.auth?.can.year) throw redirect({ to: "/plus" });
  },
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(yearsOptions()).catch(toPlans);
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
  const { finished, reviews } = useSuspenseQuery(yearsOptions()).data;
  const review = reviews[year] ?? NOTHING;
  const { months } = review;
  const stats = [
    [m.stat_complete(), review.done],
    [m.stat_episodes(), review.episodes],
    [m.stat_average(), review.average ?? "–"],
    [m.stat_longest(), review.streak],
  ] as const;

  return (
    <PageScroll>
      <div className="page py-4 sm:py-6">
        <h1 className="page-title">{year}</h1>
        <p className="m-0 mt-1 flex flex-wrap gap-x-3">
          <Link to="/stats">{m.stats()}</Link>
          {finished
            .filter((other) => other !== year)
            .map((other) => (
              <Link key={other} to="/year/$year" params={{ year: String(other) }}>
                {other}
              </Link>
            ))}
        </p>
        <Figures figures={stats} />
        {review.done === 0 ? (
          <p className="meta m-0 mt-4">{m.nothing_in_year({ year: String(year) })}</p>
        ) : (
          <>
            {review.best.length > 0 && (
              <section className="mt-4">
                <SectionHeading>{m.highest_ratings()}</SectionHeading>
                <EntryWall items={review.best} className="wall dense clip mt-2" />
              </section>
            )}
            <div className="split">
              <div>
                <CompleteByMonth months={months} />
                <section className="mt-4">
                  <SectionHeading>{m.by_type()}</SectionHeading>
                  <div className="mt-2">
                    <TypeBars counts={review.types} />
                  </div>
                </section>
              </div>
              {review.genres.length > 0 && (
                <section className="mt-4">
                  <SectionHeading>{m.genres()}</SectionHeading>
                  <GenreRadar genres={review.genres} />
                  <GenreTable genres={review.genres} />
                </section>
              )}
            </div>
          </>
        )}
      </div>
    </PageScroll>
  );
}
