import { queryOptions, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import * as z from "zod/mini";
import { Button } from "~/components/Button";
import { PageScroll } from "~/components/PageScroll";
import { SectionHeading } from "~/components/SectionHeading";
import { authOptions } from "~/features/auth/auth.queries";
import { money, PLAN_WORDS, type Plan } from "~/features/plus/plus";
import { buyPlus, getMyPlus, managePlus } from "~/features/plus/plus.functions";
import { pageTitle } from "~/lib/og";
import { formatPartialDate } from "~/lib/partial-date";

const plusOptions = () =>
  queryOptions({ queryKey: ["user", "plus"], queryFn: () => getMyPlus(), staleTime: 60_000 });

export const Route = createFileRoute("/_authenticated/plus")({
  /** `paid` is on the address Creem sends a buyer back to. */
  validateSearch: z.object({ paid: z.catch(z.optional(z.boolean()), undefined) }),
  loader: async ({ context }) => {
    if (!(await context.queryClient.ensureQueryData(plusOptions()))) throw notFound();
  },
  head: () => ({ meta: [{ title: pageTitle("Plus") }] }),
  component: PlusPage,
});

const INCLUDED = [
  "Stats on your ratings, genres and habits",
  "Year in review",
  "Three more themes: Warm Paper, Midnight, Forest",
  "Three more sound packs",
];

/** Creem's word of a payment comes a moment after its buyer does: ask until it is here. */
function useArrival(waiting: boolean) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { data } = useQuery({ ...plusOptions(), refetchInterval: waiting ? 2000 : false });
  const arrived = !!data?.mine;
  useEffect(() => {
    if (!arrived || !waiting) return;
    // The session says who has Plus: read it again, and draw every page by it.
    queryClient.fetchQuery({ ...authOptions(), staleTime: 0 }).then(() => router.invalidate());
  }, [arrived, waiting, queryClient, router]);
  return arrived;
}

function PlusPage() {
  const { paid } = Route.useSearch();
  const { data } = useSuspenseQuery(plusOptions());
  const arrived = useArrival(!!paid);
  const [going, setGoing] = useState<Plan | "manage" | null>(null);
  const [failed, setFailed] = useState(false);
  if (!data) return null;
  const { offers, mine } = data;

  const goTo = async (what: Plan | "manage") => {
    setGoing(what);
    setFailed(false);
    try {
      window.location.href = await (what === "manage"
        ? managePlus()
        : buyPlus({ data: { plan: what } }));
    } catch {
      setFailed(true);
      setGoing(null);
    }
  };

  return (
    <PageScroll>
      <div className="page max-w-[640px] py-4 sm:py-6">
        <h1 className="page-title">donguri Plus</h1>
        <ul className="mini mt-2">
          {INCLUDED.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <p className="meta m-0 mt-2">Tracking, import, export and sync are free for everyone.</p>

        {mine ? (
          <section className="mt-6">
            <SectionHeading>Your plan</SectionHeading>
            <p className="m-0 mt-2">
              <b>{PLAN_WORDS[mine.plan].name}</b>
              {mine.until &&
                ` · ${mine.ending ? "ends" : "renews"} ${formatPartialDate(mine.until, "day")}`}
            </p>
            <Button className="mt-3" disabled={going !== null} onClick={() => goTo("manage")}>
              {mine.plan === "lifetime" ? "Receipts" : "Manage or cancel"}
            </Button>
          </section>
        ) : paid && !arrived ? (
          <p className="m-0 mt-6">
            <span className="dg-ellipsis">Waiting for the payment to arrive</span>
          </p>
        ) : (
          <section className="mt-6">
            <SectionHeading>Plans</SectionHeading>
            {offers.map(({ plan, price, currency }, i) => (
              <div key={plan} className="pack">
                <span>
                  <b>{PLAN_WORDS[plan].name}</b> · {money(price, currency)} {PLAN_WORDS[plan].per}
                </span>
                <Button
                  size="small"
                  variant={i === 0 ? "primary" : undefined}
                  aria-label={`Buy ${PLAN_WORDS[plan].name}`}
                  disabled={going !== null}
                  onClick={() => goTo(plan)}
                >
                  Buy
                </Button>
              </div>
            ))}
            <p className="meta m-0 mt-2">
              Sold by Creem, which adds sales tax where it is due. Cancel any time.{" "}
              <Link to="/privacy">Privacy</Link>
            </p>
          </section>
        )}
        {failed && <p className="m-0 mt-2">Could not reach the shop. Try again.</p>}
      </div>
    </PageScroll>
  );
}
