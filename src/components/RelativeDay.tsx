import { useEffect, useState } from "react";
import { relativeDay } from "~/lib/relative-day";

/**
 * "3 days ago" for a date. Empty on the server and while hydrating, since the server's clock
 * and time zone are not the reader's; the words arrive in the next render.
 */
export function RelativeDay({ date }: { date: Date | string | null }) {
  const [text, setText] = useState("");
  useEffect(() => {
    setText(date ? relativeDay(date) : "");
  }, [date]);
  return <>{text}</>;
}
