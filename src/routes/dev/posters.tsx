/**
 * ONE-OFF, DEVELOPMENT ONLY: a bench for tuning the drawn posters. It changes the numbers in
 * `POSTER` (poster.ts) in this tab's memory, so every poster on every page you then go to
 * without a reload is drawn with them. Nothing is saved to the code: copy the numbers out.
 *
 * To remove it: delete this file, and `forgetPosters` in CoverThumb.tsx.
 */
import { createFileRoute, notFound } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Choice } from "~/components/Choice";
import { CoverThumb, forgetPosters } from "~/features/works/components/CoverThumb";
import { POSTER } from "~/features/works/components/poster";

export const Route = createFileRoute("/dev/posters")({
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw notFound();
  },
  component: PosterBench,
});

type Settings = typeof POSTER;
type Knob = keyof { [K in keyof Settings as Settings[K] extends number ? K : never]: true };
const DESIGNED: Settings = { ...POSTER };
// The number at the end changes when the defaults do, so numbers kept from before are dropped.
const KEPT = "donguri-poster-bench-6";

const KNOBS: { heading: string; knobs: [Knob, string, number, number, number][] }[] = [
  {
    heading: "Room",
    knobs: [
      ["margin", "Clear space around the title", 0, 0.15, 0.005],
      ["bleedSide", "Bleed off the sides", 0, 0.3, 0.01],
      ["bleedTall", "Bleed off the top and foot", 0, 0.3, 0.01],
      ["bleedRow", "Most of the first and last row that may run off", 0, 0.4, 0.01],
      ["gap", "Space between letters and rows", 0, 0.08, 0.005],
      ["wordGap", "Space between words", 0, 0.2, 0.005],
      ["markSize", "Size of punctuation", 0.4, 1, 0.05],
    ],
  },
  {
    heading: "Letters",
    knobs: [
      ["wobble", "Lean of each letter, degrees", 0, 14, 1],
      ["rows", "Most rows", 1, 8, 1],
      ["wholeWords", "Keep words whole", 0, 20, 0.5],
      ["rowShort", "Shortest a row may be", 0.4, 1, 0.05],
      ["rowTall", "Tallest a row may be", 1, 2, 0.05],
      ["stretch", "Most a row may stretch sideways", 1, 1.6, 0.02],
    ],
  },
  {
    heading: "Screen and color",
    knobs: [
      ["lettersScreen", "Size of the screen's marks", 0, 1.4, 0.05],
      ["pitch", "Coarseness of the screen", 0.5, 2.5, 0.05],
      ["wash", "Wash of color across the ground", 0, 0.4, 0.01],
      ["vivid", "Strength of the colors", 0, 2, 0.05],
      ["contrast", "Letters against ground", -0.1, 0.2, 0.01],
      ["spread", "Hue a genre may shift, degrees", 0, 120, 1],
      ["tint", "Tint a series shares, degrees", 0, 30, 1],
      ["soft", "Light from above", 0, 30, 1],
    ],
  },
];

type Switch = keyof { [K in keyof Settings as Settings[K] extends boolean ? K : never]: true };
const SWITCHES: [Switch, string][] = [
  ["marks", "Keep punctuation"],
  ["shapes", "The kind picks the screen's shape"],
  ["decadeTurns", "The decade turns the screen"],
  ["temperament", "The genre sets the letters' temperament"],
];

