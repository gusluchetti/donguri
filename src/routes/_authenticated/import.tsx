import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { Button } from "~/components/Button";
import { LinkButton } from "~/components/LinkButton";
import { PageScroll } from "~/components/PageScroll";
import { RelativeDay } from "~/components/RelativeDay";
import { SectionHeading } from "~/components/SectionHeading";
import { STATUS_LABELS } from "~/features/entries/entries.tracking";
import {
  type Candidate,
  type ImportRow,
  type ImportSource,
  inRequests,
  type Match,
  MOST_ROWS,
  ROWS_A_REQUEST,
  toFind,
  toWrite,
} from "~/features/import/import";
import { type ReadFile, readFile, UnknownFile } from "~/features/import/import.files";
import {
  beginMyImport,
  importMyRows,
  matchMyRows,
  shareMyImport,
  undoMyImport,
} from "~/features/import/import.functions";
import { lastImportOptions } from "~/features/import/import.queries";
import { displayMediaType, mediaTypeLabel } from "~/features/works/works.format";
import { pageTitle } from "~/lib/og";
import { libraryChanged } from "~/lib/query";
import { m } from "~/paraglide/messages";

export const Route = createFileRoute("/_authenticated/import")({
  loader: ({ context }) => context.queryClient.ensureQueryData(lastImportOptions()),
  head: () => ({ meta: [{ title: pageTitle(m.import_()) }] }),
  component: ImportPage,
});

const SOURCES: Record<ImportSource, { name: () => string; brings: () => string; at: string }> = {
  myanimelist: {
    name: () => "MyAnimeList",
    brings: () => m.anime_and_manga(),
    at: "https://myanimelist.net/panel.php?go=export",
  },
  imdb: {
    name: () => "IMDb",
    brings: () => m.ratings_or_watchlist(),
    at: "https://www.imdb.com/exports/",
  },
  trakt: {
    name: () => "Trakt",
    brings: () => m.movies_and_tv(),
    at: "https://trakt.tv/settings/data",
  },
  podcasts: {
    name: () => m.podcast_apps(),
    brings: () => m.an_opml_file(),
    at: "https://support.pocketcasts.com/article/opml-export",
  },
};

interface Matched extends ReadFile {
  matches: Match[];
}

function ImportPage() {
  const [file, setFile] = useState<Matched | null>(null);
  return (
    <PageScroll>
      <div className="page py-4 sm:py-6">
        <h1 className="page-title">{m.import_()}</h1>
        {file ? <Review file={file} onBack={() => setFile(null)} /> : <Start onRead={setFile} />}
      </div>
    </PageScroll>
  );
}

/** Where to get a file, and the field for it. The file says itself which service it is from. */
function Start({ onRead }: { onRead: (file: Matched) => void }) {
  const [done, setDone] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const read = useMutation({
    mutationFn: async (blob: File) => {
      const file = await readFile(blob);
      if (!file.rows.length || file.rows.length > MOST_ROWS) throw new UnknownFile("no titles");
      const matches: Match[] = [];
      for (let at = 0; at < file.rows.length; at += ROWS_A_REQUEST) {
        setDone(Math.round((at / file.rows.length) * 100));
        const rows = file.rows.slice(at, at + ROWS_A_REQUEST).map(toFind);
        matches.push(...(await matchMyRows({ data: { rows } })));
      }
      return { ...file, matches };
    },
    onSuccess: onRead,
    onSettled: () => setDone(0),
  });

  return (
    <>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button variant="primary" disabled={read.isPending} onClick={() => input.current?.click()}>
          {read.isPending ? (
            <span className="dg-ellipsis">{m.reading({ percent: done })}</span>
          ) : (
            m.pick_a_file()
          )}
        </Button>
        <input
          ref={input}
          type="file"
          hidden
          accept=".xml,.gz,.csv,.zip,.opml"
          onChange={(e) => {
            const [picked] = e.target.files ?? [];
            // Emptied, so the same file can be picked again after a failure.
            e.target.value = "";
            if (picked) read.mutate(picked);
          }}
        />
        {read.isError && (
          <span role="alert">
            {read.error instanceof UnknownFile || read.error instanceof SyntaxError
              ? m.donguri_cannot_read_that_file()
              : m.something_went_wrong_try_again()}
          </span>
        )}
      </div>
      <div className="split">
        <section className="mt-4">
          <SectionHeading>{m.services()}</SectionHeading>
          <table className="rt tight">
            <tbody>
              {Object.entries(SOURCES).map(([id, { name, brings, at }]) => (
                <tr key={id}>
                  <td>
                    <b>{name()}</b>
                  </td>
                  <td>{brings()}</td>
                  <td className="num">
                    <a href={at} target="_blank" rel="noopener noreferrer">
                      {m.get_the_file()}
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <LastImport />
      </div>
    </>
  );
}

/** The import before, for as long as it can be undone. */
function LastImport() {
  const { data: last } = useQuery(lastImportOptions());
  const undo = useUndo();
  if (!last) return null;
  return (
    <section className="mt-4">
      <SectionHeading>{m.last_import()}</SectionHeading>
      <p className="m-0 mt-2">
        {SOURCES[last.source as ImportSource]?.name()} · {m.titles_in_it({ count: last.titles })} ·{" "}
        <RelativeDay date={last.madeAt} />
      </p>
      <Button className="mt-2" disabled={undo.isPending} onClick={() => undo.mutate()}>
        {m.undo()}
      </Button>
      {undo.isError && (
        <p className="m-0 mt-2" role="alert">
          {undo.error.message}
        </p>
      )}
    </section>
  );
}

function useUndo() {
  const queryClient = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: () => undoMyImport(),
    onSuccess: async () => {
      await libraryChanged(queryClient);
      await router.invalidate();
    },
  });
}

const typeOf = ({ mediaType, animationOrigin }: Candidate) =>
  mediaTypeLabel(displayMediaType(mediaType, animationOrigin));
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
  const { source, rows, matches } = file;
  // What was picked for the rows that could be several titles, by the row's place.
  const [picked, setPicked] = useState<Record<number, Candidate>>({});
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
    ...found.map(({ row, match }) => ({ row, to: match.candidates[0] })),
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
              .join(" · ")}
            {missing.length > ROWS_SHOWN && ` · +${missing.length - ROWS_SHOWN}`}
          </p>
        </section>
      )}

      {found.length > 0 && (
        <section className="mt-6">
          <SectionHeading
            end={
              found.length > ROWS_SHOWN && (
                <button type="button" className="linklike" onClick={() => setAll(!all)}>
                  {all ? m.fewer() : m.all_n({ n: found.length })}
                </button>
              )
            }
          >
            {m.found()}
          </SectionHeading>
          <table className="rt tight">
            <thead>
              <tr>
                <th>{m.title()}</th>
                <th className="max-sm:hidden">{m.type_2()}</th>
                <th>{m.status()}</th>
                <th className="num">{m.rating()}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(({ row, at, match: { candidates } }) => (
                <tr key={at}>
                  <td>
                    {candidates[0].title}
                    {candidates[0].season !== null && (
                      <span className="meta"> {m.season_n({ n: candidates[0].season })}</span>
                    )}
                  </td>
                  <td className="max-sm:hidden">{typeOf(candidates[0])}</td>
                  <td>{STATUS_LABELS[row.status]}</td>
                  <td className="num">{row.rating}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}

const fileTitle = ({ title, year }: ImportRow) => (year ? `${title} (${year})` : title);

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
