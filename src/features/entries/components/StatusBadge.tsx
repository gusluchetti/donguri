import { STATUS_LABELS, type StatusValue } from "~/features/entries/entries.tracking";
import { StatusIcon } from "./StatusIcon";

// A status is a word; it has no color of its own.
const color = "var(--color-ink-2)";

/** Clickable status indicator with icon + label. */
export function StatusBadge({
  status,
  compact,
  onClick,
}: {
  status: StatusValue;
  compact?: boolean;
  onClick?: () => void;
}) {
  const label = STATUS_LABELS[status];

  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 font-bold tracking-[0.08em] uppercase rounded-[2px] whitespace-nowrap relative"
      style={{
        fontSize: compact ? "9px" : "0.6875rem",
        color,
        border: compact ? `1.5px solid ${color}` : `2px solid ${color}`,
        padding: compact ? "1px 6px 0" : "4px 12px 3px",
        cursor: onClick ? "pointer" : "default",
      }}
    >
      <span
        className="absolute pointer-events-none"
        style={{
          inset: compact ? 1 : 2.5,
          border: `0.5px solid ${color}`,
          opacity: 0.25,
        }}
      />
      <StatusIcon status={status} size={compact ? 8 : 10} />
      {label}
    </button>
  );
}
