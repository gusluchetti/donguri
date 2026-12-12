import { createFileRoute, redirect } from "@tanstack/react-router";
import * as z from "zod/mini";
import { handleOAuthProviderCallback } from "~/features/auth/auth.functions";
import { AuthCallbackError } from "~/features/auth/components/oauth-callback";

export const Route = createFileRoute("/auth/google/callback")({
  validateSearch: z.object({
    code: z.optional(z.string()),
    state: z.optional(z.string()),
    error: z.optional(z.string()),
  }),
  beforeLoad: async ({ search, context }) => {
    if (search.error) throw new Error("Authentication was denied or failed.");
    if (!search.code || !search.state) throw new Error("Missing authorization code.");

    let to: "/" | "/settings";
    try {
      ({ to } = await handleOAuthProviderCallback({
        data: { provider: "google", code: search.code, state: search.state },
      }));
    } catch {
      throw new Error("Authentication failed. Please try again.");
    }
    context.queryClient.removeQueries({ queryKey: ["auth"] });
    throw redirect({ to });
  },
  errorComponent: AuthCallbackError,
});
