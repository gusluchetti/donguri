import { Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { StatusIcon } from "~/features/entries/components/StatusIcon";
import {
  STATUS_BUTTON_COLORS,
  STATUS_ORDER,
  type StatusValue,
} from "~/features/entries/entries.tracking";
import { displayMediaType, mediaTypeLabel, STAMP_COLORS } from "~/features/works/works.format";
import type { Related, RelatedWork } from "~/features/works/works.related";
import { mediaTypeOf } from "~/features/works/works.view";

type Tracked = Record<string, string | null>;

const CARD = "rounded border border-dg-border-subtle bg-dg-surface mb-g3 sm:mb-g4";
const PAD = "clamp(8px, 2%, 16px)";
const COLLECTION_LABEL = { series: "series", franchise: "franchise", universe: "universe" };
const SUBKIND_LABEL: Record<string, string> = {
  expansion: "expansion",
  dlc: "DLC",
  compilation: "compilation",
  short: "short",
  tv_film: "TV film",
  miniseries: "miniseries",
  ova: "OVA",
  ona: "ONA",
};

function typeOf(work: RelatedWork): string {
  return displayMediaType(mediaTypeOf(work.kind), work.isAnime ? "anime" : null);
}

/** One related title: a link to its page, with what it is and whether you have tracked it. */
export function RelatedRow({
  work,
  tracked,
  current = false,
  showOrdinal = false,
}: {
  work: RelatedWork;
  tracked: Tracked;
  current?: boolean;
  showOrdinal?: boolean;
}) {
  const type = typeOf(work);
  const status = tracked[work.wikidataId];
  const valid = STATUS_ORDER.includes(status as StatusValue) ? (status as StatusValue) : null;
  const detail = [
    SUBKIND_LABEL[work.subkind ?? ""] ?? mediaTypeLabel(type),
    work.year ? String(work.year) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const body = (
    <>
      {showOrdinal && (
        <span className="w-6 shrink-0 text-right text-[0.7rem] font-mono text-dg-text-tertiary tabular-nums">
          {work.ordinal ?? ""}
        </span>
      )}
      <span
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ backgroundColor: STAMP_COLORS[type] ?? "var(--color-dg-accent)" }}
        aria-hidden
      />
      <span
        className={`min-w-0 flex-1 truncate text-[0.8rem] ${current ? "font-semibold text-dg-text" : "text-dg-text-secondary"}`}
      >
        {work.title}
      </span>
      {valid && (
        <span
          className={`px-1 py-[2px] rounded-sm border shrink-0 leading-none flex items-center ${STATUS_BUTTON_COLORS[valid]}`}
        >
          <StatusIcon status={valid} size={9} />
        </span>
      )}
      <span className="shrink-0 text-[0.65rem] font-mono text-dg-text-tertiary tabular-nums lowercase">
        {detail}
      </span>
    </>
  );

  const className = "flex items-center gap-2 py-1 px-1.5 -mx-1.5 rounded-sm no-underline";
  if (current) {
    return (
      <div className={`${className} bg-dg-elevated`} aria-current="true">
        {body}
      </div>
    );
  }
  return (
    <Link
      to="/title/$wikidataId"
      params={{ wikidataId: work.wikidataId }}
      state={{ back: true }}
      preload="intent"
      className={`${className} hover:bg-dg-row-hover`}
    >
      {body}
    </Link>
  );
}

function Section({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={CARD} style={{ padding: PAD }}>
      <div className="flex items-baseline justify-between gap-3 mb-2">
        <h3 className="text-[0.7rem] text-dg-text-tertiary uppercase tracking-wider m-0">
          {title}
        </h3>
        {aside}
      </div>
      {children}
    </div>
  );
}

function Rows({ works, tracked }: { works: RelatedWork[]; tracked: Tracked }) {
  return (
    <>
      {works.map((work) => (
        <RelatedRow key={work.wikidataId} work={work} tracked={tracked} />
      ))}
    </>
  );
}

