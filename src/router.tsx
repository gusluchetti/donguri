import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import "~/lib/language";
import { DefaultPendingComponent } from "~/components/DefaultPendingComponent";
import { setUpPageChange } from "~/lib/page-change";
import { createQueryClient } from "~/lib/query";
import { HITS_SCROLL_SELECTOR, PAGE_SCROLL_SELECTOR, scrollKey } from "~/lib/scroll";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  const queryClient = createQueryClient();

  const router = createTanStackRouter({
    routeTree,
    // Pages scroll inside their own box, not the window: see lib/scroll.ts.
    scrollRestoration: true,
    getScrollRestorationKey: scrollKey,
    scrollToTopSelectors: [PAGE_SCROLL_SELECTOR, HITS_SCROLL_SELECTOR],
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
  if (typeof document !== "undefined") setUpPageChange(router);

  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
