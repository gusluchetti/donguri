import type { QueryClient } from "@tanstack/react-query";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { Link, redirect } from "@tanstack/react-router";
import { LinkButton } from "~/components/LinkButton";
import { PageScroll } from "~/components/PageScroll";
import { Refused } from "~/lib/refused";
import { m } from "~/paraglide/messages";

/**
 * What every provider's callback route does with the answer it is opened with: `prove` has the
 * server check it, and the person goes on to where that says.
 */
export async function finishCallback(
  search: { code?: string; state?: string; error?: string },
  queryClient: QueryClient,
  prove: (proof: { code: string; state: string }) => Promise<{ to: "/" | "/settings" | null }>,
): Promise<never> {
  if (search.error) throw new Refused(m.sign_in_was_canceled_or_failed_2());
  if (!search.code || !search.state) throw new Refused(m.missing_authorization_code());
  const { to } = await prove({ code: search.code, state: search.state }).catch(() => {
    throw new Error(m.sign_in_failed_try_again());
  });
  if (!to) throw new Refused(m.sign_in_failed_try_again());
  queryClient.removeQueries({ queryKey: ["auth"] });
  throw redirect({ to });
}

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
