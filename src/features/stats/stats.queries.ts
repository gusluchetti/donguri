import { queryOptions } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import { NEEDS_PLUS } from "~/features/plus/features";
import { DATA_VERSION, persister } from "~/lib/query";
import { getMyStats, getMyYears } from "./stats.functions";

/** Figures already here are drawn at once, and read again behind the page when they are old. */
const kept = {
  staleTime: 5 * 60 * 1000,
  gcTime: 2 * 60 * 60 * 1000,
  refetchOnWindowFocus: true,
  revalidateIfStale: true,
  persister,
};

export const statsOptions = () => ({
  ...queryOptions({ queryKey: ["user", "stats", DATA_VERSION], queryFn: () => getMyStats() }),
  ...kept,
});

export const yearsOptions = () => ({
  ...queryOptions({ queryKey: ["user", "years", DATA_VERSION], queryFn: () => getMyYears() }),
  ...kept,
});

/** For a page whose data the server would not give: on to the plans. */
export function toPlans(error: unknown): never {
  if (error instanceof Error && error.message === NEEDS_PLUS) throw redirect({ to: "/plus" });
  throw error;
}
