import { SectionHeading } from "~/components/SectionHeading";
import { m } from "~/paraglide/messages";
import { MonthChart } from "./MonthChart";

/** How many titles were completed each month. */
export function CompleteByMonth({
  months,
}: {
  months: readonly { month: string; finished: number }[];
}) {
  const most = Math.max(1, ...months.map(({ finished }) => finished));
  return (
    <section className="mt-4">
      <SectionHeading>{m.complete_by_month()}</SectionHeading>
      <MonthChart
        label={m.complete_by_month()}
        months={months.map(({ month }) => month)}
        values={months.map(({ finished }) => finished)}
        max={most}
        top={String(most)}
        read={(i) => m.n_complete({ count: months[i].finished })}
      />
    </section>
  );
}
