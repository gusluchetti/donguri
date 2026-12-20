import { queryOptions } from "@tanstack/react-query";
import type { FilterType } from "~/features/works/works.view";
import { getWelcomeTitles } from "./welcome.functions";

export function welcomeTitlesOptions(kinds: FilterType[], round = 0) {
  return queryOptions({
    queryKey: ["welcome-titles", kinds, round],
    queryFn: () => getWelcomeTitles({ data: { kinds, round } }),
    staleTime: 5 * 60 * 1000,
  });
}
