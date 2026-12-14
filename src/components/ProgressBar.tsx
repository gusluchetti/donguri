import { cn } from "~/lib/cn";

/** How far along, as a bar: episodes watched of a season, titles done of a year. */
export function ProgressBar({
  value,
  max,
  className,
}: {
  value: number;
  max: number;
  className?: string;
}) {
  const percent = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <span
      className={cn("pbar", className)}
      role="progressbar"
      aria-valuenow={Math.round(percent)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <i style={{ width: `${percent.toFixed(1)}%` }} />
    </span>
  );
}
