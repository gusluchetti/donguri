import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { DefaultPendingComponent } from "~/components/DefaultPendingComponent";
import { createQueryClient } from "~/lib/query";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  const queryClient = createQueryClient();

  const router = createTanStackRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreload: "intent",
    // Loaders only make sure TanStack Query holds the data, so freshness is decided there,
    // per kind of data (see the `staleTime` on each query), not by the router.
    defaultStaleTime: 0,
    defaultPreloadStaleTime: 0,
    // Data usually arrives well inside this, and then no placeholder is drawn at all. When one
    // is drawn it goes the moment the page is ready: no minimum time on screen.
    defaultPendingMs: 150,
    defaultPendingMinMs: 0,
    defaultPendingComponent: DefaultPendingComponent,
    context: { queryClient },
  });

  // Provides the query client to the tree and carries server-fetched query data to the browser.
  setupRouterSsrQueryIntegration({ router, queryClient });

  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}

declare module "@tanstack/history" {
  interface HistoryState {
    /** Set by links that lead from one title to the next, so that title offers "back". */
    back?: boolean;
  }
}
