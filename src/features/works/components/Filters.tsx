import { X } from "@phosphor-icons/react/dist/csr/X";
import { useState } from "react";
import { Button } from "~/components/Button";
import { Field } from "~/components/Field";
import { STATUS_LABELS, STATUS_ORDER, type StatusValue } from "~/features/entries/entries.tracking";
import { genreName } from "~/features/works/genre-words";
import {
  type FilterSearch,
  filtersFrom,
  NO_FILTERS,
  type Span,
  spanLabel,
  spanParam,
} from "~/features/works/works.filters";
import { mediaTypeLabel } from "~/features/works/works.format";
import { FILTER_TYPES, type FilterType } from "~/features/works/works.view";
import { m } from "~/paraglide/messages";

type Change = (change: Partial<FilterSearch>) => void;

/** Two numbers, from and to. What is typed counts once the field is left, or Enter is pressed. */
function SpanFields({
  label,
  min,
  max,
  value,
  onChange,
}: {
  label: string;
  min: number;
  max: number;
  value: Span | null;
  onChange: (span: Span) => void;
}) {
  const end = (at: 0 | 1, name: string) => {
    const settle = (input: HTMLInputElement) => {
      const typed = input.valueAsNumber;
      const next = Number.isNaN(typed) ? null : Math.min(max, Math.max(min, Math.round(typed)));
      if (next === (value?.[at] ?? null)) return;
      const other = value?.[1 - at] ?? null;
      const span: Span = at === 0 ? [next, other] : [other, next];
      // Typed the wrong way round: the same span.
      const [a, b] = span;
      onChange(a !== null && b !== null && a > b ? [b, a] : span);
    };
    return (
      <Field
        // Taken off from its chip, the field empties. Both ends may hold the same number.
        key={`${name} ${value?.[at]}`}
        type="number"
        inputMode="numeric"
        className="w-20"
        aria-label={`${label} ${name}`}
        min={min}
        max={max}
        defaultValue={value?.[at] ?? ""}
        onBlur={(event) => settle(event.target)}
        onKeyDown={(event) => {
          if (event.key === "Enter") settle(event.currentTarget);
        }}
      />
    );
  };
  return (
    <span className="flex items-center gap-2">
      <span className="meta">{label}</span>
      {end(0, m.from())}
      <span aria-hidden="true">–</span>
      {end(1, m.to())}
    </span>
  );
}

/** The fields to narrow a list with, in one row that wraps. */
function FilterFields({
  search,
  onChange,
  genres,
  types,
  mine,
}: {
  search: FilterSearch;
  onChange: Change;
  genres: { id: string; name: string }[];
  types?: readonly FilterType[];
  mine?: "status and rating" | "rating";
}) {
  const filters = filtersFrom(search);
  const left = genres.filter((genre) => !filters.genres.includes(genre.id));
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2">
      {types && (
        <select
          className="field"
          aria-label={m.type_2()}
          value={filters.type ?? ""}
          onChange={(event) => onChange({ type: (event.target.value as FilterType) || undefined })}
        >
          <option value="">{m.type_2()}</option>
          {types.map((type) => (
            <option key={type} value={type}>
              {mediaTypeLabel(type)}
            </option>
          ))}
        </select>
      )}
      {/* Each pick is one more genre a title must have; the chips show those picked. */}
      <select
        className="field"
        aria-label={m.genre()}
        value=""
        onChange={(event) =>
          onChange({ genre: [...filters.genres, event.target.value].slice(-10).join(".") })
        }
      >
        <option value="">{m.genre()}</option>
        {left.map((genre) => (
          <option key={genre.id} value={genre.id}>
            {genre.name}
          </option>
        ))}
      </select>
      <SpanFields
        label={m.year()}
        min={0}
        max={9999}
        value={filters.years}
        onChange={(span) => onChange({ year: spanParam(span) })}
      />
      {mine && (
        <SpanFields
          label={m.your_rating()}
          min={0}
          max={100}
          value={filters.ratings}
          onChange={(span) => onChange({ rating: spanParam(span) })}
        />
      )}
      {mine === "status and rating" && (
        <select
          className="field"
          aria-label={m.your_status()}
          value={filters.status ?? ""}
          onChange={(event) =>
            onChange({ status: (event.target.value as StatusValue) || undefined })
          }
        >
          <option value="">{m.your_status()}</option>
          {STATUS_ORDER.map((status) => (
            <option key={status} value={status}>
              {STATUS_LABELS[status]}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

/**
 * The filters of a list: `button` opens the fields, for the page's toolbar; `row` holds them,
 * under it, and a chip for each filter that is on, which takes it off.
 */
export function useFilters(props: {
  search: FilterSearch;
  onChange: Change;
  /** The genres to pick from. */
  genres: { id: string; name: string }[];
  /** The kinds to pick from, where no tabs do that. */
  types?: readonly FilterType[];
  /** What of the reader's own to filter by; absent when signed out. */
  mine?: "status and rating" | "rating";
}) {
  const { search, onChange, types, mine } = props;
  const [open, setOpen] = useState(false);
  const filters = filtersFrom(search);
  const statusHere = mine === "status and rating";

  const chips: { key: string; label: string; off: Partial<FilterSearch> }[] = [];
  if (types && filters.type) {
    chips.push({ key: "type", label: mediaTypeLabel(filters.type), off: { type: undefined } });
  }
  for (const genre of filters.genres) {
    const rest = filters.genres.filter((other) => other !== genre);
    chips.push({
      key: genre,
      label: genreName(genre),
      off: { genre: rest.join(".") || undefined },
    });
  }
  if (filters.years) {
    chips.push({ key: "year", label: spanLabel(filters.years), off: { year: undefined } });
  }
  if (filters.ratings) {
    const label = m.rating_span({ span: spanLabel(filters.ratings).toLowerCase() });
    chips.push({ key: "rating", label, off: { rating: undefined } });
  }
  if (statusHere && filters.status) {
    chips.push({ key: "status", label: STATUS_LABELS[filters.status], off: { status: undefined } });
  }
  const clear = () =>
    onChange({
      ...NO_FILTERS,
      ...(types && { type: undefined }),
      ...(statusHere && { status: undefined }),
    });

  return {
    /** How many are on. */
    count: chips.length,
    clear,
    button: (
      <button
        type="button"
        className="linklike text-meta"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? m.hide_filters() : m.filters()}
      </button>
    ),
    row: (
      <>
        {open && <FilterFields {...props} />}
        {chips.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 py-2">
            {chips.map((chip) => (
              <Button
                key={chip.key}
                size="small"
                title={m.remove_x({ what: chip.label })}
                onClick={() => onChange(chip.off)}
              >
                {chip.label}
                <X size={12} />
              </Button>
            ))}
            <button type="button" className="linklike text-meta" onClick={clear}>
              {m.clear_all()}
            </button>
          </div>
        )}
      </>
    ),
  };
}

/** The kinds, in the order the tabs have them, that a list has titles of. */
export const typesIn = (types: Iterable<string>): FilterType[] => {
  const present = new Set(types);
  return FILTER_TYPES.filter((type) => present.has(type));
};