type Sample = { title: string; type: string; year: number | null; genre: string | null };
/** From one letter to a great many, with punctuation, digits and other scripts. */
const SAMPLES: Sample[] = [
  { title: "M", type: "movie", year: 1931, genre: "thriller" },
  { title: "Up", type: "movie", year: 2009, genre: "family" },
  { title: "Jaws", type: "movie", year: 1975, genre: "thriller horror" },
  { title: "Star!", type: "movie", year: 1968, genre: "romance" },
  { title: "Akira", type: "anime", year: 1988, genre: "sci-fi action" },
  { title: "Se7en", type: "movie", year: 1995, genre: "thriller" },
  { title: "Dune", type: "book", year: 1965, genre: "sci-fi" },
  { title: "Kuroko's Basketball", type: "manga", year: 2008, genre: "sports" },
  { title: "Watchmen", type: "comic", year: 1986, genre: "drama" },
  { title: "Kind of Blue", type: "album", year: 1959, genre: "music" },
  { title: "The Yard", type: "podcast", year: 2021, genre: "comedy" },
  { title: "8½", type: "movie", year: 1963, genre: "drama" },
  { title: "Alien³", type: "movie", year: 1992, genre: "sci-fi horror" },
  { title: "A 1ª Vez", type: "tv", year: 2019, genre: "comedy" },
  { title: "Spy × Family", type: "anime", year: 2022, genre: "action comedy" },
  { title: "Go, Dog. Go!", type: "tv_series", year: 2021, genre: "family comedy" },
  { title: "Half-Life 2", type: "game", year: 2004, genre: "shooter sci-fi" },
  { title: "Mr. & Mrs. Smith", type: "movie", year: 2005, genre: "action comedy" },
  { title: "Blade Runner", type: "movie", year: 1982, genre: "sci-fi thriller" },
  { title: "Baldur's Gate 3", type: "game", year: 2023, genre: "rpg fantasy" },
  { title: "Spirited Away", type: "anime", year: 2001, genre: "fantasy adventure" },
  { title: "Don't Look Now", type: "movie", year: 1973, genre: "thriller" },
  { title: "2001: A Space Odyssey", type: "movie", year: 1968, genre: "sci-fi" },
  { title: "Neon Genesis Evangelion", type: "anime", year: 1995, genre: "mecha drama" },
  { title: "What We Do in the Shadows", type: "tv_series", year: 2019, genre: "comedy horror" },
  { title: "Who's Afraid of Virginia Woolf?", type: "movie", year: 1966, genre: "drama" },
  { title: "Fullmetal Alchemist: Brotherhood", type: "anime", year: 2009, genre: "adventure" },
  {
    title: "Star Wars: Episode IV – A New Hope",
    type: "movie",
    year: 1977,
    genre: "sci-fi adventure",
  },
  {
    title: "Star Wars: The Empire Strikes Back",
    type: "movie",
    year: 1980,
    genre: "sci-fi adventure",
  },
  { title: "Star Wars: Andor", type: "tv_series", year: 2022, genre: "sci-fi thriller" },
  { title: "Toy Story", type: "movie", year: 1995, genre: "family comedy" },
  { title: "Toy Story 3", type: "movie", year: 2010, genre: "family comedy" },
  { title: "Everything Everywhere All at Once", type: "movie", year: 2022, genre: "comedy" },
  {
    title: "The Legend of Zelda: Breath of the Wild",
    type: "game",
    year: 2017,
    genre: "adventure fantasy",
  },
  {
    title: "Birdman or (The Unexpected Virtue of Ignorance)",
    type: "movie",
    year: 2014,
    genre: "comedy",
  },
  {
    title: "Dr. Strangelove or: How I Learned to Stop Worrying and Love the Bomb",
    type: "movie",
    year: 1964,
    genre: "comedy",
  },
  { title: "千と千尋の神隠し", type: "anime", year: 2001, genre: "fantasy" },
  { title: "기생충", type: "movie", year: 2019, genre: "thriller" },
  { title: "Сталкер", type: "movie", year: 1979, genre: "sci-fi" },
];

const KINDS = [
  { value: "movie", label: "Movie" },
  { value: "tv_series", label: "TV" },
  { value: "anime", label: "Anime" },
  { value: "game", label: "Game" },
  { value: "book", label: "Book" },
  { value: "manga", label: "Manga" },
  { value: "comic", label: "Comic" },
  { value: "album", label: "Album" },
  { value: "podcast", label: "Podcast" },
] as const;

function PosterBench() {
  // Outside development the build drops everything below this line.
  if (!import.meta.env.DEV) return null;
  return <Bench />;
}

