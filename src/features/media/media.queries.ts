import { queryOptions } from "@tanstack/react-query";
import {
  getCollectionDetail,
  getMedia,
  getSamplesForHomepage,
} from "~/features/media/media.functions";
import { DATA_VERSION, persister } from "~/lib/query";

export function mediaDetailOptions(wikidataId: string) {
  return queryOptions({
    queryKey: ["media", DATA_VERSION, wikidataId],
    queryFn: () => getMedia({ data: { wikidataId } }),
    staleTime: 60 * 60 * 1000,
    gcTime: 2 * 60 * 60 * 1000,
    persister,
  });
}

export function collectionOptions(wikidataId: string) {
  return queryOptions({
    queryKey: ["collection", DATA_VERSION, wikidataId],
    queryFn: () => getCollectionDetail({ data: { wikidataId } }),
    staleTime: 60 * 60 * 1000,
    gcTime: 2 * 60 * 60 * 1000,
    persister,
  });
}

export function homepageSampleOptions() {
  return queryOptions({
    queryKey: ["homepage", "samples", DATA_VERSION],
    queryFn: () => getSamplesForHomepage({}),
    staleTime: 30 * 60 * 1000,
  });
}
