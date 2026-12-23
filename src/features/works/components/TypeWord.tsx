import { WORK_TYPES } from "~/db/words";
import { typeLabel, typePlural } from "~/features/works/works.format";

/** What `data-kind` on an element says, for the type's color. An album wears the color of music. */
export const kindOf = (type: string): string => (type === "album" ? "music" : type);

/** A title's type as a word in its color: "Movie", "TV", "Anime", "Book". Never a pill. */
export function TypeWord({ type }: { type: string }) {
  return (
    <span className="kind" data-kind={kindOf(type)}>
      {typeLabel(type)}
    </span>
  );
}

/** The first four are always shown; a later kind has a bar once the catalog holds one of it. */
const ALWAYS = 4;

/** How many titles of each kind, as bars: the longest is the largest count. */
export function TypeBars({ counts }: { counts: Record<string, number> }) {
  const rows = WORK_TYPES.filter((type, index) => index < ALWAYS || (counts[type] ?? 0) > 0);
  const max = Math.max(1, ...rows.map((type) => counts[type] ?? 0));
  return (
    <dl className="kinds">
      {rows.map((type) => {
        const count = counts[type] ?? 0;
        return (
          <div key={type} data-kind={kindOf(type)}>
            <dt>{typePlural(type)}</dt>
            <dd>
              <i style={{ width: `${((count / max) * 100).toFixed(0)}%` }} />
              <span>{count}</span>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
