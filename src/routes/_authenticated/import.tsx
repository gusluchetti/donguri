import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "~/components/Button";
import { LinkButton } from "~/components/LinkButton";
import { PageScroll } from "~/components/PageScroll";
import { SectionHeading } from "~/components/SectionHeading";
import { authOptions } from "~/features/account/account.queries";
import { ImportStart, type Matched, picked, SOURCES, useUndo } from "~/features/import/ImportStart";
import { type Candidate, type ImportRow, inRequests, toWrite } from "~/features/import/import";
import { beginMyImport, importMyRows, shareMyImport } from "~/features/import/import.functions";
import { importOptions } from "~/features/import/import.queries";
import { playedFor, STATUS_LABELS, typeLabel, typePlural } from "~/features/works/works.format";
import { pageTitle } from "~/lib/og";
import { libraryChanged } from "~/lib/query";
import { m } from "~/paraglide/messages";

export const Route = createFileRoute("/_authenticated/import")({
  loader: ({ context }) => context.queryClient.ensureQueryData(importOptions()),
  head: () => ({ meta: [{ title: pageTitle(m.import_()) }] }),
  component: ImportPage,
});

function ImportPage() {
  const [file, setFile] = useState(picked.file);
  // Only for the page it was picked for: coming back later starts with no file.
  useEffect(() => {
    picked.file = null;
  }, []);
  return (
    <PageScroll>
      <div className="page py-4 sm:py-6">
        <h1 className="page-title">{m.import_()}</h1>
        {file ? (
          <Review file={file} onBack={() => setFile(null)} />
        ) : (
          <div className="mt-3 max-w-[720px]">
            <ImportStart onRead={setFile} />
          </div>
        )}
      </div>
    </PageScroll>
  );
}

const typeOf = ({ type }: Candidate) => typeLabel(type);
const inWords = (candidate: Candidate) =>
  [
    candidate.title,
    candidate.season !== null && m.season_n({ n: candidate.season }),
    typeOf(candidate),
    candidate.year,
  ]
    .filter(Boolean)
    .join(" · ");

const ROWS_SHOWN = 20;

