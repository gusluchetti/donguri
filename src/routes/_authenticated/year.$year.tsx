import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useMemo } from "react";
import { PageScroll } from "~/components/PageScroll";
import { SectionHeading } from "~/components/SectionHeading";
import { streakOf } from "~/features/activity/activity";
import { activityOptions } from "~/features/activity/activity.queries";
import { EntryWall } from "~/features/entries/components/EntryTitleCell";
import { watchlistOptions } from "~/features/entries/entries.queries";
import {
  averageRating,
  doneIn,
  episodesIn,
  genreFigures,
  kindCounts,
  monthFigures,
  yearsDone,
} from "~/features/entries/entries.stats";
import { PlusOnly } from "~/features/plus/PlusOnly";
import { GenreRadar } from "~/features/stats/GenreRadar";
import { GenreTable } from "~/features/stats/GenreTable";
import { MonthChart } from "~/features/stats/MonthChart";
import { KindBars } from "~/features/works/components/KindWord";
import { ogTags, pageTitle } from "~/lib/og";

export const Route = createFileRoute("/_authenticated/year/$year")({
  beforeLoad: ({ params }) => {
    if (!/^\d{4}$/.test(params.year)) throw notFound();
  },
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.prefetchQuery(watchlistOptions()),
      context.queryClient.prefetchQuery(activityOptions()),
    ]);
  },
  staleTime: 5 * 60 * 1000,
  head: ({ params }) => ({
    meta: [
      { title: pageTitle(params.year) },
      ...ogTags({
        title: pageTitle(params.year),
        description: "Your year in review.",
        path: `/year/${params.year}`,
      }),
    ],
  }),
  component: () =>
    Route.useRouteContext().auth?.plus ? <YearPage /> : <PlusOnly title="Year in review" />,
});

/** How many of the year's best rated the page shows. */
const BEST_SHOWN = 24;

function YearPage() {
  const year = Number(Route.useParams().year);
  const { data: entries } = useSuspenseQuery(watchlistOptions());
  const { today, days } = useSuspenseQuery(activityOptions()).data;

  const review = useMemo(() => {
    const done = doneIn(entries, year);
    const active = days.map(([day]) => day).filter((day) => day.startsWith(`${year}-`));
    const months = monthFigures(entries, `${year}-12-31`, 12);
    return {
      done,
      active,
      // The months still to come are not months with nothing in them.
      months: months.filter(({ month }) => month <= today.slice(0, 7)),
      episodes: episodesIn(entries, year),
      average: averageRating(done),
      kinds: kindCounts(done),
      genres: genreFigures(done),
      streak: streakOf(active, today).longest,
      best: done
        .filter((entry) => entry.rating != null)
        .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))
        .slice(0, BEST_SHOWN),
    };
  }, [entries, days, today, year]);
  const years = useMemo(() => yearsDone(entries), [entries]);

  const { months } = review;
  const most = Math.max(1, ...months.map(({ finished }) => finished));
  const stats = [
    [review.done.length, "done"],
    [review.episodes, "episodes"],
    [review.average ?? "–", "average rating"],
    [review.streak, "longest streak"],
  ] as const;

  return (
    <PageScroll>
      <div className="page py-4 sm:py-6">
        <h1 className="page-title">{year}</h1>
        <p className="m-0 mt-1 flex flex-wrap gap-x-3">
          <Link to="/stats">Stats</Link>
          {years
            .filter((other) => other !== year)
            .map((other) => (
              <Link key={other} to="/year/$year" params={{ year: String(other) }}>
                {other}
              </Link>
            ))}
        </p>
        <dl className="stats">
          {stats.map(([value, label]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {review.done.length === 0 ? (
          <p className="meta m-0 mt-4">Nothing finished in {year}.</p>
        ) : (
          <>
            {review.best.length > 0 && (
              <section className="mt-4">
                <SectionHeading>Highest ratings</SectionHeading>
                <EntryWall items={review.best} className="wall dense clip mt-2" />
              </section>
            )}
            <div className="split">
              <div>
                <section className="mt-4">
                  <SectionHeading>Finished each month</SectionHeading>
                  <MonthChart
                    label="Finished each month"
                    months={months.map(({ month }) => month)}
                    values={months.map(({ finished }) => finished)}
                    max={most}
                    top={String(most)}
                    read={(i) => `${months[i].finished} finished`}
                  />
                </section>
                <section className="mt-4">
                  <SectionHeading>By kind</SectionHeading>
                  <div className="mt-2">
                    <KindBars counts={review.kinds} />
                  </div>
                </section>
              </div>
              {review.genres.length > 0 && (
                <section className="mt-4">
                  <SectionHeading>Genres</SectionHeading>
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
