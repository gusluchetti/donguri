import { queryOptions, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import * as z from "zod/mini";
import { Button } from "~/components/Button";
import { PageScroll } from "~/components/PageScroll";
import { SectionHeading } from "~/components/SectionHeading";
import { authOptions } from "~/features/account/account.queries";
import { money, PLAN_WORDS, type Plan } from "~/features/plus/plus";
import { buyPlus, getMyPlus, managePlus } from "~/features/plus/plus.functions";
import { pageTitle } from "~/lib/og";
import { formatPartialDate } from "~/lib/partial-date";
import { m } from "~/paraglide/messages";

const plusOptions = () =>
  queryOptions({ queryKey: ["user", "plus"], queryFn: () => getMyPlus(), staleTime: 60_000 });

export const Route = createFileRoute("/_authenticated/plus")({
  /** `paid` is on the address Creem sends a buyer back to. */
  validateSearch: z.object({ paid: z.catch(z.optional(z.boolean()), undefined) }),
  loader: ({ context }) => context.queryClient.ensureQueryData(plusOptions()),
  head: () => ({ meta: [{ title: pageTitle(m.plus()) }] }),
  component: PlusPage,
});

const included = (yearIsFree: boolean) => [
  m.stats_on_your_ratings_genres_and(),
  yearIsFree ? m.year_in_review_free_for_now() : m.year_in_review(),
  m.three_more_themes_warm_paper_midnight(),
  m.three_more_sound_packs(),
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
  const { selling, offers, mine, yearIsFree } = data;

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
      <div className="page py-4 sm:py-6">
        <h1 className="page-title">{m.donguri_plus()}</h1>
        <div className="split">
          <section className="mt-4">
            <SectionHeading>{m.extras()}</SectionHeading>
            <ul className="mini">
              {included(yearIsFree).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p className="meta m-0 mt-2">{m.tracking_import_and_export_are_free()}</p>
          </section>
          {mine ? (
            <section className="mt-4">
              <SectionHeading>{m.your_plan()}</SectionHeading>
              <p className="m-0 mt-2">
                <b>{PLAN_WORDS[mine.plan].name}</b>
                {mine.until &&
                  ` · ${(mine.ending ? m.ends_on : m.renews_on)({ date: formatPartialDate(mine.until, "day") })}`}
              </p>
              {selling && (
                <Button className="mt-3" disabled={going !== null} onClick={() => goTo("manage")}>
                  {mine.plan === "lifetime" ? m.receipts() : m.manage_or_cancel()}
                </Button>
              )}
            </section>
          ) : paid && !arrived ? (
            <p className="m-0 mt-4">
              <span className="dg-ellipsis">{m.waiting_for_the_payment_to_arrive()}</span>
            </p>
          ) : (
            <section className="mt-4">
              <SectionHeading end={!selling && m.soon()}>{m.plans()}</SectionHeading>
              {offers.map(({ plan, price, currency }, i) => (
                <div key={plan} className="pack">
                  <span>
                    <b>{PLAN_WORDS[plan].name}</b>
                    {price !== null && ` · ${money(price, currency)} ${PLAN_WORDS[plan].per}`}
                  </span>
                  <Button
                    size="small"
                    variant={i === 0 ? "primary" : undefined}
                    aria-label={m.buy_x({ plan: PLAN_WORDS[plan].name })}
                    disabled={!selling || going !== null}
                    onClick={() => goTo(plan)}
                  >
                    {m.one_time_buy()}
                  </Button>
                </div>
              ))}
              {selling && (
                <p className="meta m-0 mt-2">
                  {m.sold_by_creem_which_adds_sales()} <Link to="/privacy">{m.privacy()}</Link>
                </p>
              )}
            </section>
          )}
        </div>
        {failed && <p className="m-0 mt-2">{m.could_not_reach_the_shop_try()}</p>}
      </div>
    </PageScroll>
  );
}
