import { cn } from "~/lib/cn";

type Tab<T extends string> = { value: T; label: string; count?: number };

/**
 * One list seen several ways: every kind or one of them, every status or one. The chosen tab
 * is underlined in the action color; a tab can carry how many it holds, but "All" does not:
 * "All 6" reads as a phrase.
 */
export function Tabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
  className,
}: {
  /** What the tabs divide, for a screen reader: "Kind". */
  label: string;
  tabs: readonly Tab<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div role="tablist" aria-label={label} className={cn("tabs", className)}>
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          role="tab"
          aria-selected={tab.value === value}
          onClick={() => onChange(tab.value)}
        >
          {tab.label}
          {tab.count != null && tab.value !== "all" && <span className="n"> {tab.count}</span>}
        </button>
      ))}
    </div>
  );
}
