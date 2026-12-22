/** How a work is worded. Pure, shared by the list and title pages. */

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

/** A kind for one title, and for all of them. An album is one title of the kind Music. */
const KIND_WORDS: Record<string, readonly [one: () => string, many: () => string]> = {
  movie: [m.kind_movie, m.kinds_movie],
  tv_series: [m.kind_tv_series, m.kinds_tv_series],
  anime: [m.kind_anime, m.kinds_anime],
  game: [m.kind_game, m.kinds_game],
  book: [m.kind_book, m.kinds_book],
  manga: [m.kind_manga, m.kinds_manga],
  comic: [m.kind_comic, m.kinds_comic],
  album: [m.kind_album, m.kinds_album],
  podcast: [m.kind_podcast, m.kinds_podcast],
};
export const mediaTypeLabel = (type: string): string => KIND_WORDS[type]?.[0]() ?? type;
export const kindPlural = (type: string): string => KIND_WORDS[type]?.[1]() ?? type;

/** How long a game was played: "45 min", "812 h". */
export function playedFor(minutes: number | null | undefined): string | null {
  if (!minutes) return null;
  if (minutes < 60) return m.minutes({ n: minutes });
  return m.hours({ n: Math.round(minutes / 60).toLocaleString(language()) });
}

/** How long a title runs, as short as a column allows: "814 ep", "125 min", "30 vol". */
export function lengthOf(item: {
  mediaType: string | null;
  episodeCount: number | null;
  runtimeMinutes: number | null;
  volumeCount?: number | null;
}): string | null {
  if (item.mediaType === "tv_series" && item.episodeCount && item.episodeCount > 1)
    return m.ep_short({ n: item.episodeCount });
  if (item.mediaType === "movie" && item.runtimeMinutes)
    return m.minutes({ n: item.runtimeMinutes });
  if (item.volumeCount && item.volumeCount > 1) return m.vol_short({ n: item.volumeCount });
  return null;
}

/** A finer type than the kind, worded: a manga that is a manhwa, an album that is an EP. */
const SUBKIND_LABEL: Record<string, string> = {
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
  get miniseries() {
    return m.miniseries();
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
};
export const subkindLabel = (subkind: string | null | undefined): string | undefined =>
  subkind ? SUBKIND_LABEL[subkind] : undefined;

/** Display type: animation origin when present, otherwise base type. Used for badges/colors/filters. */
export function displayMediaType(mediaType: string, animationOrigin: string | null): string {
  return animationOrigin ?? mediaType;
}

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
