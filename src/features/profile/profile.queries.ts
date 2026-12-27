import { queryOptions } from "@tanstack/react-query";
import { getProfileData, getSharedCard, getSharedYear } from "~/features/profile/profile.functions";
import { DATA_VERSION } from "~/lib/query";

export function profileDataOptions() {
  return queryOptions({
    queryKey: ["user", "profile", DATA_VERSION],
    queryFn: () => getProfileData({}),
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: true,
  });
}

export function sharedCardOptions(name: string) {
  return queryOptions({
    queryKey: ["shared-card", name, DATA_VERSION],
    queryFn: () => getSharedCard({ data: name }),
    staleTime: 5 * 60 * 1000,
  });
}

export function sharedYearOptions(name: string, year: number) {
  return queryOptions({
    queryKey: ["shared-year", name, year, DATA_VERSION],
    queryFn: () => getSharedYear({ data: { name, year } }),
    staleTime: 5 * 60 * 1000,
  });
}
