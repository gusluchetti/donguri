import { queryOptions } from "@tanstack/react-query";
import {
  getCollectionDetail,
  getMedia,
  getSamplesForHomepage,
  getSeasonEpisodes,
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

/** Episode names for the season on screen; the tracker works without them while they load. */
export function seasonEpisodesOptions(seasonId: string) {
  return queryOptions({
    queryKey: ["episodes", DATA_VERSION, seasonId],
    queryFn: () => getSeasonEpisodes({ data: { seasonId } }),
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
