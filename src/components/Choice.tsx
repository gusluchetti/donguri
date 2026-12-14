import { cn } from "~/lib/cn";

type Option<T extends string> = { value: T; label: React.ReactNode };

/**
 * One of a few, side by side (the design's "segment"): a status, a kind, a view. Arrow keys
 * move the choice, as in any group of radio buttons.
 */
export function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled,
  size,
  className,
}: {
  /** What is being chosen, for a screen reader: "Status". */
  label: string;
  options: readonly Option<T>[];
  value: T | null;
  onChange: (value: T) => void;
  disabled?: boolean;
  /** For a choice in a toolbar, beside tabs or a heading. */
  size?: "small";
  className?: string;
}) {
  const move = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const at = options.findIndex((o) => o.value === value);
    const next = options[(Math.max(at, 0) + step + options.length) % options.length];
    onChange(next.value);
    const buttons = e.currentTarget.querySelectorAll<HTMLButtonElement>("button");
    buttons[options.indexOf(next)]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn("seg", size === "small" && "seg-small", className)}
      onKeyDown={move}
    >
      {options.map((option, i) => {
        const checked = option.value === value;
        return (
          // biome-ignore lint/a11y/useSemanticElements: a segment is a button that acts as a radio; an input cannot hold the raised look.
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={checked}
            // One stop for the Tab key: the chosen one, or the first when nothing is chosen.
            tabIndex={checked || (value === null && i === 0) ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
