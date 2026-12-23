/** A person's whole catalog, each title with what a page needs to draw it. Server only. */
import type { getDb } from "~/db";
import { genreRows } from "~/features/works/genre-words";
import { seasonsOf } from "~/features/works/works.data";
import { countryName } from "~/features/works/works.format";
import { picturesOf, pictureUrl } from "~/features/works/works.pictures";
import { yearOf } from "~/lib/partial-date";
import { knownNow, listEntries } from "./entries.data";
import { newsOf } from "./entries.news";

const GENRES_IN_A_ROW = 2;

/** Figures do without the seasons, and mostly without what is new: each is a look of its own. */
export async function catalogOf(
  db: ReturnType<typeof getDb>,
  userId: string,
  { news = true, seasons = true } = {},
) {
  const rows = await listEntries(db, userId);
  const now = await knownNow(
    db,
    rows.flatMap(({ entry }) => (news && entry.seen ? [entry.wikidataId] : [])),
  );
  // A current series carries its seasons, so "Log next" can show the next episode before the
  // server has answered. A person has a handful of these, so each is looked up on its own.
  const seasonsBySeries = new Map(
    await Promise.all(
      rows
        .filter(
          ({ entry, work }) =>
            seasons &&
            entry.status === "current" &&
            (work.kind === "tv" || work.kind === "podcast"),
        )
        .map(async ({ work }) => {
          const known = await seasonsOf(work);
          const counts = known.map(({ seasonNumber, episodeCount }) => ({
            seasonNumber,
            episodeCount,
          }));
          return [work.wikidataId, counts] as const;
        }),
    ),
  );
  const pictures = await picturesOf(rows.map(({ entry }) => entry.wikidataId));
  const posterOf = (id: string) => {
    const picture = pictures.get(id);
    return picture ? pictureUrl(picture, "s") : null;
  };
  return rows.map(({ entry, work }) => ({
    id: entry.id,
    workWikidataId: entry.wikidataId,
    status: entry.status,
    marks: entry.marks,
    rating: entry.rating,
    isFavorite: entry.isFavorite,
    times: entry.times,
    note: entry.note || null,
    news: newsOf(entry.seen, now.get(entry.wikidataId)),
    createdAt: entry.createdAt,
    completedAt: entry.completedAt,
    loggedAt: entry.loggedAt,
    minutesPlayed: entry.minutesPlayed,
    updatedAt: entry.updatedAt,
    workTitle: work.title as string | null,
    kind: work.kind,
    type: work.type,
    episodeCount: work.episodeCount,
    /** Manga, comics and light novels: how many volumes there are, and how many are read. */
    volumeCount: work.volumeCount,
    episodeProgress: entry.episodeProgress,
    seasons: seasonsBySeries.get(work.wikidataId) ?? null,
    runtimeMinutes: work.runtimeMinutes,
    /** The first two, by name: what a table's column has room for. */
    genres: genreRows(work.genres)
      .slice(0, GENRES_IN_A_ROW)
      .map((genre) => genre.name),
    /** All of them as stored, for the filters. */
    genreIds: work.genres,
    /** The first two as stored, with a space between: what the poster reads. */
    genre: work.genres.slice(0, 2).join(" ") || null,
    country: work.countries[0] ? countryName(work.countries[0]) : null,
    posterUrl: posterOf(entry.wikidataId),
    startYear: yearOf(work.releaseDate),
  }));
}
