import { createCsrfMiddleware, createMiddleware, createStart } from "@tanstack/react-start";
import { note } from "~/lib/request-log";

// Every server function tells the request log its name, and its error if it fails.
const named = createMiddleware({ type: "function" }).server(async ({ next, serverFnMeta }) => {
  note({ fn: serverFnMeta.name });
  try {
    return await next();
  } catch (error) {
    if (error instanceof Error) note({ error: error.message });
    throw error;
  }
});

// Server functions answer only this site's own pages. The session cookie is already kept out of
// other sites' requests (SameSite=Lax); this also refuses a request from a sibling subdomain,
// or from anything that does not say where it comes from, before a handler runs.
const sameOriginOnly = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

export const startInstance = createStart(() => ({
  requestMiddleware: [sameOriginOnly],
  functionMiddleware: [named],
}));
