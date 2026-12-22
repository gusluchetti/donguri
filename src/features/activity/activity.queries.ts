import { queryOptions } from "@tanstack/react-query";
import { DATA_VERSION, persister } from "~/lib/query";
import { getMyActivity } from "./activity.functions";

/** The days this person changed their catalog, and the streak they make. */
export const activityOptions = () =>
  queryOptions({
    queryKey: ["user", "activity", DATA_VERSION],
    queryFn: () => getMyActivity(),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: true,
    persister,
  });
