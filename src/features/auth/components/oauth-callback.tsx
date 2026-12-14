import type { ErrorComponentProps } from "@tanstack/react-router";
import { Link } from "@tanstack/react-router";
import { AcornIcon } from "~/components/AcornIcon";
import { PageScroll } from "~/components/PageScroll";

/**
 * Shared error display for all OAuth callback routes.
 * Used as `errorComponent` — only renders when beforeLoad throws.
 */
export function AuthCallbackError({ error }: ErrorComponentProps) {
  return (
    <PageScroll className="flex items-center justify-center">
      <div className="w-full max-w-[400px] mx-auto px-6 py-12 sm:py-16">
        <div className="flex flex-col items-center mb-8">
          <Link to="/" className="flex flex-col items-center gap-2 no-underline">
            <span className="text-accent">
              <AcornIcon size={36} />
            </span>
            <span className="font-serif text-[1.5rem] text-ink">donguri</span>
          </Link>
        </div>

        <div className="border border-movie/30 rounded p-5 bg-surface">
          <p className="text-movie text-[0.8rem] uppercase tracking-wider mb-3">Sign-in failed</p>
          <p className="text-ink-2 text-[0.85rem] leading-relaxed mb-4">
            {error instanceof Error ? error.message : String(error)}
          </p>
          <div className="flex items-center gap-4">
            <Link to="/login" className="text-[0.85rem] text-accent no-underline">
              Try again
            </Link>
            <Link to="/" className="text-[0.85rem] text-ink-3 no-underline hover:text-ink-2">
              Back to home
            </Link>
          </div>
        </div>
      </div>
    </PageScroll>
  );
}
