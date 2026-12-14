import { experimental_createQueryPersister } from "@tanstack/query-persist-client-core";
import { QueryClient } from "@tanstack/react-query";
import { del, get, set } from "idb-keyval";

// Auto-generated at Vite startup / build time — changes on every deploy, stable during dev.
declare const __BUILD_ID__: string;
export const DATA_VERSION = typeof __BUILD_ID__ !== "undefined" ? __BUILD_ID__ : "dev";

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 30 * 60 * 1000,
        retry: 1,
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
      },
    },
  });
}

export const idbPersister =
  typeof window !== "undefined"
    ? experimental_createQueryPersister({
        storage: {
          getItem: (key) => get(key),
          setItem: (key, value) => set(key, value),
          removeItem: (key) => del(key),
        },
        maxAge: 24 * 60 * 60 * 1000,
        prefix: "dg",
        refetchOnRestore: true,
      })
    : undefined;

/**
 * What a query passes as `persister`. Typed as absent on purpose: the persister stores whatever
 * the query returns, and with its real (generic) type TypeScript stops inferring the query's data
 * type from `queryFn`.
 */
export const persister = idbPersister?.persisterFn as undefined;

// Root loader fetches a lightweight fingerprint (count + max updated_at) on every
// navigation. If it differs from the last seen value, all ["user"] queries are
// invalidated so child loaders/components get fresh data.

let lastFingerprint: string | null = null;

export function checkCatalogFreshness(queryClient: QueryClient, fingerprint: string | null) {
  if (fingerprint === null) return;
  if (lastFingerprint !== null && lastFingerprint !== fingerprint) {
    queryClient.invalidateQueries({ queryKey: ["user"] });
  }
  lastFingerprint = fingerprint;
}

/**
 * After this tab changes the library itself: refetch this person's data that is on screen, once.
 * The fingerprint is about to differ because of that change, so the next check takes it as the
 * new normal instead of refetching everything a second time.
 */
export function libraryChanged(queryClient: QueryClient): Promise<void> {
  lastFingerprint = null;
  return queryClient.invalidateQueries({ queryKey: ["user"] });
}
