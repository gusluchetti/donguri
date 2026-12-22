import { useRef, useState } from "react";
import { m } from "~/paraglide/messages";
import { softened } from "../entries.stats";

const W = 248;
const H = 120;
const PAD = 4;
const TOP = 6;
const BASE = H - 16;
const TICKS = [0, 20, 40, 60, 80, 100];

const x = (rating: number) => PAD + (rating / 100) * (W - 2 * PAD);

/** The ten a rating falls in: 0 to 9, 10 to 19, and 90 to 100 for the last. */
function tenOf(rating: number) {
  const index = Math.min(9, Math.floor(rating / 10));
  return { from: index * 10, to: index === 9 ? 100 : index * 10 + 9 };
}

type Point = readonly [x: number, y: number];

/**
 * A smooth line through points that never swings past them: where the line turns it lies flat,
 * and between two points it only rises or only falls (a monotone cubic).
 */
function curve(points: readonly Point[]): string {
  const rise = (i: number) => (points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0]);
  const lean = points.map((_, i) => {
    if (i === 0) return rise(0);
    if (i === points.length - 1) return rise(i - 1);
    const before = rise(i - 1);
    const after = rise(i);
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });
  return points
    .map(([px, py], i) => {
      if (i === 0) return `M${px.toFixed(1)} ${py.toFixed(1)}`;
      const [bx, by] = points[i - 1];
      const third = (px - bx) / 3;
      return `C${(bx + third).toFixed(1)} ${(by + lean[i - 1] * third).toFixed(1)} ${(px - third).toFixed(1)} ${(py - lean[i] * third).toFixed(1)} ${px.toFixed(1)} ${py.toFixed(1)}`;
    })
    .join("");
}

/**
 * Your ratings as two lines on one axis: how many titles sit at each rating, and under it the
 * average per rating across each ten. Both are drawn smooth: the counts softened a little first,
 * the averages as a curve through each ten's own. The pointer, or the arrow keys, pick a
 * rating and its numbers are written under the chart.
 */
export function RatingChart({ counts }: { counts: readonly number[] }) {
  const [at, setAt] = useState<number | null>(null);
  const soft = softened(counts);
  const max = Math.max(1, ...soft);
  const mostCommon = counts.indexOf(Math.max(...counts));
  const last = useRef(mostCommon);
  const y = (count: number) => BASE - (count / max) * (BASE - TOP);
  const meanOf = ({ from, to }: { from: number; to: number }) =>
    counts.slice(from, to + 1).reduce((a, b) => a + b, 0) / (to - from + 1);

  const exact = curve(soft.map((count, rating) => [x(rating), y(count)]));
  const tens = Array.from({ length: 10 }, (_, index) => {
    const ten = tenOf(index * 10);
    return [x((ten.from + ten.to) / 2), y(meanOf(ten))] as const satisfies Point;
  });
  const trend = curve(tens);

  const show = (rating: number) => {
    last.current = Math.max(0, Math.min(100, rating));
    setAt(last.current);
  };
  const ten = at === null ? null : tenOf(at);

  return (
    <figure className="gchart">
      <figcaption>
        <span>
          <i />
          {m.average_across_each_ten()}
        </span>
        <span>
          <i className="k2" />
          {m.titles_at_each_rating()}
        </span>
      </figcaption>
      <div
        role="slider"
        tabIndex={0}
        aria-label={m.rating_chart({ n: mostCommon })}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={at ?? last.current}
        aria-valuetext={m.rated_at({
          count: counts[at ?? last.current],
          rating: at ?? last.current,
        })}
        onFocus={() => show(last.current)}
        onBlur={() => setAt(null)}
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          show(last.current + (event.key === "ArrowLeft" ? -1 : 1));
        }}
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          width={W}
          height={H}
          aria-hidden="true"
          onPointerMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            const inChart = ((event.clientX - box.left) / box.width) * W;
            show(Math.round(((inChart - PAD) / (W - 2 * PAD)) * 100));
          }}
          onPointerLeave={() => setAt(null)}
        >
          <path className="axis" d={`M${PAD} ${BASE + 0.5}H${W - PAD}`} />
          {TICKS.map((tick) => (
            <text
              key={tick}
              x={x(tick).toFixed(1)}
              y={H - 3}
              textAnchor={tick === 0 ? "start" : tick === 100 ? "end" : "middle"}
            >
              {tick}
            </text>
          ))}
          <path className="exact" d={exact} />
          <path className="trend" d={trend} />
          {tens.map(([cx, cy]) => (
            <circle key={cx} className="tdot" cx={cx.toFixed(1)} cy={cy.toFixed(1)} r="2.5" />
          ))}
          {at !== null && (
            <>
              <path className="hair" d={`M${x(at).toFixed(1)} ${TOP}V${BASE}`} />
              <circle className="hdot" cx={x(at).toFixed(1)} cy={y(soft[at]).toFixed(1)} r="3.5" />
            </>
          )}
        </svg>
      </div>
      <output className="tip">
        {at !== null && ten && (
          <>
            <b>{m.titles_n({ count: counts[at] })}</b>{" "}
            {m.rated_line({
              rating: at,
              mean: meanOf(ten).toFixed(1),
              from: ten.from,
              to: ten.to,
            })}
          </>
        )}
      </output>
    </figure>
  );
}
