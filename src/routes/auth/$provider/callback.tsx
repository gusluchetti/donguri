import { createFileRoute, notFound } from "@tanstack/react-router";
import * as z from "zod/mini";
import { handleOAuthProviderCallback } from "~/features/account/account.functions";
import { AuthCallbackError, finishCallback } from "~/features/account/components/oauth-callback";
import { OAUTH_PROVIDERS } from "~/features/auth/auth.functions";

/** Where Google and GitHub send people back to: /auth/google/callback, /auth/github/callback. */
export const Route = createFileRoute("/auth/$provider/callback")({
  validateSearch: z.object({
    code: z.optional(z.string()),
    state: z.optional(z.string()),
    error: z.optional(z.string()),
  }),
  beforeLoad: ({ params, search, context }) => {
    const provider = OAUTH_PROVIDERS.find((known) => known === params.provider);
    if (!provider) throw notFound();
    return finishCallback(search, context.queryClient, (proof) =>
      handleOAuthProviderCallback({ data: { provider, ...proof } }),
    );
  },
  errorComponent: AuthCallbackError,
});
