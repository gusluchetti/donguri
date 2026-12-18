import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { PageScroll } from "~/components/PageScroll";
import { SignInSection } from "~/features/auth/components/SignInSection";
import { ogTags, pageTitle } from "~/lib/og";

export const Route = createFileRoute("/login")({
  beforeLoad: ({ context }) => {
    if (context.auth) throw redirect({ to: "/" });
  },
  head: () => ({
    meta: [
      { title: pageTitle("Sign in") },
      { name: "description", content: "Sign in to donguri with Bluesky, Google or GitHub." },
      ...ogTags({
        title: pageTitle("Sign in"),
        description:
          "Sign in with Bluesky, Google or GitHub to track movies, TV, anime, games, books, manga, comics, albums and podcasts.",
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
          <h1 className="page-title">Sign in</h1>
          <SignInSection />
          <p className="meta m-0 mt-4">
            <Link to="/privacy">What donguri keeps about you</Link>
          </p>
        </div>
      </div>
    </PageScroll>
  );
}
