import type { Icon as IconType, IconWeight } from "@phosphor-icons/react";
import { Archive, Check, CircleDashed, Play } from "@phosphor-icons/react";
import type { StatusValue } from "~/features/entries/entries.tracking";

const STATUS_ICON_MAP: Record<StatusValue, { Icon: IconType; weight: IconWeight }> = {
  planned: { Icon: CircleDashed, weight: "bold" },
  started: { Icon: Play, weight: "fill" },
  done: { Icon: Check, weight: "bold" },
  archived: { Icon: Archive, weight: "bold" },
};

export function StatusIcon({ status, size = 10 }: { status: StatusValue; size?: number }) {
  const entry = STATUS_ICON_MAP[status];
  if (!entry) return null;
  const { Icon, weight } = entry;
  return <Icon size={size} weight={weight} className="shrink-0" />;
}
