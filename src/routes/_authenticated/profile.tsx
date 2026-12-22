import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { clear } from "idb-keyval";
import { useMemo, useState } from "react";
import { Button } from "~/components/Button";
import { LinkButton } from "~/components/LinkButton";
import { PageScroll } from "~/components/PageScroll";
import { RelativeDay } from "~/components/RelativeDay";
import { SectionHeading } from "~/components/SectionHeading";
import { daysInARow } from "~/features/activity/activity";
import { activityOptions } from "~/features/activity/activity.queries";
import { logout } from "~/features/auth/auth.functions";
import {
  EntryTitleCell,
  EntryWall,
  entryLink,
  entryTitle,
  entryType,
} from "~/features/entries/components/EntryTitleCell";
import { RatingChart } from "~/features/entries/components/RatingChart";
import { watchlistOptions } from "~/features/entries/entries.queries";
import { averageRating, doneIn, kindCounts, ratingCounts } from "~/features/entries/entries.stats";
import { STATUS_LABELS } from "~/features/entries/entries.tracking";
import { profileDataOptions } from "~/features/profile/profile.queries";
import { ShareDialog } from "~/features/profile/ShareDialog";
import { shortHandle } from "~/features/profile/share";
import { KindBars } from "~/features/works/components/KindWord";
import { mediaTypeLabel } from "~/features/works/works.format";
import { ogTags, pageTitle } from "~/lib/og";
import { howLong } from "~/lib/relative-day";

export const Route = createFileRoute("/_authenticated/profile")({
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.prefetchQuery(profileDataOptions()),
      context.queryClient.prefetchQuery(watchlistOptions()),
      context.queryClient.prefetchQuery(activityOptions()),
    ]);
    return {};
  },
  staleTime: 5 * 60 * 1000,
  head: () => ({
    meta: [
      { title: pageTitle("Profile") },
      ...ogTags({
        title: pageTitle("Profile"),
        description: "Your figures and what you logged last.",
        path: "/profile",
      }),
    ],
  }),
  component: ProfilePage,
});

/** How many of the best rated, and of the last logged, the page shows. */
const BEST_SHOWN = 24;
const WAITING_SHOWN = 4;
const RECENT_SHOWN = 10;

const SIGNED_IN_WITH: Record<string, string> = {
  atproto: "Bluesky",
  google: "Google",
  github: "GitHub",
};

async function signOut() {
  await logout();
  clear();
  window.location.href = "/";
}

function ProfilePage() {
  const { data: user } = useSuspenseQuery(profileDataOptions());
  const { data: entries } = useSuspenseQuery(watchlistOptions());
  const { streak } = useSuspenseQuery(activityOptions()).data;
  const [sharing, setSharing] = useState(false);

  const figures = useMemo(() => {
    const done = entries.filter((entry) => entry.status === "done");
    return {
      done: done.length,
      average: averageRating(entries),
      thisYear: doneIn(entries, new Date().getUTCFullYear()).length,
      kinds: kindCounts(entries),
      ratings: ratingCounts(entries),
      best: entries
        .filter((entry) => entry.rating != null)
        .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))
        .slice(0, BEST_SHOWN),
      waiting: entries
        .filter((entry) => entry.status === "planned")
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
        .slice(0, WAITING_SHOWN),
    };
  }, [entries]);

  const stats = [
    [entries.length, "titles in the catalog"],
    [figures.done, "done"],
    [figures.average ?? "–", "average rating"],
    [figures.thisYear, "done this year"],
  ] as const;

  return (
    <PageScroll>
      <div className="page railed">
        <div>
          <div className="ph">
            <h1 className="page-title">{shortHandle(user.handle)}</h1>
            <span className="flex gap-1.5">
              <Button variant="primary" size="small" onClick={() => setSharing(true)}>
                Share
              </Button>
              <LinkButton to="/stats" size="small">
                Stats
              </LinkButton>
              <LinkButton to="/settings" size="small">
                Settings
              </LinkButton>
              <Button size="small" onClick={signOut}>
                Sign out
              </Button>
            </span>
          </div>
          <p className="meta m-0">
            @{user.handle}
            {user.since && ` · on donguri since ${user.since}`}
            {SIGNED_IN_WITH[user.authMethod] &&
              ` · signed in with ${SIGNED_IN_WITH[user.authMethod]}`}
          </p>

          <dl className="stats">
            {stats.map(([value, label]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>

          {entries.length === 0 ? (
            <p className="m-0 mt-4">
              Your catalog is empty. <Link to="/search">Search for a title</Link> to add it.
            </p>
          ) : (
            <>
              {figures.best.length > 0 && (
                <section className="mt-4">
                  <SectionHeading
                    end={
                      <Link to="/" search={{ status: "done" }}>
                        All {figures.done}
                      </Link>
                    }
                  >
                    Highest ratings
                  </SectionHeading>
                  <EntryWall items={figures.best} className="wall dense clip mt-2" />
                </section>
              )}
              <section className="mt-4">
                <SectionHeading end={<Link to="/">Everything</Link>}>Recent log</SectionHeading>
                <table className="rt tight">
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>What</th>
                      <th>Title</th>
                      <th className="max-sm:hidden">Type</th>
                      <th className="num">Rating</th>
                    </tr>
                  </thead>
                  <tbody>
                    {entries.slice(0, RECENT_SHOWN).map((item) => (
                      <tr key={item.id}>
                        <td className="when">
                          <RelativeDay date={item.updatedAt} />
                        </td>
                        <td>{STATUS_LABELS[item.status]}</td>
                        <td>
                          <EntryTitleCell item={item} />
                        </td>
                        <td className="max-sm:hidden">{mediaTypeLabel(entryType(item))}</td>
                        <td className="num">
                          <b className="text-ink">{item.rating}</b>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            </>
          )}
        </div>
        {entries.length > 0 && (
          <aside className="rail">
            {streak.longest > 0 && (
              <>
                <h2 className="sh">Streak</h2>
                <p className="m-0">
                  <b className="text-ink">{daysInARow(streak.now)}</b>
                  <span className="meta">
                    {" "}
                    · longest {streak.longest}
                    {streak.now > 0 && !streak.today && " · nothing today yet"}
                  </span>
                </p>
              </>
            )}
            <h2 className="sh">By kind</h2>
            <KindBars counts={figures.kinds} />
            {figures.best.length > 0 && (
              <>
                <h2 className="sh">Ratings</h2>
                <RatingChart counts={figures.ratings} />
              </>
            )}
            {figures.waiting.length > 0 && (
              <>
                <h2 className="sh">Planned the longest</h2>
                <ul className="mini">
                  {figures.waiting.map((item) => (
                    <li key={item.id}>
                      <Link {...entryLink(item)} className="seen">
                        {entryTitle(item)}
                      </Link>
                      <span className="n">
                        <RelativeDay date={item.createdAt} words={howLong} />
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </aside>
        )}
      </div>
      {sharing && <ShareDialog shareName={user.shareName} onClose={() => setSharing(false)} />}
    </PageScroll>
  );
}
