import { createFileRoute, redirect } from "@tanstack/react-router";
import * as z from "zod/mini";
import { handleOAuthProviderCallback } from "~/features/auth/auth.functions";
import { AuthCallbackError } from "~/features/auth/components/oauth-callback";
import { Refused } from "~/lib/refused";

export const Route = createFileRoute("/auth/github/callback")({
  validateSearch: z.object({
    code: z.optional(z.string()),
    state: z.optional(z.string()),
    error: z.optional(z.string()),
  }),
  beforeLoad: async ({ search, context }) => {
    if (search.error) throw new Refused("Sign-in was canceled or failed.");
    if (!search.code || !search.state) throw new Refused("Missing authorization code.");

    let to: "/" | "/settings" | null;
    try {
      ({ to } = await handleOAuthProviderCallback({
        data: { provider: "github", code: search.code, state: search.state },
      }));
    } catch {
      throw new Error("Sign-in failed. Try again.");
    }
    if (!to) throw new Refused("Sign-in failed. Try again.");
    context.queryClient.removeQueries({ queryKey: ["auth"] });
    throw redirect({ to });
  },
  errorComponent: AuthCallbackError,
});
