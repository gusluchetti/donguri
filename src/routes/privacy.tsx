import { createFileRoute, Link } from "@tanstack/react-router";
import { PageScroll } from "~/components/PageScroll";
import { SectionHeading } from "~/components/SectionHeading";
import { isPlusOnSale } from "~/features/plus/plus.functions";
import { ogTags, pageTitle } from "~/lib/og";
import { m } from "~/paraglide/messages";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: pageTitle(m.privacy()) },
      { name: "description", content: m.what_donguri_keeps_about_you_why() },
      ...ogTags({
        title: pageTitle(m.privacy()),
        description: m.what_donguri_keeps_about_you_why(),
        path: "/privacy",
      }),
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
 * The dialog that deletes an account (features/account/components/DeleteAccount.tsx) repeats the
 * 30 days a backup can last.
 */
function PrivacyPage() {
  const { onSale } = Route.useLoaderData();
  return (
    <PageScroll>
      <div className="page py-4 sm:py-6">
        <h1 className="page-title">{m.privacy()}</h1>
        <p className="m-0 mt-1 max-w-[640px] text-ink-2">{m.donguri_keeps_what_it_needs_to()}</p>
        <p className="meta m-0 mt-1">{m.last_changed_2026_12_22()}</p>

        <div className="split">
          <Section title={m.what_is_kept()}>
            <Item name={m.your_sign_ins()}>{m.for_each_way_you_sign_in()}</Item>
            <Item name={m.your_sessions()}>{m.one_for_each_browser_you_are()}</Item>
            <Item name={m.your_catalog()}>{m.for_each_title_its_status_marks()}</Item>
            <Item name={m.files_you_import()}>{m.read_in_your_browser_and_never()}</Item>
            <Item name={m.your_days()}>{m.on_which_days_you_changed_your()}</Item>
            <Item name={m.with_bluesky()}>{m.the_permission_your_account_gave_donguri()}</Item>
            {onSale && (
              <Item name={m.donguri_plus()}>
                {m.if_you_buy_it_which_plan()}{" "}
                <a href="https://www.creem.io" target="_blank" rel="noopener noreferrer">
                  Creem
                </a>{" "}
                {m.and_never_to_donguri()}
              </Item>
            )}
          </Section>

          <Section title={m.who_can_see_it()}>
            <Item name={m.signed_in_with_bluesky()}>{m.every_entry_is_also_written_to()}</Item>
            <Item name={m.your_notes()}>{m.only_you_unless_you_make_one()}</Item>
            <Item name={m.signed_in_with_google_or_github()}>
              {m.your_catalog_is_only_on_donguri()}
            </Item>
            <Item name={m.your_shared_card()}>{m.only_if_you_press_share_on()}</Item>
            <Item name={m.your_shared_year()}>{m.only_if_you_press_share_on_a_year()}</Item>
            <Item name={m.feedback()}>{m.what_you_send_with_feedback_becomes()}</Item>
            <Item name={m.services_an_import_asks()}>{m.open_library_gets_the_isbns()}</Item>
            <Item name={m.the_services_you_sign_in_with()}>
              {m.google_github_or_your_at_protocol()}
            </Item>
          </Section>

          <Section title={m.on_your_device()}>
            <Item name={m.cookies()}>{m.one_keeps_you_signed_in_one()}</Item>
            <Item name={m.in_the_browser()}>{m.whether_sound_is_on_whether_you()}</Item>
          </Section>

          <Section title={m.server_logs()}>
            <p className="m-0 mt-2 text-ink-2">{m.each_request_writes_one_line_what()}</p>
            <p className="m-0 mt-2 text-ink-2">{m.lines_are_kept_for_30_days()}</p>
          </Section>

          <Section title={m.where_it_is_kept()}>
            <p className="m-0 mt-2 text-ink-2">{m.on_one_server_in_new_york()}</p>
            <Item name={m.backups()}>{m.the_database_is_copied_every_night()}</Item>
          </Section>

          <Section title={m.your_choices()}>
            <Item name={m.take_a_copy()}>
              <Link to="/settings">{m.settings()}</Link>
              {m.under_your_data_gives_you_every()}
            </Item>
            <Item name={m.remove_a_title()}>{m.removing_a_title_from_your_catalog()}</Item>
            <Item name={m.delete_your_account()}>
              <Link to="/settings">{m.settings()}</Link> {m.has_a_button_for_it_your()}
            </Item>
            <Item name={m.ask_a_question()}>
              {m.use_feedback_in_the_app_or()}{" "}
              <a
                href="https://github.com/gusluchetti/donguri/issues"
                target="_blank"
                rel="noopener noreferrer"
              >
                GitHub
              </a>
              {m.both_are_public()}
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
