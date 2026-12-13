import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { getMyEntries, getMyEntry, getMyTrackedIds } from "~/features/entries/entries.functions";
import { DATA_VERSION, persister } from "~/lib/query";

export function trackedIdsOptions() {
  return queryOptions({
    queryKey: ["user", "trackedIds", DATA_VERSION],
    queryFn: () => getMyTrackedIds({}),
    staleTime: 30 * 60 * 1000,
    gcTime: 2 * 60 * 60 * 1000,
    refetchOnWindowFocus: true,
    persister,
  });
}

export function watchlistOptions() {
  return queryOptions({
    queryKey: ["user", "watchlist", DATA_VERSION],
    queryFn: () => getMyEntries({}),
    staleTime: 30 * 60 * 1000,
    gcTime: 2 * 60 * 60 * 1000,
    refetchOnWindowFocus: true,
    placeholderData: keepPreviousData,
    persister,
  });
}

export function entryOptions(wikidataId: string) {
  return queryOptions({
    queryKey: ["user", "entry", DATA_VERSION, wikidataId],
    queryFn: () => getMyEntry({ data: { wikidataId } }),
    staleTime: 30 * 60 * 1000, // 30 min — mutations invalidate immediately
    refetchOnWindowFocus: true,
    persister,
  });
}
