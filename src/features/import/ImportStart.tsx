import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Button } from "~/components/Button";
import { RelativeDay } from "~/components/RelativeDay";
import { SectionHeading } from "~/components/SectionHeading";
import { kindPlural } from "~/features/works/works.format";
import { libraryChanged } from "~/lib/query";
import { m } from "~/paraglide/messages";
import { type ImportSource, type Match, MOST_ROWS, ROWS_A_REQUEST, toFind } from "./import";
import { type ReadFile, readFile, UnknownFile } from "./import.files";
import { matchMyRows, readSteam, undoMyImport } from "./import.functions";
import { importOptions } from "./import.queries";

/** Each service: what it brings, and the page where it gives you your file. */
export const SOURCES: Record<
  ImportSource,
  { name: () => string; brings: () => string; at?: string }
> = {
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

export interface Matched extends ReadFile {
  matches: Match[];
}

/**
 * The file picked in the dialog, on its way to the page that shows it. It is kept here and not
 * in the address or the saved queries: what is in it stays out of both.
 */
export const picked: { file: Matched | null } = { file: null };

/** Where to get a file, and the field for it. The file says itself which service it is from. */
export function ImportStart({ onRead }: { onRead: (file: Matched) => void }) {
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
      <div className="flex flex-wrap items-center gap-3">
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
      <div>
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

export function useUndo() {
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
