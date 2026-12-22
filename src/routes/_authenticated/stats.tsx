import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import * as z from "zod/mini";
import { PageScroll } from "~/components/PageScroll";
import { SectionHeading } from "~/components/SectionHeading";
import { Tabs } from "~/components/Tabs";
import { daysInARow } from "~/features/activity/activity";
import { activityOptions } from "~/features/activity/activity.queries";
import { entryType } from "~/features/entries/components/EntryTitleCell";
import { RatingChart } from "~/features/entries/components/RatingChart";
import { watchlistOptions } from "~/features/entries/entries.queries";
import {
  averageRating,
  daysToFinish,
  genreFigures,
  monthFigures,
  ratingCounts,
  yearsDone,
} from "~/features/entries/entries.stats";
import { PlusOnly } from "~/features/plus/PlusOnly";
import { GenreRadar } from "~/features/stats/GenreRadar";
import { GenreTable } from "~/features/stats/GenreTable";
import { Heatmap } from "~/features/stats/Heatmap";
import { MonthChart } from "~/features/stats/MonthChart";
import { filterSearch } from "~/features/works/works.filters";
import { mediaTypeLabel } from "~/features/works/works.format";
import { KIND_TABS } from "~/features/works/works.view";
import { ogTags, pageTitle } from "~/lib/og";

export const Route = createFileRoute("/_authenticated/stats")({
  validateSearch: z.object({ type: filterSearch.type }),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.prefetchQuery(watchlistOptions()),
      context.queryClient.prefetchQuery(activityOptions()),
    ]);
  },
  staleTime: 5 * 60 * 1000,
  head: () => ({
    meta: [
      { title: pageTitle("Stats") },
      ...ogTags({
        title: pageTitle("Stats"),
        description: "Your catalog in figures.",
        path: "/stats",
      }),
    ],
  }),
  component: () =>
    Route.useRouteContext().auth?.plus ? <StatsPage /> : <PlusOnly title="Stats" />,
});

const percent = (part: number, whole: number) => Math.round((part / Math.max(1, whole)) * 100);

function StatsPage() {
  const { type } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: entries } = useSuspenseQuery(watchlistOptions());
  const { today, days, streak } = useSuspenseQuery(activityOptions()).data;

  const kinds = useMemo(() => {
    const count = (value: string) => entries.filter((entry) => entryType(entry) === value).length;
    return KIND_TABS.map((tab) => ({
      ...tab,
      count: tab.value === "all" ? entries.length : count(tab.value),
    })).filter((tab) => tab.count > 0);
  }, [entries]);
  const figures = useMemo(() => {
    const shown = type ? entries.filter((entry) => entryType(entry) === type) : entries;
    return {
      months: monthFigures(shown, today),
      ratings: ratingCounts(shown),
      average: averageRating(shown),
      genres: genreFigures(shown),
      lengths: daysToFinish(shown),
    };
  }, [entries, type, today]);
  const years = useMemo(() => yearsDone(entries), [entries]);

  const { months } = figures;
  const names = months.map(({ month }) => month);
  const most = Math.max(...months.map(({ finished }) => finished));

  return (
    <PageScroll>
      <div className="page py-4 sm:py-6">
        <h1 className="page-title">Stats</h1>
        {entries.length === 0 ? (
          <p className="m-0 mt-2">
            Your catalog is empty. <Link to="/search">Search for a title</Link> to add it.
          </p>
        ) : (
          <>
            {years.length > 0 && (
              <p className="m-0 mt-1 flex flex-wrap gap-x-3">
                <span className="meta">Year in review</span>
                {years.map((year) => (
                  <Link key={year} to="/year/$year" params={{ year: String(year) }}>
                    {year}
                  </Link>
                ))}
              </p>
            )}
            <section className="mt-4">
              <SectionHeading
                end={streak.longest > 0 && `${daysInARow(streak.now)} · longest ${streak.longest}`}
              >
                Your days
              </SectionHeading>
              <div className="mt-2">
                <Heatmap days={days} today={today} />
              </div>
            </section>
            {kinds.length > 2 && (
              <Tabs
                label="Kind"
                className="mt-2"
                tabs={kinds}
                value={type ?? "all"}
                onChange={(next) =>
                  navigate({ search: { type: next === "all" ? undefined : next }, replace: true })
                }
              />
            )}
            <div className="split">
              <div>
                <section className="mt-4">
                  <SectionHeading>Finished each month</SectionHeading>
                  <MonthChart
                    label="Finished each month"
                    months={names}
                    values={months.map(({ finished }) => finished)}
                    max={most}
                    top={String(most)}
                    read={(i) => `${months[i].finished} finished`}
                  />
                </section>
                <section className="mt-4">
                  <SectionHeading>Share done</SectionHeading>
                  <MonthChart
                    line
                    label="Share of the catalog done, by month"
                    months={names}
                    values={months.map(({ added, done }) => (added ? percent(done, added) : null))}
                    max={100}
                    top="100%"
                    read={(i) =>
                      `${percent(months[i].done, months[i].added)}%, ${months[i].done} of ${months[i].added}`
                    }
                  />
                </section>
                {figures.lengths.length > 0 && (
                  <section className="mt-4">
                    <SectionHeading>Days to finish</SectionHeading>
                    <table className="rt tight">
                      <thead>
                        <tr>
                          <th>Type</th>
                          <th className="num">Average</th>
                          <th className="num">Titles</th>
                        </tr>
                      </thead>
                      <tbody>
                        {figures.lengths.map((row) => (
                          <tr key={row.type}>
                            <td>{mediaTypeLabel(row.type)}</td>
                            <td className="num">{row.average}</td>
                            <td className="num">{row.count}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </section>
                )}
              </div>
              <div>
                {figures.average !== null && (
                  <section className="mt-4">
                    <SectionHeading end={`Average ${figures.average}`}>Ratings</SectionHeading>
                    <div className="mt-2">
                      <RatingChart counts={figures.ratings} />
                    </div>
                  </section>
                )}
                {figures.genres.length > 0 && (
                  <section className="mt-4">
                    <SectionHeading>Genres</SectionHeading>
                    <GenreRadar genres={figures.genres} />
                    <GenreTable genres={figures.genres} />
                  </section>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </PageScroll>
  );
}
