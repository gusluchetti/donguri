import type { ReactNode } from "react";
import { cn } from "~/lib/cn";

/** A row of figures, each under its word. Four to a row, or `three`. */
export function Figures({
  figures,
  three,
}: {
  figures: readonly (readonly [label: string, value: ReactNode])[];
  three?: boolean;
}) {
  return (
    <dl className={cn("stats", three && "three")}>
      {figures.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
