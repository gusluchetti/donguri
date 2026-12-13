import { cn } from "~/lib/cn";

type Item = { id: string; name: string; parentId?: string | null };

const CHIP = "text-xs font-mono py-1.5 px-2.5 sm:py-1 sm:px-2 border rounded-sm";
const FILLED = "bg-dg-elevated border-dg-border text-dg-text-secondary";
const QUIET = "border-dg-border-subtle text-dg-text-tertiary";

/** "+3" that lists the rest on hover, focus or tap. */
export function More({ names, className }: { names: string[]; className?: string }) {
  if (names.length === 0) return null;
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: focus is what opens the list on touch and keyboard
    <span tabIndex={0} className={cn("group relative cursor-default outline-none", className)}>
      +{names.length}
      <span className="hidden group-hover:flex group-focus:flex absolute top-full left-0 mt-1 z-20 flex-col gap-1 bg-dg-surface border border-dg-border rounded-sm p-1.5 shadow-lg min-w-max text-xs font-normal text-dg-text-secondary">
        {names.map((name) => (
          <span key={name} className="px-2 py-1">
            {name}
          </span>
        ))}
      </span>
    </span>
  );
}

/**
 * A row of chips. `quiet` draws them without a fill, for a second row that should not compete;
 * `max` shows that many and keeps the rest behind a "+N". A family ("PlayStation") is left out
 * when one of its members is in the row.
 */
export function Chips({ items, quiet, max }: { items: Item[]; quiet?: boolean; max?: number }) {
  const parents = new Set(items.map((i) => i.parentId));
  const shown = items.filter((i) => !parents.has(i.id));
  const style = cn(CHIP, quiet ? QUIET : FILLED);
  return (
    <div className="flex flex-wrap gap-1.5">
      {shown.slice(0, max).map((i) => (
        <span key={i.id} className={style}>
          {i.name}
        </span>
      ))}
      {max !== undefined && <More names={shown.slice(max).map((i) => i.name)} className={style} />}
    </div>
  );
}
