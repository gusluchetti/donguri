import { cn } from "~/lib/cn";

/** "+3" that lists the rest on hover, focus or tap. */
export function More({ names, className }: { names: string[]; className?: string }) {
  if (names.length === 0) return null;
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: focus is what opens the list on touch and keyboard
    <span tabIndex={0} className={cn("group relative cursor-default outline-none", className)}>
      +{names.length}
      <span className="hidden group-hover:flex group-focus:flex absolute top-full left-0 mt-1 z-20 flex-col gap-1 bg-surface border border-line rounded-sm p-1.5 shadow-lg min-w-max text-xs font-normal text-ink-2">
        {names.map((name) => (
          <span key={name} className="px-2 py-1">
            {name}
          </span>
        ))}
      </span>
    </span>
  );
}
