const ago = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;

/** How long ago a day was, in plain words: "today", "yesterday", "5 days ago", "3 months ago". */
export function relativeDay(then: Date | string, now: Date = new Date()): string {
  const days = Math.floor((now.getTime() - new Date(then).getTime()) / 86_400_000);
  if (days < 1) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return ago(days, "day");
  if (days < 61) return ago(Math.floor(days / 7), "week");
  if (days < 365) return ago(Math.floor(days / 30.44), "month");
  return ago(Math.floor(days / 365.25) || 1, "year");
}