/**
 * Adult titles listed beside a work that is not adult are left out until asked for. Returns
 * the filter to pass lists through and the button that turns it off, when there is anything
 * to show.
 */
export function useAdultTitles(works: RelatedWork[]) {
  const [shown, setShown] = useState(false);
  const count = new Set(works.filter((work) => work.hidden).map((work) => work.wikidataId)).size;
  return {
    visible: (list: RelatedWork[]) => (shown ? list : list.filter((work) => !work.hidden)),
    toggle:
      count > 0 ? (
        <button
          type="button"
          onClick={() => setShown(!shown)}
          className="block mx-auto mb-g3 bg-transparent border-0 p-1 cursor-pointer text-[0.65rem] font-mono text-dg-text-tertiary lowercase hover:text-dg-text-secondary"
        >
          {shown ? "hide" : "show"} {count} adult {count === 1 ? "title" : "titles"}
        </button>
      ) : null,
  };
}

/** How many of these the user has in their library, as "3 of 6 tracked". */
function trackedCount(works: RelatedWork[], tracked: Tracked): string | null {
  const n = works.filter((work) => tracked[work.wikidataId]).length;
  return n > 0 ? `${n} of ${works.length} tracked` : null;
}

/**
 * Everything a title is connected to, most specific first: the game an add-on belongs to, a
 * game's expansions, what came before and after, the series it sits in, and what it is based on.
 */
export function RelatedSections({
  related,
  currentId,
  tracked,
}: {
  related: Related;
  currentId: string;
  tracked: Tracked;
}) {
  const { collections, ...lists } = related;
  const { visible, toggle } = useAdultTitles([
    ...Object.values(lists).flat(),
    ...collections.flatMap((collection) => collection.members),
  ]);
  const expansionOf = visible(related.expansionOf);
  const expansions = visible(related.expansions);
  const links: [string, RelatedWork[]][] = [
    ["Preceded by", visible(related.previous)],
    ["Followed by", visible(related.next)],
    ["Based on", visible(related.basedOn)],
    ["Derived works", visible(related.adaptations)],
    ["Spin-off of", visible(related.spinOffOf)],
    ["Spin-offs", visible(related.spinOffs)],
  ];
  const shownLinks = links.filter(([, works]) => works.length > 0);

  return (
    <>
      {expansionOf.length > 0 && (
        <Section title="Add-on for">
          <Rows works={expansionOf} tracked={tracked} />
        </Section>
      )}

      {expansions.length > 0 && (
        <Section
          title="Expansions and DLC"
          aside={
            <span className="text-[0.65rem] font-mono text-dg-text-tertiary">
              {trackedCount(expansions, tracked) ?? expansions.length}
            </span>
          }
        >
          <Rows works={expansions} tracked={tracked} />
        </Section>
      )}

      {collections.map((collection) => (
        <Section
          key={collection.wikidataId}
          title={`${collection.title} · ${COLLECTION_LABEL[collection.type]}`}
          aside={
            <Link
              to="/collection/$wikidataId"
              params={{ wikidataId: collection.wikidataId }}
              preload="intent"
              className="text-[0.65rem] font-mono text-dg-accent/80 no-underline lowercase shrink-0"
            >
              all {collection.total} {"→"}
            </Link>
          }
        >
          {visible(collection.members).map((work) => (
            <RelatedRow
              key={work.wikidataId}
              work={work}
              tracked={tracked}
              current={work.wikidataId === currentId}
              showOrdinal={collection.members.some((member) => member.ordinal !== null)}
            />
          ))}
        </Section>
      ))}

      {shownLinks.length > 0 && (
        <Section title="Related">
          {shownLinks.map(([label, works]) => (
            <div key={label} className="mb-1.5 last:mb-0">
              <div className="text-[0.65rem] text-dg-text-tertiary lowercase mb-0.5">{label}</div>
              <Rows works={works} tracked={tracked} />
            </div>
          ))}
        </Section>
      )}

      {toggle}
    </>
  );
}
