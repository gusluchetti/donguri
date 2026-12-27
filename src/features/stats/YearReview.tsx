import type { ReactNode } from "react";
import { Figures } from "~/components/Figures";
import { SectionHeading } from "~/components/SectionHeading";
import { TypeBars } from "~/features/works/components/TypeWord";
import { m } from "~/paraglide/messages";
import { DoneByMonth } from "./DoneByMonth";
import { GenreRadar } from "./GenreRadar";
import { GenreTable } from "./GenreTable";
import type { YearFigures } from "./stats";

/** A year in review, on its owner's page and on the one they share. */
export function YearReview({
  year,
  figures,
  best,
}: {
  year: number;
  figures: YearFigures;
  /** The best rated as posters, or nothing when none is rated. */
  best: ReactNode;
}) {
  const stats = [
    [m.stat_done(), figures.done],
    [m.stat_episodes(), figures.episodes],
    [m.stat_average(), figures.average ?? "–"],
    [m.stat_longest(), figures.streak],
  ] as const;
  return (
    <>
      <Figures figures={stats} />
      {figures.done === 0 ? (
        <p className="meta m-0 mt-4">{m.nothing_in_year({ year: String(year) })}</p>
      ) : (
        <>
          {best && (
            <section className="mt-4">
              <SectionHeading>{m.highest_ratings()}</SectionHeading>
              {best}
            </section>
          )}
          <div className="split">
            <div>
              <DoneByMonth months={figures.months} />
              <section className="mt-4">
                <SectionHeading>{m.by_type()}</SectionHeading>
                <div className="mt-2">
                  <TypeBars counts={figures.types} />
                </div>
              </section>
            </div>
            {figures.genres.length > 0 && (
              <section className="mt-4">
                <SectionHeading>{m.genres()}</SectionHeading>
                <GenreRadar genres={figures.genres} />
                <GenreTable genres={figures.genres} />
              </section>
            )}
          </div>
        </>
      )}
    </>
  );
}
