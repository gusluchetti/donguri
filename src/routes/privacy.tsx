import { createFileRoute, Link } from "@tanstack/react-router";
import { PageScroll } from "~/components/PageScroll";
import { SectionHeading } from "~/components/SectionHeading";
import { isPlusOnSale } from "~/features/plus/plus.functions";
import { ogTags, pageTitle } from "~/lib/og";

const DESCRIPTION =
  "What donguri keeps about you, why, who can see it, and how to take it with you or remove it.";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: pageTitle("Privacy") },
      { name: "description", content: DESCRIPTION },
      ...ogTags({ title: pageTitle("Privacy"), description: DESCRIPTION, path: "/privacy" }),
    ],
  }),
  loader: async () => ({ onSale: await isPlusOnSale() }),
  component: PrivacyPage,
});

/**
 * Every figure on this page is set somewhere else. When one of these changes, change the page:
 *
 *   30 days signed in       SESSION_DAYS in features/auth/auth.store.ts
 *   a year, ten minutes     the cookies in features/auth/auth.session.ts
 *   a day on the device     maxAge in lib/query.ts
 *   what a log line holds   lib/request-log.ts and deploy/caddy/site.caddy
 *   30 days of logs         the log store's retention, on the machine that collects them
 *   14 days of backups      deploy/backup.sh
 *   30 days of copies       the script that copies backups off the server, on that machine
 *
 * The dialog that deletes an account (features/auth/components/DeleteAccount.tsx) repeats the
 * 30 days a backup can last.
 */
function PrivacyPage() {
  const { onSale } = Route.useLoaderData();
  return (
    <PageScroll>
      <div className="page py-4 sm:py-6">
        <h1 className="page-title">Privacy</h1>
        <p className="m-0 mt-1 max-w-[640px] text-ink-2">
          donguri keeps what it needs to show you your catalog. There are no ad networks and no
          tracking, and nothing here is sold or handed to anyone.
        </p>
        <p className="meta m-0 mt-1">Last changed 2026-12-22</p>

        <div className="split">
          <Section title="What is kept">
            <Item name="Your sign-ins">
              For each way you sign in: which service it is, the id that service has for you, your
              handle there, the address of your picture, and when you first and last used it. Google
              and GitHub also give your email address. It is shown to nobody and donguri sends no
              email. This is how donguri knows it is you.
            </Item>
            <Item name="Your sessions">
              One for each browser you are signed in on, with when it started and when it was last
              used. A session ends when you sign out, or after 30 days without a visit.
            </Item>
            <Item name="Your catalog">
              For each title: its status, marks, whether it is a favorite, your note, and each time
              through it, with its dates, rating and episodes. This is what the app is for.
            </Item>
            <Item name="Your days">
              On which days you changed your catalog and how many times, for your streak and your
              year. Not which titles.
            </Item>
            <Item name="With Bluesky">
              The permission your account gave donguri to write your catalog there. It is removed
              when you disconnect that sign-in.
            </Item>
            {onSale && (
              <Item name="donguri Plus">
                If you buy it: which plan, until when it is paid, and the number Creem knows you by.
                Creem sells it and takes the payment, so your name, email address and card go to{" "}
                <a href="https://www.creem.io" target="_blank" rel="noopener noreferrer">
                  Creem
                </a>{" "}
                and never to donguri.
              </Item>
            )}
          </Section>

          <Section title="Who can see it">
            <Item name="Signed in with Bluesky">
              Every entry is also written to your own AT Protocol account: the title, your status,
              marks, rating, dates and watched episodes. Like your posts there, it is public: anyone
              can read it with your handle. It stays there when you disconnect Bluesky. If you would
              rather keep your catalog to yourself, sign in with Google or GitHub.
            </Item>
            <Item name="Your notes">
              Only you, unless you make one public. With Bluesky, a public note is written to your
              account as a review, and removed from there when you make it private again.
            </Item>
            <Item name="Signed in with Google or GitHub">
              Your catalog is only on donguri. Nobody else can see it.
            </Item>
            <Item name="Your shared card">
              Only if you press Share on your profile: a small page anyone with its link can open.
              It shows your handle at Bluesky or GitHub (never the one from Google), the year you
              joined, your top genre, the title you last marked done, how many you have done this
              year, and your two graphs. Stop sharing and the page is gone.
            </Item>
            <Item name="Feedback">
              What you send with Feedback becomes a public issue on GitHub, with your handle on it.
            </Item>
            <Item name="The services you sign in with">
              Google, GitHub or your AT Protocol host learn that you signed in to donguri, and
              nothing about what you do here.
            </Item>
          </Section>

          <Section title="On your device">
            <Item name="Cookies">
              One keeps you signed in. One remembers which sign-in you used last, for a year. One
              holds your display choices, such as table or posters. One names your time zone, so a
              day counts as yours does. A few last ten minutes, while a sign-in is under way. None
              come from anyone but donguri.
            </Item>
            <Item name="In the browser">
              Whether sound is on, whether you turned down the offer to install the app, and a copy
              of your catalog, kept for a day, so pages open at once.
            </Item>
          </Section>

          <Section title="Server logs">
            <p className="m-0 mt-2 text-ink-2">
              Each request writes one line: what was asked for, how it went, how long it took, the
              name your browser gives itself, and your network, which is your address with its last
              part cut off. The whole address is never written. When you are signed in the line also
              holds your account's internal id, never your handle or email. Cookies and sign-in
              codes are left out.
            </p>
            <p className="m-0 mt-2 text-ink-2">
              Lines are kept for 30 days. They are used to find faults and to count visits.
            </p>
          </Section>

          <Section title="Where it is kept">
            <p className="m-0 mt-2 text-ink-2">
              On one server in New York, rented from DigitalOcean. Logs and copies of the backups
              also go to a second machine, run by the same person who runs donguri.
            </p>
            <Item name="Backups">
              The database is copied every night. A copy stays on the server for 14 days and on the
              second machine for 30. So what you remove can remain in a backup for up to 30 days,
              and is gone after that.
            </Item>
          </Section>

          <Section title="Your choices">
            <Item name="Take a copy">
              <Link to="/settings">Settings</Link>, under Your data, gives you every entry as one
              file.
            </Item>
            <Item name="Remove a title">
              Removing a title from your catalog removes it from donguri and, with Bluesky, from
              your account.
            </Item>
            <Item name="Delete your account">
              <Link to="/settings">Settings</Link> has a button for it. Your sign-ins, sessions and
              catalog are removed from donguri at once. With Bluesky, you choose whether your
              catalog there goes too. Feedback you sent stays on GitHub.
            </Item>
            <Item name="Ask a question">
              Use Feedback in the app, or open an issue on{" "}
              <a
                href="https://github.com/gusluchetti/donguri/issues"
                target="_blank"
                rel="noopener noreferrer"
              >
                GitHub
              </a>
              . Both are public.
            </Item>
          </Section>
        </div>
      </div>
    </PageScroll>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-4">
      <SectionHeading>{title}</SectionHeading>
      {children}
    </section>
  );
}

/** One thing and what is true of it: the name in ink, the rest quieter. */
function Item({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <p className="m-0 mt-2 text-ink-2">
      <span className="text-ink">{name}.</span> {children}
    </p>
  );
}
