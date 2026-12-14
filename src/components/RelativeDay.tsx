import { useEffect, useState } from "react";
import { relativeDay } from "~/lib/relative-day";

/**
 * "3 days ago" for a date. Empty on the server and while hydrating, since the server's clock
 * and time zone are not the reader's; the words arrive in the next render.
 */
export function RelativeDay({
  date,
  words = relativeDay,
}: {
  date: Date | string | null;
  /** How the time is said: "3 days ago" unless told otherwise (`howLong` says "3 days"). */
  words?: (date: Date | string) => string;
}) {
  const [text, setText] = useState("");
  useEffect(() => {
    setText(date ? words(date) : "");
  }, [date, words]);
  return <>{text}</>;
}
