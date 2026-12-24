/** How a work is worded. Pure, shared by the list and title pages. */

import type { EntryStatus } from "~/db/words";
import { language } from "~/lib/language";
import { m } from "~/paraglide/messages";

const regionNames = new Map<string, Intl.DisplayNames>();

export function countryName(code: string): string {
  try {
    const words = language();
    let names = regionNames.get(words);
    if (!names) {
      names = new Intl.DisplayNames([words], { type: "region" });
      regionNames.set(words, names);
    }
    return names.of(code) ?? code;
  } catch {
    return code;
  }
}

/** A type for one title, and for all of them. An album is one title of the type Music. */
const TYPE_WORDS: Record<string, readonly [one: () => string, many: () => string]> = {
  movie: [m.type_movie, m.types_movie],
  tv: [m.type_tv, m.types_tv],
  anime: [m.type_anime, m.types_anime],
  game: [m.type_game, m.types_game],
  book: [m.type_book, m.types_book],
  manga: [m.type_manga, m.types_manga],
  comic: [m.type_comic, m.types_comic],
  album: [m.type_album, m.types_album],
  podcast: [m.type_podcast, m.types_podcast],
};
export const typeLabel = (type: string): string => TYPE_WORDS[type]?.[0]() ?? type;
export const typePlural = (type: string): string => TYPE_WORDS[type]?.[1]() ?? type;

/** One word per status, the same for every kind of media. */
export const STATUS_LABELS: Record<EntryStatus, string> = {
  get current() {
    return m.status_current();
  },
  get next() {
    return m.status_next();
  },
  get complete() {
    return m.status_complete();
  },
  get archive() {
    return m.status_archive();
  },
};

/** How long a game was played: "45 min", "812 h". */
export function playedFor(minutes: number | null | undefined): string | null {
  if (!minutes) return null;
  if (minutes < 60) return m.minutes({ n: minutes });
  return m.hours({ n: Math.round(minutes / 60).toLocaleString(language()) });
}

/** How long a title runs, as short as a column allows: "814 ep", "125 min", "30 vol". */
export function lengthOf(item: {
  kind: string | null;
  episodeCount: number | null;
  runtimeMinutes: number | null;
  volumeCount?: number | null;
}): string | null {
  if (item.kind === "tv" && item.episodeCount && item.episodeCount > 1)
    return m.ep_short({ n: item.episodeCount });
  if (item.kind === "movie" && item.runtimeMinutes) return m.minutes({ n: item.runtimeMinutes });
  if (item.volumeCount && item.volumeCount > 1) return m.vol_short({ n: item.volumeCount });
  return null;
}

/** A title's format, finer than its type, worded: a manga that is a manhwa, an album that is an EP. */
const FORMAT_LABEL: Record<string, string> = {
  get expansion() {
    return m.expansion();
  },
  dlc: "DLC",
  get compilation() {
    return m.compilation();
  },
  get short() {
    return m.short();
  },
  get tv_film() {
    return m.tv_film();
  },
  get film() {
    return m.film();
  },
  get miniseries() {
    return m.miniseries();
  },
  get web() {
    return m.web_series();
  },
  get program() {
    return m.tv_program();
  },
  ova: "OVA",
  ona: "ONA",
  get light_novel() {
    return m.light_novel();
  },
  get novella() {
    return m.novella();
  },
  get story_collection() {
    return m.story_collection();
  },
  get manhwa() {
    return m.manhwa();
  },
  get manhua() {
    return m.manhua();
  },
  get webtoon() {
    return m.webtoon();
  },
  get graphic_novel() {
    return m.graphic_novel();
  },
  get webcomic() {
    return m.webcomic();
  },
  get limited_series() {
    return m.limited_series();
  },
  get strip() {
    return m.comic_strip();
  },
  one_shot: "One-shot",
  yonkoma: "Yonkoma",
  ep: "EP",
  get live() {
    return m.live_album();
  },
  get soundtrack() {
    return m.soundtrack();
  },
  get mixtape() {
    return m.mixtape();
  },
  get remix() {
    return m.remix_album();
  },
};
export const formatLabel = (format: string | null | undefined): string | undefined =>
  format ? FORMAT_LABEL[format] : undefined;

/** At most `size` of a list, in order, keeping the item at `at` in view (the start, when -1). */
export function around<T>(all: T[], at: number, size: number): T[] {
  if (all.length <= size) return all;
  const start = Math.min(Math.max(0, at - Math.floor(size / 2)), all.length - size);
  return all.slice(start, start + size);
}

/** What a poster wants of a title's genres: the first two as stored, with a space between. */
export function genrePair(genres: readonly { id: string }[]): string {
  return genres.length > 1 ? `${genres[0].id} ${genres[1].id}` : (genres[0]?.id ?? "");
}
