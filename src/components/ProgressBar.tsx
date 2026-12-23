import { cn } from "~/lib/cn";

/** How far along, as a bar: episodes watched of a season, titles complete of a series. */
export function ProgressBar({
  label,
  value,
  max,
  className,
}: {
  /** What is being counted, for a reader who cannot see the bar: "Episodes watched". */
  label: string;
  value: number;
  max: number;
  className?: string;
}) {
  const percent = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <span
      className={cn("pbar", className)}
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(percent)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <i style={{ width: `${percent.toFixed(1)}%` }} />
    </span>
  );
}
