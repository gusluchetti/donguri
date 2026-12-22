import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { PageScroll } from "~/components/PageScroll";
import { SignInSection } from "~/features/auth/components/SignInSection";
import { ogTags, pageTitle } from "~/lib/og";
import { m } from "~/paraglide/messages";

export const Route = createFileRoute("/login")({
  beforeLoad: ({ context }) => {
    if (context.auth) throw redirect({ to: "/" });
  },
  head: () => ({
    meta: [
      { title: pageTitle(m.sign_in_2()) },
      { name: "description", content: m.sign_in_to_donguri_with_bluesky() },
      ...ogTags({
        title: pageTitle(m.sign_in_2()),
        description: m.sign_in_with_bluesky_google_or(),
        path: "/login",
      }),
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  return (
    <PageScroll>
      <div className="page py-4 sm:py-6">
        <div className="max-w-[420px]">
          <h1 className="page-title">{m.sign_in_2()}</h1>
          <SignInSection />
          <p className="meta m-0 mt-4">
            <Link to="/privacy">{m.what_donguri_keeps_about_you()}</Link>
          </p>
        </div>
      </div>
    </PageScroll>
  );
}
