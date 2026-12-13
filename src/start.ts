import { createCsrfMiddleware, createMiddleware, createStart } from "@tanstack/react-start";
import { getPublicUrl } from "~/lib/env";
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
//
// A current browser states the relation itself (Sec-Fetch-Site). An older one sends only where
// the page is, which is compared with the site's public address: behind the web server this
// process sees its own requests as plain http, so its own idea of its address would not match.
const publicOrigin = new URL(getPublicUrl()).origin;
const sameOriginOnly = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
  origin: (origin, ctx) => origin === publicOrigin || origin === new URL(ctx.request.url).origin,
});

export const startInstance = createStart(() => ({
  requestMiddleware: [sameOriginOnly],
  functionMiddleware: [named],
}));
