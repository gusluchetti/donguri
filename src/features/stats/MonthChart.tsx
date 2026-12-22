import { formatWrittenDate } from "~/lib/partial-date";
import { usePick } from "./use-pick";

/**
 * One figure a month, as bars from nothing or as a line. The pointer or the arrow keys pick a
 * month, and `read` words it under the chart.
 */
export function MonthChart({
  label,
  months,
  values,
  max,
  top,
  line = false,
  read,
}: {
  label: string;
  /** "2026-03", oldest first. */
  months: readonly string[];
  /** Null where there is nothing to draw yet. */
  values: readonly (number | null)[];
  max: number;
  /** What the top of the chart stands for: "12", "100%". */
  top: string;
  line?: boolean;
  read: (index: number) => string;
}) {
  const { at, pick, current, props } = usePick(months.length);
  const height = (value: number) => (value / Math.max(1, max)) * 100;
  const x = (index: number) => ((index + 0.5) / months.length) * 100;
  const points = values.flatMap((value, i) =>
    value === null ? [] : [`${x(i).toFixed(2)} ${(100 - height(value)).toFixed(2)}`],
  );
  return (
    <figure className="gchart months">
      <div className="top" aria-hidden="true">
        {top}
      </div>
      <div
        {...props}
        role="slider"
        tabIndex={0}
        aria-valuemin={0}
        aria-valuemax={months.length - 1}
        aria-valuenow={current}
        className="plot"
        aria-label={label}
        aria-valuetext={`${formatWrittenDate(months[current])}: ${read(current)}`}
        onPointerMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          pick(Math.floor(((event.clientX - box.left) / box.width) * months.length));
        }}
      >
        {line && points.length > 0 ? (
          <>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <path className="trend" d={`M${points.join("L")}`} />
              {/* The last month as a dot, so that a first month alone is seen too. */}
              <path className="now" d={`M${points.at(-1)}h0`} />
            </svg>
            {at !== null && <b style={{ left: `${x(at)}%` }} />}
          </>
        ) : (
          values.map((value, i) => (
            <i
              key={months[i]}
              data-at={at === i || undefined}
              style={{ height: `${height(value ?? 0).toFixed(1)}%` }}
            />
          ))
        )}
      </div>
      <div className="ends" aria-hidden="true">
        <span>{formatWrittenDate(months[0])}</span>
        <span>{formatWrittenDate(months[months.length - 1])}</span>
      </div>
      <output className="tip">
        {at !== null && (
          <>
            <b>{read(at)}</b> · {formatWrittenDate(months[at])}
          </>
        )}
      </output>
    </figure>
  );
}
