import { cn } from "~/lib/cn";

/**
 * A section's heading: serif, on a rule, with whatever belongs at the far end of the rule (a
 * count, an "All 23" link).
 */
export function SectionHeading({
  children,
  end,
  className,
}: {
  children: React.ReactNode;
  end?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mh", className)}>
      <h2>{children}</h2>
      {end != null && <span className="tabular-nums">{end}</span>}
    </div>
  );
}
