import { useRef, useState } from "react";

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

/**
 * Your ratings as two lines on one axis: how many titles sit at each rating, and under it the
 * average per rating across each ten, a little rounded. The pointer, or the arrow keys, pick a
 * rating and its numbers are written under the chart.
 */
export function RatingChart({ counts }: { counts: readonly number[] }) {
  const [at, setAt] = useState<number | null>(null);
  const max = Math.max(1, ...counts);
  const mostCommon = counts.indexOf(Math.max(...counts));
  const last = useRef(mostCommon);
  const y = (count: number) => BASE - (count / max) * (BASE - TOP);
  const meanOf = ({ from, to }: { from: number; to: number }) =>
    counts.slice(from, to + 1).reduce((a, b) => a + b, 0) / (to - from + 1);

  const exact = counts
    .map((count, rating) => `${rating ? "L" : "M"}${x(rating).toFixed(1)} ${y(count).toFixed(1)}`)
    .join("");
  const tens = Array.from({ length: 10 }, (_, index) => {
    const ten = tenOf(index * 10);
    return [x((ten.from + ten.to) / 2), y(meanOf(ten))] as const;
  });
  // Rounded a little: each stretch bends toward its neighbors, and never dips under the axis.
  const BEND = 0.1;
  const trend = tens
    .map((point, i) => {
      if (i === 0) return `M${point[0].toFixed(1)} ${point[1].toFixed(1)}`;
      const before = tens[i - 1];
      const earlier = tens[i - 2] ?? before;
      const after = tens[i + 1] ?? point;
      const c1 = [
        before[0] + (point[0] - earlier[0]) * BEND,
        Math.min(BASE, before[1] + (point[1] - earlier[1]) * BEND),
      ];
      const c2 = [
        point[0] - (after[0] - before[0]) * BEND,
        Math.min(BASE, point[1] - (after[1] - before[1]) * BEND),
      ];
      return `C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${point[0].toFixed(1)} ${point[1].toFixed(1)}`;
    })
    .join("");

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
          Average across each ten
        </span>
        <span>
          <i className="k2" />
          Titles at each rating
        </span>
      </figcaption>
      <div
        role="slider"
        tabIndex={0}
        aria-label={`Your ratings from 0 to 100. The most common rating is ${mostCommon}.`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={at ?? last.current}
        aria-valuetext={`${counts[at ?? last.current]} rated ${at ?? last.current}`}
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
              <circle
                className="hdot"
                cx={x(at).toFixed(1)}
                cy={y(counts[at]).toFixed(1)}
                r="3.5"
              />
            </>
          )}
        </svg>
      </div>
      <output className="tip">
        {at !== null && ten && (
          <>
            <b>
              {counts[at]} {counts[at] === 1 ? "title" : "titles"}
            </b>{" "}
            rated {at} · {meanOf(ten).toFixed(1)} a rating from {ten.from} to {ten.to}
          </>
        )}
      </output>
    </figure>
  );
}
