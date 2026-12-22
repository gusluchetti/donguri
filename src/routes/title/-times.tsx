import { X } from "@phosphor-icons/react/dist/csr/X";
import { Button } from "~/components/Button";
import { Field } from "~/components/Field";
import { SectionHeading } from "~/components/SectionHeading";
import { type Time, tidyTime, todayISO } from "~/features/entries/entries.tracking";

/** Each time through a title, newest first: its days and its rating, to put right by hand. */
export function Times({
  times,
  oneSitting,
  onChange,
}: {
  times: Time[];
  oneSitting: boolean;
  onChange: (times: Time[]) => void;
}) {
  const today = todayISO();
  const change = (at: number, fields: Partial<Time>) =>
    onChange(times.map((time, i) => (i === at ? tidyTime({ ...time, ...fields }) : time)));
  const rows = times.map((time, at) => ({ time, at })).reverse();

  return (
    <section className="mt-6">
      <SectionHeading>Times</SectionHeading>
      <table className="rt tight">
        <thead>
          <tr>
            <th className="num w-px">No.</th>
            {!oneSitting && <th>Started</th>}
            <th>Done</th>
            <th className="num">Rating</th>
            {times.length > 1 && (
              <th className="w-px">
                <span className="sr-only">Remove</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ time, at }) => (
            <tr key={at}>
              <td className="num">{at + 1}</td>
              {!oneSitting && (
                <td>
                  <Field
                    type="date"
                    aria-label={`Time ${at + 1} started`}
                    value={time.startedOn ?? ""}
                    max={time.finishedOn ?? today}
                    onChange={(e) => change(at, { startedOn: e.target.value || undefined })}
                  />
                </td>
              )}
              <td>
                {time.done ? (
                  <Field
                    type="date"
                    aria-label={`Time ${at + 1} done`}
                    value={time.finishedOn ?? ""}
                    min={time.startedOn}
                    max={today}
                    onChange={(e) => change(at, { finishedOn: e.target.value || undefined })}
                  />
                ) : (
                  "–"
                )}
              </td>
              <td className="num">
                <Field
                  type="number"
                  className="w-16"
                  aria-label={`Time ${at + 1} rating`}
                  min={0}
                  max={100}
                  value={time.rating ?? ""}
                  onChange={(e) => {
                    const rating = Math.min(100, Math.max(0, Math.round(e.target.valueAsNumber)));
                    change(at, { rating: Number.isNaN(rating) ? undefined : rating });
                  }}
                />
              </td>
              {times.length > 1 && (
                <td>
                  <Button
                    size="small"
                    icon
                    title={`Remove time ${at + 1}`}
                    onClick={() => onChange(times.filter((_, i) => i !== at))}
                  >
                    <X size={12} />
                  </Button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
