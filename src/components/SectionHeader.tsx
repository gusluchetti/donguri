export function SectionHeader({
  label,
  color,
  count,
  icon,
}: {
  label: string;
  color: string;
  count: number | string;
  icon: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2 py-4 pb-2">
      <div className="w-[2.5px] h-[18px] rounded-sm shrink-0" style={{ background: color }} />
      <span
        className="text-xs font-bold tracking-[0.1em] uppercase inline-flex items-center gap-1"
        style={{ color }}
      >
        {icon} {label}
      </span>
      <span className="text-[0.625rem] text-ink-3 tabular-nums">{count}</span>
      <div
        className="flex-1 h-px"
        style={{
          background: `linear-gradient(90deg, ${color}28, transparent)`,
        }}
      />
    </div>
  );
}
