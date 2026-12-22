import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useCallback, useState } from "react";
import type { EntryView } from "~/features/entries/entries.functions";
import { entryOptions } from "~/features/entries/entries.queries";
import { CoverThumb } from "~/features/works/components/CoverThumb";
import { Facts } from "~/features/works/components/Facts";
import { KindWord } from "~/features/works/components/KindWord";
import { displayMediaType, genrePair } from "~/features/works/works.format";
import type { FullWork } from "~/features/works/works.functions";
import { workOptions } from "~/features/works/works.queries";
import type { WorkView } from "~/features/works/works.view";
import { useSettled } from "~/hooks/use-settled";
import { cn } from "~/lib/cn";
import { m } from "~/paraglide/messages";
import { useTitleLog } from "./title/-log";
import { TrackingPanel } from "./title/-tracking";

/**
 * The picked row changes with every key press. A title not held yet is asked for once the pick
 * rests; one already held (pointed at, next to the pick, seen before) opens with no wait.
 */
const SETTLE_MS = 150;

/** The title's log, as on its own page, without the page's keyboard shortcuts. */
function PreviewLog({ work, entry }: { work: FullWork; entry: EntryView | null }) {
  const log = useTitleLog(work, entry);
  return <TrackingPanel {...log.panel} shortcuts={false} />;
}

/**
 * Fetches what the preview shows of a title, ahead of its being picked: the row a pointer rests
 * on, the rows next to the picked one. A title in nobody's catalog has no entry to ask for.
 */
export function usePreviewPrefetch(signedIn: boolean, trackedIds: Record<string, string | null>) {
  const queryClient = useQueryClient();
  return useCallback(
    (item: WorkView | undefined) => {
      if (!item) return;
      queryClient.prefetchQuery(workOptions(item.wikidataId));
      if (signedIn && trackedIds[item.wikidataId]) {
        queryClient.prefetchQuery(entryOptions(item.wikidataId));
      }
    },
    [queryClient, signedIn, trackedIds],
  );
}

type PreviewProps = {
  item: WorkView;
  /** The line under the title, after the kind: "1989 · United States · 814 ep". */
  meta: string;
  seen: boolean;
  signedIn: boolean;
};

/** One title with all the preview shows of it. `work` is null for a title the catalog has lost. */
type Shown = PreviewProps & { work: FullWork | null; entry: EntryView | null };

const SHOWN_KEYS = ["item", "meta", "seen", "signedIn", "work", "entry"] as const;

/**
 * The title picked in the search results, opened beside them. It changes in one go: the poster
 * and title the result already knows wait for the title's log and facts, and the title shown
 * before stays until they are here. Most picks are held already, so most change at once. The
 * title, and "More…" under the facts, open its page.
 */
export function Preview(props: PreviewProps) {
  const { item, seen, signedIn } = props;
  const id = item.wikidataId;
  const rested = useSettled(id, SETTLE_MS) === id;
  const { data: work } = useQuery({ ...workOptions(id), enabled: rested });
  // Only a title in this person's catalog has an entry to wait for.
  const hasEntry = signedIn && seen;
  const { data: saved } = useQuery({ ...entryOptions(id), enabled: hasEntry && rested });
  const entry = hasEntry ? saved : null;

  // What is here of the picked title: all of it, or nothing yet.
  const now: Shown | null =
    work !== undefined && entry !== undefined
      ? // A title merged into another comes back under the other's id: its row has no more to show.
        { ...props, work: work?.wikidataId === id ? work : null, entry }
      : null;
  const [held, setHeld] = useState<Shown | null>(null);
  const changed = !!now && !(held && SHOWN_KEYS.every((key) => held[key] === now[key]));
  if (changed) setHeld(now);
  const shown = changed ? now : held;

  return (
    <aside className="preview" aria-label={m.the_picked_title()} aria-busy={!now}>
      {shown && <PreviewTitle {...shown} />}
    </aside>
  );
}

function PreviewTitle({ item, meta, seen, signedIn, work, entry }: Shown) {
  const type = displayMediaType(item.mediaType, item.animationOrigin);
  const title = { to: "/title/$wikidataId", params: { wikidataId: item.wikidataId } } as const;

  return (
    <>
      <div className="pv">
        <div className="aspect-[2/3]">
          <CoverThumb
            title={item.title}
            mediaType={type}
            year={item.startYear}
            genre={genrePair(item.genres)}
            size={160}
            posterUrl={item.posterUrl ?? undefined}
          />
        </div>
        <div className="min-w-0">
          <h2>
            <Link {...title} className={cn(seen && "seen")}>
              {item.title}
            </Link>
          </h2>
          <p className="meta m-0">
            <KindWord type={type} />
            {meta && ` · ${meta}`}
          </p>
          {item.description && <p className="m-0 mt-1 text-cell">{item.description}</p>}
        </div>
      </div>
      {signedIn && work && <PreviewLog key={work.wikidataId} work={work} entry={entry} />}
      {work && (
        <Facts
          work={work}
          more={
            <Link {...title} className="text-meta self-start">
              {m.more()}
            </Link>
          }
        />
      )}
    </>
  );
}
