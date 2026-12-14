import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CoverThumb } from "~/features/works/components/CoverThumb";
import { Facts } from "~/features/works/components/Facts";
import { KindWord } from "~/features/works/components/KindWord";
import { displayMediaType } from "~/features/works/works.format";
import type { FullWork } from "~/features/works/works.functions";
import { workOptions } from "~/features/works/works.queries";
import type { WorkView } from "~/features/works/works.view";
import { cn } from "~/lib/cn";
import { useTitleLog } from "./title/-log";
import { TrackingPanel } from "./title/-tracking";

/** The picked row changes with every key press: the rest of the title is asked for once it rests. */
const SETTLE_MS = 150;

function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/** The title's log, as on its own page, without the page's keyboard shortcuts. */
function PreviewLog({ work }: { work: FullWork }) {
  const log = useTitleLog(work);
  return <TrackingPanel {...log.panel} shortcuts={false} />;
}

/**
 * The row picked in the search table, opened before it: what the row already knows at once,
 * then the title's log and facts when they arrive. The title, and "More…" under the facts, open its page.
 */
export function Preview({
  item,
  meta,
  seen,
  signedIn,
}: {
  item: WorkView;
  /** The line under the title, after the kind: "1989 · United States · 814 ep". */
  meta: string;
  seen: boolean;
  signedIn: boolean;
}) {
  const type = displayMediaType(item.mediaType, item.animationOrigin);
  const id = useSettled(item.wikidataId, SETTLE_MS);
  const { data } = useQuery(workOptions(id));
  const work = data?.wikidataId === item.wikidataId ? data : null;
  const title = { to: "/title/$wikidataId", params: { wikidataId: item.wikidataId } } as const;

  return (
    <aside className="preview" aria-label="The picked title">
      <div className="pv">
        <div className="aspect-[2/3]">
          <CoverThumb
            title={item.title}
            mediaType={type}
            year={item.startYear}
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
      {signedIn && work && <PreviewLog key={work.wikidataId} work={work} />}
      {work && (
        <Facts
          work={work}
          more={
            <Link {...title} className="text-meta self-start">
              More…
            </Link>
          }
        />
      )}
    </aside>
  );
}
