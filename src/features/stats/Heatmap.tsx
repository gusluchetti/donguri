import { type ActiveDay, heatOf, yearGrid } from "~/features/activity/activity";
import { formatWrittenDate, monthName } from "~/lib/partial-date";
import { m } from "~/paraglide/messages";
import { usePick } from "./use-pick";

const words = ([day, changes]: ActiveDay) =>
  m.changes_on({ count: changes, day: formatWrittenDate(day) });

/** A year of days, darker to brighter by how much the catalog changed on each. */
export function Heatmap({ days, today }: { days: readonly ActiveDay[]; today: string }) {
  const weeks = yearGrid(days, today);
  const all = weeks.flat();
  const { at, pick, current, props } = usePick(all.length, {
    ArrowLeft: -7,
    ArrowRight: 7,
    ArrowUp: -1,
    ArrowDown: 1,
  });
  /** A month is named over its first whole week, where the week before was another's. */
  const nameOver = (week: number) => {
    const month = weeks[week][0][0].slice(5, 7);
    const before = weeks[week - 1]?.[0][0].slice(5, 7);
    return week > 0 && week < 51 && month !== before ? monthName(Number(month)) : null;
  };
  return (
    <figure className="gchart">
      <div
        {...props}
        role="slider"
        tabIndex={0}
        aria-valuemin={0}
        aria-valuemax={all.length - 1}
        aria-valuenow={current}
        className="heat"
        aria-label={m.changes_a_day_over_a_year()}
        aria-valuetext={words(all[current])}
        onPointerOver={(event) => {
          const index = (event.target as HTMLElement).dataset.i;
          if (index) pick(Number(index));
        }}
      >
        {weeks.map((week, w) => (
          <div key={week[0][0]} className="week">
            {nameOver(w) && <span className="week-name">{nameOver(w)}</span>}
            {week.map((day, d) => {
              const i = w * 7 + d;
              return (
                <i
                  key={day[0]}
                  className="day"
                  data-i={i}
                  data-heat={heatOf(day[1])}
                  data-at={at === i || undefined}
                />
              );
            })}
          </div>
        ))}
      </div>
      <output className="tip">{at !== null && words(all[at])}</output>
    </figure>
  );
}
