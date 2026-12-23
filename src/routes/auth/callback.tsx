import { createFileRoute } from "@tanstack/react-router";
import * as z from "zod/mini";
import { handleOAuthCallback } from "~/features/account/account.functions";
import { AuthCallbackError, finishCallback } from "~/features/account/components/oauth-callback";

export const Route = createFileRoute("/auth/callback")({
  validateSearch: z.object({
    code: z.optional(z.string()),
    state: z.optional(z.string()),
    iss: z.optional(z.string()),
    error: z.optional(z.string()),
    error_description: z.optional(z.string()),
  }),
  beforeLoad: ({ search, context }) =>
    finishCallback(search, context.queryClient, () => handleOAuthCallback({ data: search })),
  errorComponent: AuthCallbackError,
});
