import { queryOptions } from "@tanstack/react-query";
import type { Filters } from "~/features/works/works.filters";
import {
  getAlbumTracks,
  getCollectionDetail,
  getSamplesForHomepage,
  getSeasonEpisodes,
  getWork,
  listWorks,
} from "~/features/works/works.functions";
import { PAGE_SIZE, type WorkSort } from "~/features/works/works.view";
import { DATA_VERSION, persister } from "~/lib/query";

export function workOptions(wikidataId: string) {
  return queryOptions({
    queryKey: ["work", DATA_VERSION, wikidataId],
    queryFn: () => getWork({ data: { wikidataId } }),
    // A podcast opened for the first time: its episodes arrive once its feed is read.
    refetchInterval: (query) =>
      query.state.data?.feedReading && query.state.dataUpdateCount < 12 ? 2000 : false,
    staleTime: 60 * 60 * 1000,
    gcTime: 2 * 60 * 60 * 1000,
    persister,
  });
}

/** Episode names for the season on screen; the tracker works without them while they load. */
export function seasonEpisodesOptions(seasonId: string, count?: number | null) {
  return queryOptions({
    // A podcast's run grows as its feed does, so its list is kept by how many it has.
    queryKey: ["episodes", DATA_VERSION, seasonId, ...(count == null ? [] : [count])],
    queryFn: () => getSeasonEpisodes({ data: { seasonId } }),
    staleTime: 60 * 60 * 1000,
    gcTime: 2 * 60 * 60 * 1000,
    persister,
  });
}

export function albumTracksOptions(wikidataId: string) {
  return queryOptions({
    queryKey: ["tracks", DATA_VERSION, wikidataId],
    queryFn: () => getAlbumTracks({ data: { wikidataId } }),
    staleTime: 60 * 60 * 1000,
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

/** How many titles open under the search field. */
const SUGGESTED = 5;

/** The first few titles for what is being typed in the search field. */
export function workSuggestOptions(search: string) {
  return queryOptions({
    queryKey: ["works", "suggest", DATA_VERSION, search],
    queryFn: () => listWorks({ data: { limit: SUGGESTED, search } }),
    staleTime: 60 * 60 * 1000,
  });
}

export function workListOptions(
  filters: Filters,
  search?: string,
  sort: WorkSort = "popular",
  page = 1,
) {
  // Lists by the reader's own status or rating go when their catalog changes.
  const own = !!filters.status || !!filters.ratings;
  return queryOptions({
    queryKey: [own ? "user" : "works", "browse", DATA_VERSION, filters, search ?? "", sort, page],
    queryFn: () => listWorks({ data: { page, limit: PAGE_SIZE, filters, search, sort } }),
    // The catalog changes when the importer runs, every 8 hours; a new build changes the key.
    staleTime: 60 * 60 * 1000,
    enabled: !search || search.length >= 2,
  });
}
