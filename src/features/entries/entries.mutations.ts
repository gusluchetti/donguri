import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { logMyNextEpisode, removeMyEntry, saveMyEntry } from "~/features/entries/entries.functions";
import {
  entryOptions,
  trackedIdsOptions,
  watchlistOptions,
} from "~/features/entries/entries.queries";
import { type StatusValue, todayISO } from "~/features/entries/entries.tracking";
import { libraryChanged } from "~/lib/query";

export function useSaveEntry() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const opts = trackedIdsOptions();

  return useMutation({
    mutationFn: (vars: { wikidataId: string; status: StatusValue; [key: string]: unknown }) =>
      saveMyEntry({ data: vars as Parameters<typeof saveMyEntry>[0]["data"] }),

    onMutate: async (vars) => {
      await queryClient.cancelQueries({ queryKey: opts.queryKey });
      const previous = queryClient.getQueryData(opts.queryKey);
      queryClient.setQueryData(opts.queryKey, (old) =>
        old ? { ...old, [vars.wikidataId]: vars.status } : { [vars.wikidataId]: vars.status },
      );
      return { previous };
    },

    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(opts.queryKey, ctx.previous);
      }
    },

    onSettled: () => {
      libraryChanged(queryClient);
      router.invalidate();
    },
  });
}

/** "Log next": the next episode of a series, watched today, from a list that has no log open. */
export function useLogNextEpisode() {
  const queryClient = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: (vars: { wikidataId: string }) =>
      logMyNextEpisode({ data: { wikidataId: vars.wikidataId, on: todayISO() } }),
    onSettled: async () => {
      await libraryChanged(queryClient);
      await router.invalidate();
    },
  });
}

export function useRemoveEntry() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const opts = trackedIdsOptions();

  return useMutation({
    mutationFn: (vars: { wikidataId: string }) => removeMyEntry({ data: vars }),

    onMutate: async (vars) => {
      const wlOpts = watchlistOptions();
      const entryOpts = entryOptions(vars.wikidataId);
      await Promise.all([
        queryClient.cancelQueries({ queryKey: opts.queryKey }),
        queryClient.cancelQueries({ queryKey: wlOpts.queryKey }),
        queryClient.cancelQueries({ queryKey: entryOpts.queryKey }),
      ]);

      const prevTracked = queryClient.getQueryData(opts.queryKey);
      const prevWatchlist = queryClient.getQueryData(wlOpts.queryKey);
      const prevEntry = queryClient.getQueryData(entryOpts.queryKey);

      queryClient.setQueryData(opts.queryKey, (old) => {
        if (!old) return old;
        const next = { ...old };
        delete next[vars.wikidataId];
        return next;
      });
      queryClient.setQueryData(wlOpts.queryKey, (old) =>
        old?.filter((e) => e.workWikidataId !== vars.wikidataId),
      );
      queryClient.setQueryData(entryOpts.queryKey, null);

      return { prevTracked, prevWatchlist, prevEntry, wikidataId: vars.wikidataId };
    },

    onError: (_err, _vars, ctx) => {
      if (ctx) {
        queryClient.setQueryData(opts.queryKey, ctx.prevTracked);
        queryClient.setQueryData(watchlistOptions().queryKey, ctx.prevWatchlist);
        queryClient.setQueryData(entryOptions(ctx.wikidataId).queryKey, ctx.prevEntry);
      }
    },

    onSettled: () => {
      libraryChanged(queryClient);
      router.invalidate();
    },
  });
}
