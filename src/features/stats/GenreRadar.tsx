import type { GenreFigure } from "~/features/entries/entries.stats";

const W = 300;
const H = 210;
const R = 78;
/** A shape needs three corners, and more than eight names do not fit around it. */
const FEWEST = 3;
export const RADAR_GENRES = 8;

const corner = (index: number, count: number, reach: number) => {
  const angle = (index / count) * 2 * Math.PI - Math.PI / 2;
  return [W / 2 + Math.cos(angle) * R * reach, H / 2 + Math.sin(angle) * R * reach] as const;
};
const shape = (reaches: readonly number[]) =>
  `M${reaches
    .map((reach, i) => corner(i, reaches.length, reach).map((n) => n.toFixed(1)))
    .map((point) => point.join(" "))
    .join("L")}Z`;

/** The most common genres as one shape: the further out a corner, the more titles have it. */
export function GenreRadar({ genres }: { genres: readonly GenreFigure[] }) {
  const shown = genres.slice(0, RADAR_GENRES);
  if (shown.length < FEWEST) return null;
  const most = shown[0].count;
  return (
    <figure className="gchart">
      {/* The table under it says the same in numbers. */}
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true">
        {[1 / 3, 2 / 3, 1].map((reach) => (
          <path key={reach} className="ring" d={shape(shown.map(() => reach))} />
        ))}
        <path className="shape" d={shape(shown.map((genre) => genre.count / most))} />
        {shown.map((genre, i) => {
          const [x, y] = corner(i, shown.length, 1.13);
          const side = Math.abs(x - W / 2) < 4 ? "middle" : x > W / 2 ? "start" : "end";
          return (
            <text key={genre.id} x={x.toFixed(1)} y={(y + 4).toFixed(1)} textAnchor={side}>
              {genre.name}
            </text>
          );
        })}
      </svg>
    </figure>
  );
}
