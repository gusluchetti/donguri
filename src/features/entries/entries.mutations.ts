import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import {
  goAgain,
  logMyNextEpisode,
  removeMyEntry,
  saveMyEntry,
} from "~/features/entries/entries.functions";
import {
  entryOptions,
  trackedIdsOptions,
  watchlistOptions,
} from "~/features/entries/entries.queries";
import { logNextEpisode, type StatusValue, todayISO } from "~/features/entries/entries.tracking";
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

const LOG_NEXT = ["log-next"];

/**
 * "Log next": the next episode of a series, watched today, from a list that has no log open.
 * The list shows the episode at once, worked out here as the server will work it out, and goes
 * back to what it was if the save fails.
 */
export function useLogNextEpisode() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const opts = watchlistOptions();
  return useMutation({
    mutationKey: LOG_NEXT,
    // One at a time: the server works each out from the entry as the one before left it.
    scope: { id: "log-next" },
    mutationFn: (vars: { wikidataId: string }) =>
      logMyNextEpisode({ data: { wikidataId: vars.wikidataId, on: todayISO() } }),

    onMutate: async (vars) => {
      await queryClient.cancelQueries({ queryKey: opts.queryKey });
      const previous = queryClient.getQueryData(opts.queryKey);
      queryClient.setQueryData(opts.queryKey, (old) =>
        old?.map((entry) => {
          if (entry.workWikidataId !== vars.wikidataId) return entry;
          const change = logNextEpisode(entry, entry.seasons ?? [], todayISO());
          return change ? { ...entry, ...change, updatedAt: new Date() } : entry;
        }),
      );
      return { previous };
    },

    onError: (_err, _vars, ctx) => {
      if (ctx) queryClient.setQueryData(opts.queryKey, ctx.previous);
    },

    onSettled: async () => {
      // More presses are waiting their turn: reading the list back now would undo them on screen.
      if (queryClient.isMutating({ mutationKey: LOG_NEXT }) > 1) return;
      await libraryChanged(queryClient);
      await router.invalidate();
    },
  });
}

/** "Again" on a done title in a list: one more time through, from today. */
export function useGoAgain() {
  const queryClient = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: (wikidataId: string) => goAgain({ data: { wikidataId, on: todayISO() } }),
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
