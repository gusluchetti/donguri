import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { StatusIcon } from "~/features/catalog/components/StatusIcon";
import {
  displayMediaType,
  mediaTypeLabel,
  STAMP_COLORS,
  STATUS_BUTTON_COLORS,
  STATUS_ORDER,
  type StatusValue,
} from "~/features/media/media-types";
import type { Related, RelatedWork } from "~/features/works/works.related";
import { mediaTypeOf } from "~/features/works/works-as-media";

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
    SUBKIND_LABEL[work.subkind ?? ""] ?? mediaTypeLabel(type, true),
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
      to="/catalog/$wikidataId"
      params={{ wikidataId: work.wikidataId }}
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
  const links: [string, RelatedWork[]][] = [
    ["Preceded by", related.previous],
    ["Followed by", related.next],
    ["Based on", related.basedOn],
    ["Derived works", related.adaptations],
    ["Spin-off of", related.spinOffOf],
    ["Spin-offs", related.spinOffs],
  ];
  const shownLinks = links.filter(([, works]) => works.length > 0);

  return (
    <>
      {related.expansionOf.length > 0 && (
        <Section title="Add-on for">
          <Rows works={related.expansionOf} tracked={tracked} />
        </Section>
      )}

      {related.expansions.length > 0 && (
        <Section
          title="Expansions and DLC"
          aside={
            <span className="text-[0.65rem] font-mono text-dg-text-tertiary">
              {trackedCount(related.expansions, tracked) ?? related.expansions.length}
            </span>
          }
        >
          <Rows works={related.expansions} tracked={tracked} />
        </Section>
      )}

      {related.collections.map((collection) => (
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
          {collection.members.map((work) => (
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
    </>
  );
}
