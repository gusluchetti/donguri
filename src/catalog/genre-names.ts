/**
 * The genres donguri shows: the name of each, and the kinds that have titles in it. Apart from
 * genres.ts, which holds the long lists of Wikidata items behind them, so a page can load these.
 */
import type { WorkKind } from "~/db/schema";

const LETTERS: Record<WorkKind, string> = {
  movie: "m",
  tv: "t",
  game: "g",
  book: "b",
  manga: "n",
  comic: "c",
  album: "a",
  podcast: "p",
};

/** Slug -> its name, and a letter for each kind with 40 titles or more in it (2026-12-22). */
export const GENRE_NAMES: Record<string, [name: string, kinds: string]> = {
  drama: ["Drama", "mtbnp"],
  comedy: ["Comedy", "mtgbncap"],
  action: ["Action", "mtgbn"],
  adventure: ["Adventure", "mtgbnc"],
  thriller: ["Thriller", "mtbn"],
  fantasy: ["Fantasy", "mtgbnc"],
  "sci-fi": ["Sci-fi", "mtgbncp"],
  crime: ["Crime", "mtbp"],
  romance: ["Romance", "mtgbn"],
  horror: ["Horror", "mtgbnp"],
  mystery: ["Mystery", "mtgbn"],
  musical: ["Musical", "mta"],
  documentary: ["Documentary", "mtp"],
  biography: ["Biography", "mtb"],
  history: ["History", "mtgbnp"],
  war: ["War", "mtb"],
  western: ["Western", "mtb"],
  family: ["Family", "mt"],
  superhero: ["Superhero", "mtc"],
  sport: ["Sports", "mtgnp"],
  "slice-of-life": ["Slice of life", "mtbn"],
  mecha: ["Mecha", "mtgn"],
  soap: ["Soap opera", "t"],
  reality: ["Reality", "t"],
  "game-show": ["Game show", "t"],
  "talk-show": ["Talk show", "mtp"],
  variety: ["Variety", "t"],
  news: ["News", "tp"],
  music: ["Music", "mtp"],
  educational: ["Educational", "mtgp"],
  rpg: ["RPG", "g"],
  strategy: ["Strategy", "g"],
  simulation: ["Simulation", "g"],
  shooter: ["Shooter", "g"],
  platformer: ["Platformer", "g"],
  racing: ["Racing", "g"],
  puzzle: ["Puzzle", "g"],
  fighting: ["Fighting", "g"],
  stealth: ["Stealth", "g"],
  survival: ["Survival", "g"],
  sandbox: ["Sandbox", "g"],
  casual: ["Casual", "g"],
  rhythm: ["Rhythm", "g"],
  party: ["Party", "g"],
  "visual-novel": ["Visual novel", "tg"],
  mmo: ["MMO", "g"],
  roguelike: ["Roguelike", "g"],
  lifestyle: ["Lifestyle", "t"],
  tabletop: ["Card & board", "g"],
  rock: ["Rock", "ma"],
  pop: ["Pop", "mta"],
  jazz: ["Jazz", "a"],
  "hip-hop": ["Hip-hop", "a"],
  electronic: ["Electronic", "a"],
  metal: ["Metal", "a"],
  punk: ["Punk", "a"],
  country: ["Country", "a"],
  folk: ["Folk", "a"],
  rnb: ["R&B and soul", "a"],
  blues: ["Blues", "a"],
  classical: ["Classical", "a"],
  reggae: ["Reggae", "a"],
  latin: ["Latin", "a"],
  soundtrack: ["Soundtrack", "ma"],
  gospel: ["Gospel and Christian", "a"],
  world: ["World", "a"],
  experimental: ["Experimental", "a"],
  society: ["Society and culture", "p"],
  technology: ["Technology", "p"],
  science: ["Science", "p"],
  business: ["Business", "p"],
  health: ["Health", "p"],
  arts: ["Arts", "p"],
  "film-tv": ["Film and TV", "p"],
  gaming: ["Games", "p"],
};

/** Stored slugs as the chips a page draws. */
export function genreRows(slugs: readonly string[]): { id: string; name: string }[] {
  return slugs.flatMap((slug) =>
    GENRE_NAMES[slug] ? [{ id: slug, name: GENRE_NAMES[slug][0] }] : [],
  );
}

/** The genres found in one of these kinds (in any, with none given), by name. */
export function genresOfKinds(kinds: readonly WorkKind[]): { id: string; name: string }[] {
  const letters = kinds.map((kind) => LETTERS[kind]);
  const slugs = Object.keys(GENRE_NAMES).filter(
    (slug) => !letters.length || letters.some((letter) => GENRE_NAMES[slug][1].includes(letter)),
  );
  return genreRows(slugs).sort((a, b) => a.name.localeCompare(b.name));
}
