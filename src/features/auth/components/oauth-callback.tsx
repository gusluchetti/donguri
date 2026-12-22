import type { ErrorComponentProps } from "@tanstack/react-router";
import { Link } from "@tanstack/react-router";
import { LinkButton } from "~/components/LinkButton";
import { PageScroll } from "~/components/PageScroll";
import { m } from "~/paraglide/messages";

/**
 * Shared error display for all OAuth callback routes.
 * Used as `errorComponent` — only renders when beforeLoad throws.
 */
export function AuthCallbackError({ error }: ErrorComponentProps) {
  return (
    <PageScroll>
      <div className="page py-4 sm:py-6">
        <h1 className="page-title">{m.sign_in_failed()}</h1>
        <p className="m-0 mt-1 mb-3 text-ink-2">
          {error instanceof Error ? error.message : String(error)}
        </p>
        <p className="m-0 flex items-center gap-4">
          <LinkButton to="/login" variant="primary">
            {m.try_again()}
          </LinkButton>
          <Link to="/">{m.back_to_home()}</Link>
        </p>
      </div>
    </PageScroll>
  );
}
