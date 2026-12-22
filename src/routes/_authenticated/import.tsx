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
  readSteam,
  shareMyImport,
  undoMyImport,
} from "~/features/import/import.functions";
import { importOptions } from "~/features/import/import.queries";
import { displayMediaType, kindPlural, mediaTypeLabel } from "~/features/works/works.format";
import { pageTitle } from "~/lib/og";
import { libraryChanged } from "~/lib/query";
import { m } from "~/paraglide/messages";

export const Route = createFileRoute("/_authenticated/import")({
  loader: ({ context }) => context.queryClient.ensureQueryData(importOptions()),
  head: () => ({ meta: [{ title: pageTitle(m.import_()) }] }),
  component: ImportPage,
});

/** Each service: what it brings, and the page where it gives you your file. */
const SOURCES: Record<ImportSource, { name: () => string; brings: () => string; at?: string }> = {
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
  letterboxd: {
    name: () => "Letterboxd",
    brings: () => kindPlural("movie"),
    at: "https://letterboxd.com/settings/data/",
  },
  trakt: {
    name: () => "Trakt",
    brings: () => m.movies_and_tv(),
    at: "https://trakt.tv/settings/data",
  },
  goodreads: {
    name: () => "Goodreads",
    brings: () => kindPlural("book"),
    at: "https://www.goodreads.com/review/import",
  },
  storygraph: {
    name: () => "StoryGraph",
    brings: () => kindPlural("book"),
    at: "https://app.thestorygraph.com/user-export",
  },
  spotify: {
    name: () => "Spotify",
    brings: () => m.saved_albums_and_podcasts(),
    at: "https://www.spotify.com/account/privacy/",
  },
  // Not a file: its games are asked for by the name of a profile.
  steam: { name: () => "Steam", brings: () => kindPlural("game") },
  podcasts: {
    name: () => m.podcast_apps(),
    brings: () => m.an_opml_file(),
    at: "https://support.pocketcasts.com/article/opml-export",
  },
};

/** What a person is told when there is nothing to read. */
class Refused extends Error {}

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
  const { data } = useQuery(importOptions());
  const read = useMutation({
    mutationFn: async (from: File | string) => {
      const file = typeof from === "string" ? await readProfile(from) : await readFile(from);
      if (file.rows.length > MOST_ROWS) throw new UnknownFile("too many titles");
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
          accept=".xml,.gz,.csv,.zip,.opml,.json"
          onChange={(e) => {
            const [picked] = e.target.files ?? [];
            // Emptied, so the same file can be picked again after a failure.
            e.target.value = "";
            if (picked) read.mutate(picked);
          }}
        />
        {read.isError && (
          <span role="alert">
            {read.error instanceof Refused
              ? read.error.message
              : read.error instanceof UnknownFile || read.error instanceof SyntaxError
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
              {Object.entries(SOURCES).map(
                ([id, { name, brings, at }]) =>
                  at && (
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
                  ),
              )}
            </tbody>
          </table>
          {data?.steam && (
            <form
              className="mt-4"
              onSubmit={(e) => {
                e.preventDefault();
                read.mutate(String(new FormData(e.currentTarget).get("profile")));
              }}
            >
              <SectionHeading>Steam</SectionHeading>
              <div className="mt-2 flex gap-2">
                <input
                  name="profile"
                  required
                  className="field flex-1"
                  aria-label={m.steam_profile()}
                  placeholder="steamcommunity.com/id/…"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                />
                <Button type="submit" disabled={read.isPending}>
                  {m.get_games()}
                </Button>
              </div>
            </form>
          )}
        </section>
        <LastImport />
      </div>
    </>
  );
}

async function readProfile(profile: string): Promise<ReadFile> {
  const rows = await readSteam({ data: { profile } });
  if (rows === "unknown") throw new Refused(m.steam_has_no_such_profile());
  if (rows === "hidden") throw new Refused(m.that_profile_hides_its_games());
  return { source: "steam", rows };
}

/** The import before, for as long as it can be undone. */
function LastImport() {
  const last = useQuery(importOptions()).data?.last;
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
  const { source, matches } = file;
  // Saving an album on Spotify does not say it was heard: the person says, once for all.
  const [albums, setAlbums] = useState<"done" | "planned">("done");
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
          {kindPlural("album")}
          <select
            className="field"
            value={albums}
            onChange={(e) => setAlbums(e.target.value as typeof albums)}
          >
            <option value="done">{STATUS_LABELS.done}</option>
            <option value="planned">{STATUS_LABELS.planned}</option>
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
                <th className="num">{m.rating()}</th>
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
