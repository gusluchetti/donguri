import { Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { SectionHeading } from "~/components/SectionHeading";
import { STATUS_LABELS, type StatusValue } from "~/features/entries/entries.tracking";
import { CoverThumb } from "~/features/works/components/CoverThumb";
import {
  around,
  displayMediaType,
  mediaTypeLabel,
  subkindLabel,
} from "~/features/works/works.format";
import type { Related, RelatedWork } from "~/features/works/works.related";
import { mediaTypeOf } from "~/features/works/works.view";
import { cn } from "~/lib/cn";
import { m } from "~/paraglide/messages";

type Tracked = Record<string, string | null>;

/** How many titles of a series, franchise or universe a title's page lists before being asked. */
const TITLES_FIRST = 5;

/** A row of a titles table: the title, and optionally what goes in a first column before it. */
type Row = { work: RelatedWork; lead?: ReactNode };

/**
 * A list of titles as a table: a small poster and the title as a link, what it is, its year and,
 * for someone with a catalog, its status there. `lead` names a first column (a number in a
 * series, how the title is related) filled from each row's own `lead`.
 */
function TitlesTable({
  rows,
  tracked,
  currentId,
  lead,
}: {
  rows: Row[];
  tracked: Tracked;
  currentId?: string;
  lead?: { heading: string; numeric?: boolean };
}) {
  const hasStatus = rows.some(({ work }) => tracked[work.wikidataId]);
  return (
    <table className="rt tight">
      <thead>
        <tr>
          {lead && <th className={lead.numeric ? "num" : undefined}>{lead.heading}</th>}
          <th>{m.title()}</th>
          <th>{m.type_2()}</th>
          <th className="num">{m.year()}</th>
          {hasStatus && <th>{m.status()}</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ work, lead: first }) => {
          const type = displayMediaType(mediaTypeOf(work.kind), work.isAnime ? "anime" : null);
          const status = tracked[work.wikidataId] as StatusValue | null | undefined;
          const current = work.wikidataId === currentId;
          const cell = (
            <>
              <CoverThumb
                title={work.title}
                year={work.year}
                genre={work.genre}
                mediaType={type}
                size={16}
              />
              <span>{work.title}</span>
            </>
          );
          return (
            <tr key={work.wikidataId} className={current ? "picked" : undefined}>
              {lead && <td className={lead.numeric ? "num" : "when"}>{first}</td>}
              <td>
                {current ? (
                  <span className="tc text-ink font-semibold" aria-current="true">
                    {cell}
                  </span>
                ) : (
                  <Link
                    to="/title/$wikidataId"
                    params={{ wikidataId: work.wikidataId }}
                    preload="intent"
                    className={cn("tc", status && "seen")}
                  >
                    {cell}
                  </Link>
                )}
              </td>
              <td>{subkindLabel(work.subkind) ?? mediaTypeLabel(type)}</td>
              <td className="num">{work.year}</td>
              {hasStatus && <td>{status ? STATUS_LABELS[status] : null}</td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/**
 * The titles of a series or franchise, in order. Wikidata numbers some series in full and most
 * in part; a column with one number in it says nothing, so the numbers show only when every
 * title listed has one.
 */
export function SeriesTable({
  members,
  tracked,
  currentId,
  first,
}: {
  members: RelatedWork[];
  tracked: Tracked;
  currentId?: string;
  /** Show this many, the current title among them, until the rest are asked for. */
  first?: number;
}) {
  const [all, setAll] = useState(false);
  const numbered = members.every((work) => work.ordinal !== null);
  const more = first ? members.length - first : 0;
  const listed =
    more > 0 && !all
      ? around(
          members,
          members.findIndex((work) => work.wikidataId === currentId),
          first as number,
        )
      : members;
  return (
    <>
      <TitlesTable
        rows={listed.map((work) => ({ work, lead: numbered ? work.ordinal : undefined }))}
        tracked={tracked}
        currentId={currentId}
        lead={numbered ? { heading: m.no(), numeric: true } : undefined}
      />
      {more > 0 && (
        <button type="button" className="linklike text-meta mt-1" onClick={() => setAll(!all)}>
          {all ? m.show_fewer() : m.show_n_more({ n: more })}
        </button>
      )}
    </>
  );
}

function Section({
  title,
  end,
  children,
}: {
  title: string;
  end?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="mt-6">
      <SectionHeading end={end}>{title}</SectionHeading>
      {children}
    </section>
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
        <button type="button" onClick={() => setShown(!shown)} className="linklike meta mt-4">
          {shown ? m.adult_hide({ count }) : m.adult_show({ count })}
        </button>
      ) : null,
  };
}

const plain = (works: RelatedWork[]): Row[] => works.map((work) => ({ work }));

/**
 * Everything a title is connected to, most specific first: the game an add-on belongs to, a
 * game's expansions, the series it sits in, and what came before, after and out of it.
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
    [m.preceded_by(), visible(related.previous)],
    [m.followed_by(), visible(related.next)],
    [m.based_on(), visible(related.basedOn)],
    [m.derived_work(), visible(related.adaptations)],
    [m.spin_off_of(), visible(related.spinOffOf)],
    [m.spin_off(), visible(related.spinOffs)],
  ];
  // One table for all of them: how each is related is its first column, said once per group.
  const linked = links.flatMap(([label, works]) =>
    works.map((work, i) => ({ work, lead: i === 0 ? label : null })),
  );

  return (
    <>
      {expansionOf.length > 0 && (
        <Section title={m.add_on_for()}>
          <TitlesTable rows={plain(expansionOf)} tracked={tracked} />
        </Section>
      )}

      {expansions.length > 0 && (
        <Section title={m.expansions_and_dlc()} end={expansions.length}>
          <TitlesTable rows={plain(expansions)} tracked={tracked} />
        </Section>
      )}

      {collections.map((collection) => {
        const label = collection.type;
        const members = visible(collection.members);
        // Counted only where the page has every title, not a part of a long list.
        const done =
          members.length === collection.total
            ? members.filter((work) => tracked[work.wikidataId] === "done").length
            : 0;
        return (
          <Section
            key={collection.wikidataId}
            // "The Simpsons franchise", but not "Marvel Cinematic Universe universe".
            title={
              collection.title.toLowerCase().includes(label)
                ? collection.title
                : m[`collection_${collection.type}`]({ title: collection.title })
            }
            end={
              <span>
                {done > 0 && `${m.n_done({ count: done })} · `}
                <Link
                  to="/collection/$wikidataId"
                  params={{ wikidataId: collection.wikidataId }}
                  preload="intent"
                >
                  {m.all_n({ n: collection.total })}
                </Link>
              </span>
            }
          >
            <SeriesTable
              members={members}
              tracked={tracked}
              currentId={currentId}
              first={TITLES_FIRST}
            />
          </Section>
        );
      })}

      {linked.length > 0 && (
        <Section title={m.related()}>
          <TitlesTable rows={linked} tracked={tracked} lead={{ heading: m.how() }} />
        </Section>
      )}

      {toggle}
    </>
  );
}
