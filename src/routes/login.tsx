import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { AcornIcon } from "~/components/AcornIcon";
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
        description: "Sign in with Bluesky, Google or GitHub to track movies, TV, anime and games.",
        path: "/login",
      }),
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  return (
    <PageScroll className="grid place-items-center">
      <div className="w-full max-w-[400px] px-6 py-6 sm:py-16">
        <div className="flex flex-col items-center mb-5 sm:mb-8">
          <Link to="/" className="flex flex-col items-center gap-2 no-underline">
            <span className="text-accent leading-[0]">
              <AcornIcon size={28} />
            </span>
            <span className="font-serif text-[1.3rem] sm:text-[1.5rem] text-ink">donguri</span>
          </Link>
        </div>

        <SignInSection />

        <p className="text-[0.75rem] text-ink-3 mt-3 leading-relaxed px-1">
          With Google or GitHub, your catalog is private and kept on donguri only.
        </p>

        <div className="text-center mt-4 sm:mt-6">
          <Link to="/" className="text-[0.8rem] text-ink-3 no-underline hover:text-ink-2">
            ← Back to home
          </Link>
        </div>
      </div>
    </PageScroll>
  );
}
