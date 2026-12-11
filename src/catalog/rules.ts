/**
 * Classification rules, one entry per kind. Adding a kind means adding an entry here (and its
 * fixtures), not new branching in the classifier.
 */

export type Kind = "movie";

export interface KindRule {
  kind: Kind;
  /** An entity needs at least one of these P31 values to be considered. */
  accept: Record<string, { subkind?: string; anime?: boolean }>;
  /**
   * P31 values accepted only when nothing says the entity is episodic. Wikidata's generic
   * "anime" type covers both films and series.
   */
  acceptIfNotEpisodic: Record<string, { subkind?: string; anime?: boolean }>;
  /** P31 values that reject the entity outright, with the reason recorded. */
  exclude: Record<string, string>;
  /** P31 values that reject the entity when it also has episodes or seasons. */
  episodicTypes: string[];
  /** External ID properties stored for this kind, as source name -> property. */
  externalIds: Record<string, string>;
  /** Sources whose presence marks a work as anime even when its P31 doesn't say so. */
  animeSources: string[];
}

export const MOVIE: KindRule = {
  kind: "movie",
  accept: {
    Q11424: {}, // film
    Q202866: {}, // animated film
    Q506240: { subkind: "tv_film" }, // television film
    Q20650540: { anime: true }, // anime film
    Q24862: { subkind: "short" }, // short film
    Q17517379: { subkind: "short" }, // animated short film
  },
  acceptIfNotEpisodic: {
    Q1107: { anime: true }, // anime (generic)
  },
  exclude: {
    Q24856: "film_series",
    Q1260632: "media_franchise",
  },
  episodicTypes: [
    "Q5398426", // television series
    "Q117467246", // animated television series
    "Q63952888", // anime television series
    "Q11086742", // anime television series (alt)
    "Q220898", // OVA
    "Q1047299", // ONA
  ],
  externalIds: {
    imdb: "P345",
    tmdb_movie: "P4947",
    mal: "P4086",
    anilist: "P8729",
    anidb: "P5646",
    ann: "P1985",
  },
  animeSources: ["mal", "anilist", "anidb", "ann"],
};

export const RULES: KindRule[] = [MOVIE];

/** Languages whose labels and aliases are kept for search, in priority order (from v1). */
export const TITLE_LANGUAGES = ["en", "mul", "ja", "ko", "zh", "fr", "es", "pt", "de"] as const;
export const MAX_ALIASES = 20;
export const MAX_TITLE_LENGTH = 200;