function Bench() {
  const [settings, setSettings] = useState<Settings>(DESIGNED);
  const [own, setOwn] = useState<Sample>({ title: "", type: "movie", year: 1999, genre: "drama" });

  const use = (next: Settings) => {
    Object.assign(POSTER, next);
    forgetPosters();
    setSettings(next);
    localStorage.setItem(KEPT, JSON.stringify(next));
  };
  // The numbers last tried on this device come back with the page.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the page opens
  useEffect(() => {
    const kept = localStorage.getItem(KEPT);
    if (kept) use({ ...DESIGNED, ...JSON.parse(kept) });
  }, []);

  const changed = (Object.keys(DESIGNED) as (keyof Settings)[]).filter(
    (name) => settings[name] !== DESIGNED[name],
  );
  const asText = changed.map((name) => `${name}: ${settings[name]}`).join(", ");
  const samples = own.title ? [own, ...SAMPLES] : SAMPLES;

  return (
    // The page scrolls as one column on a phone; from 1024 wide the settings and the posters
    // scroll apart, so both stay in reach.
    <main className="grid min-h-0 flex-1 gap-6 overflow-y-auto p-4 lg:grid-cols-[300px_1fr] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
      <div className="flex flex-col gap-4 lg:overflow-y-auto lg:pr-2">
        <h1 className="font-serif text-title">Poster bench</h1>
        <p className="meta">
          Development only. The numbers hold in this tab: go to search or your catalog from here and
          every poster is drawn with them, until a reload.
        </p>
        <section className="flex flex-col gap-2 text-meta">
          <h2 className="font-serif text-heading">What you changed</h2>
          <p>{asText || "Nothing: these are the app's numbers."}</p>
          <p className="meta">
            Kept on this device as you go. Copy them out when they should become the app's own.
          </p>
          <span className="flex gap-2">
            <button
              type="button"
              className="btn btn-small"
              disabled={!changed.length}
              onClick={() => navigator.clipboard.writeText(asText)}
            >
              Copy
            </button>
            <button
              type="button"
              className="btn btn-small"
              disabled={!changed.length}
              onClick={() => use(DESIGNED)}
            >
              Back to the app's
            </button>
          </span>
        </section>
        {KNOBS.map(({ heading, knobs }) => (
          <section key={heading} className="flex flex-col gap-2">
            <h2 className="font-serif text-heading">{heading}</h2>
            {knobs.map(([name, label, min, max, step]) => (
              <label key={name} className="flex flex-col text-meta">
                <span className="flex justify-between">
                  {label}
                  <span className={settings[name] === DESIGNED[name] ? "opacity-60" : ""}>
                    {settings[name]}
                  </span>
                </span>
                <input
                  type="range"
                  className="accent-accent"
                  min={min}
                  max={max}
                  step={step}
                  value={settings[name]}
                  onChange={(event) => use({ ...settings, [name]: Number(event.target.value) })}
                />
              </label>
            ))}
          </section>
        ))}
        {SWITCHES.map(([name, label]) => (
          <label key={name} className="flex items-center gap-2 text-meta">
            <input
              type="checkbox"
              className="accent-accent"
              checked={settings[name]}
              onChange={(event) => use({ ...settings, [name]: event.target.checked })}
            />
            {label}
          </label>
        ))}
        <section className="flex flex-col gap-2">
          <h2 className="font-serif text-heading">Your own title</h2>
          <input
            className="field"
            placeholder="Type a title"
            aria-label="Your own title"
            value={own.title}
            onChange={(event) => setOwn({ ...own, title: event.target.value })}
          />
          <Choice
            label="Kind"
            size="small"
            options={KINDS}
            value={own.type}
            onChange={(type) => setOwn({ ...own, type })}
          />
          <label className="flex items-center justify-between gap-2 text-meta">
            Year
            <input
              type="number"
              className="field w-24"
              value={own.year ?? ""}
              onChange={(event) => setOwn({ ...own, year: Number(event.target.value) || null })}
            />
          </label>
        </section>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] content-start gap-4 lg:overflow-y-auto">
        {samples.map((sample) => (
          <div key={sample.title} className="flex flex-col gap-1 text-meta">
            <div className="aspect-[2/3]">
              <CoverThumb
                title={sample.title}
                mediaType={sample.type}
                year={sample.year}
                genre={sample.genre}
                size={80}
              />
            </div>
            <span className="flex items-start gap-2">
              <CoverThumb
                title={sample.title}
                mediaType={sample.type}
                year={sample.year}
                genre={sample.genre}
                size={36}
              />
              <span>
                {sample.title}
                <span className="block opacity-60">
                  {sample.title.replace(/\s/g, "").length} letters
                </span>
              </span>
            </span>
          </div>
        ))}
      </div>
    </main>
  );
}