/** What the file holds, before anything is written. */
function Review({ file, onBack }: { file: Matched; onBack: () => void }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { source, matches } = file;
  // Saving an album on Spotify does not say it was heard: the person says, once for all.
  const [albums, setAlbums] = useState<"done" | "next">("done");
  const hasAlbums = source === "spotify" && file.rows.some((row) => row.kinds[0] === "album");
  const rows = useMemo(
    () =>
      albums === "done"
        ? file.rows
        : file.rows.map(
            (row): ImportRow =>
              row.kinds[0] === "album" ? { ...row, status: albums, times: [] } : row,
          ),
    [file.rows, albums],
  );
  // What was picked for the rows that could be several titles, by the row's place.
  const [picked, setPicked] = useState<Record<number, Candidate>>({});
  // The found rows that are not to be brought, by their place.
  const [left, setLeft] = useState<ReadonlySet<number>>(new Set());
  const [notes, setNotes] = useState(false);
  const [all, setAll] = useState(false);
  const [done, setDone] = useState(0);
  // Trying again goes on with the same import, so undoing takes back all of it.
  const begun = useRef(false);

  const { found, unsure, missing } = useMemo(() => {
    const numbered = rows.map((row, at) => ({ row, at, match: matches[at] }));
    return {
      found: numbered.filter(({ match }) => match.sure),
      unsure: numbered.filter(({ match }) => !match.sure && match.candidates.length > 0),
      missing: numbered.filter(({ match }) => match.candidates.length === 0),
    };
  }, [rows, matches]);
  const picks = [
    ...found.flatMap(({ row, at, match }) =>
      left.has(at) ? [] : [{ row, to: match.candidates[0] }],
    ),
    ...unsure.flatMap(({ row, at }) => (picked[at] ? { row, to: picked[at] } : [])),
  ];
  const titles = new Set(picks.map(({ to }) => to.id)).size;
  const hasNotes = rows.some((row) => row.note);

  const write = useMutation({
    mutationFn: async () => {
      if (!begun.current) await beginMyImport({ data: { source } });
      begun.current = true;
      const total = { added: 0, filled: 0, same: 0 };
      let sent = 0;
      for (const request of inRequests(
        picks.map(({ row, to }) => ({ id: to.id, season: to.season, row: toWrite(row, notes) })),
      )) {
        const counts = await importMyRows({ data: { picks: request, notes } });
        total.added += counts.added;
        total.filled += counts.filled;
        total.same += counts.same;
        sent += request.length;
        setDone(Math.round((sent / picks.length) * 100));
      }
      await shareMyImport();
      return total;
    },
    onSettled: async () => {
      // The session says "welcomed" from the first import on.
      await queryClient.fetchQuery({ ...authOptions(), staleTime: 0 });
      await libraryChanged(queryClient);
      await router.invalidate();
    },
  });

  if (write.data) return <Result counts={write.data} />;

  const shown = all ? found : found.slice(0, ROWS_SHOWN);
  return (
    <>
      <p className="meta m-0">{SOURCES[source].name()}</p>
      <dl className="stats">
        <Figure n={found.length} of={m.found()} />
        <Figure n={unsure.length} of={m.to_check()} />
        <Figure n={missing.length} of={m.not_found()} />
      </dl>
      {hasAlbums && (
        <label className="mt-3 flex items-center gap-2">
          {typePlural("album")}
          <select
            className="field"
            value={albums}
            onChange={(e) => setAlbums(e.target.value as typeof albums)}
          >
            <option value="done">{STATUS_LABELS.done}</option>
            <option value="next">{STATUS_LABELS.next}</option>
          </select>
        </label>
      )}
      {hasNotes && (
        <label className="mt-3 flex items-center gap-2">
          <input type="checkbox" checked={notes} onChange={(e) => setNotes(e.target.checked)} />
          {m.bring_notes_too()}
        </label>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          disabled={!titles || write.isPending}
          onClick={() => write.mutate()}
        >
          {write.isPending ? (
            <span className="dg-ellipsis">{m.importing({ percent: done })}</span>
          ) : (
            m.import_n_titles({ count: titles })
          )}
        </Button>
        <Button disabled={write.isPending} onClick={onBack}>
          {m.cancel()}
        </Button>
        {write.isError && <span role="alert">{m.something_went_wrong_try_again()}</span>}
      </div>

      {unsure.length > 0 && (
        <section className="mt-6">
          <SectionHeading>{m.to_check()}</SectionHeading>
          <table className="rt tight">
            <tbody>
              {unsure.map(({ row, at, match }) => (
                <tr key={at}>
                  <td>{fileTitle(row)}</td>
                  <td>
                    <select
                      className="field w-full"
                      aria-label={row.title}
                      value={match.candidates.indexOf(picked[at])}
                      onChange={(e) => {
                        const { [at]: _, ...rest } = picked;
                        const to = match.candidates[Number(e.target.value)];
                        setPicked(to ? { ...rest, [at]: to } : rest);
                      }}
                    >
                      <option value={-1}>{m.skip()}</option>
                      {match.candidates.map((candidate, i) => (
                        <option key={`${candidate.id} ${candidate.season}`} value={i}>
                          {inWords(candidate)}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {missing.length > 0 && (
        <section className="mt-6">
          <SectionHeading
            end={
              <button
                type="button"
                className="linklike"
                onClick={() => saveList(missing.map(({ row }) => fileTitle(row)))}
              >
                {m.download()}
              </button>
            }
          >
            {m.not_found()}
          </SectionHeading>
          <p className="m-0 mt-2 text-ink-2">
            {missing
              .slice(0, ROWS_SHOWN)
              .map(({ row }) => fileTitle(row))
              .join(", ")}
            {missing.length > ROWS_SHOWN && `, +${missing.length - ROWS_SHOWN}`}
          </p>
        </section>
      )}

      {found.length > 0 && (
        <section className="mt-6">
          <SectionHeading
            end={
              found.length > ROWS_SHOWN && (
                <button type="button" className="linklike" onClick={() => setAll(!all)}>
                  {all ? m.fewer() : m.see_all()}
                </button>
              )
            }
          >
            {m.found()}
          </SectionHeading>
          <table className="rt tight">
            <thead>
              <tr>
                <th className="w-px">
                  <input
                    type="checkbox"
                    aria-label={m.everything()}
                    checked={left.size === 0}
                    onChange={() =>
                      setLeft(new Set(left.size === 0 ? found.map(({ at }) => at) : []))
                    }
                  />
                </th>
                <th>{m.title()}</th>
                <th className="max-sm:hidden">{m.type_2()}</th>
                <th>{m.status()}</th>
                <th className="num">{source === "steam" ? m.played() : m.rating()}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(({ row, at, match: { candidates } }) => (
                <tr key={at}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={candidates[0].title}
                      checked={!left.has(at)}
                      onChange={(e) => {
                        const next = new Set(left);
                        if (e.target.checked) next.delete(at);
                        else next.add(at);
                        setLeft(next);
                      }}
                    />
                  </td>
                  <td>
                    {candidates[0].title}
                    {candidates[0].season !== null && (
                      <span className="meta"> {m.season_n({ n: candidates[0].season })}</span>
                    )}
                  </td>
                  <td className="max-sm:hidden">{typeOf(candidates[0])}</td>
                  <td>{STATUS_LABELS[row.status]}</td>
                  <td className="num">
                    {source === "steam" ? playedFor(row.minutesPlayed) : row.rating}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}

const fileTitle = ({ title, by, year }: ImportRow) =>
  [year ? `${title} (${year})` : title, by].filter(Boolean).join(" · ");

function saveList(titles: string[]) {
  const url = URL.createObjectURL(new Blob([`${titles.join("\n")}\n`], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "donguri-not-found.txt";
  link.click();
  URL.revokeObjectURL(url);
}

/** A count, unless there is nothing to count. */
const Figure = ({ n, of }: { n: number; of: string }) =>
  n > 0 && (
    <div>
      <dt>{of}</dt>
      <dd>{n}</dd>
    </div>
  );

function Result({ counts }: { counts: { added: number; filled: number; same: number } }) {
  const undo = useUndo();
  if (undo.isSuccess) return <p className="m-0 mt-3">{m.undone()}</p>;
  return (
    <>
      <dl className="stats">
        <Figure n={counts.added} of={m.added()} />
        <Figure n={counts.filled} of={m.filled_in()} />
        <Figure n={counts.same} of={m.there_already()} />
      </dl>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <LinkButton to="/" variant="primary">
          {m.catalog()}
        </LinkButton>
        <Button disabled={undo.isPending} onClick={() => undo.mutate()}>
          {m.undo()}
        </Button>
        {undo.isError && <span role="alert">{undo.error.message}</span>}
      </div>
    </>
  );
}
