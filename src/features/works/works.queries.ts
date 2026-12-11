import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { DATA_VERSION } from "~/lib/query";
import { countWorks, getWork, listWorks } from "./works.functions";

export function worksListOptions() {
  return infiniteQueryOptions({
    queryKey: ["works", DATA_VERSION, "list", "movie"],
    queryFn: ({ pageParam }) => listWorks({ data: { kind: "movie", cursor: pageParam } }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: 5 * 60 * 1000,
  });
}

export function workDetailOptions(wikidataId: string) {
  return queryOptions({
    queryKey: ["works", DATA_VERSION, "detail", wikidataId],
    queryFn: () => getWork({ data: { wikidataId } }),
    staleTime: 60 * 60 * 1000,
  });
}

export function worksCountOptions() {
  return queryOptions({
    queryKey: ["works", DATA_VERSION, "count"],
    queryFn: () => countWorks(),
    staleTime: 5 * 60 * 1000,
  });
}
