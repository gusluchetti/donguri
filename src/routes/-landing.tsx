import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { LinkButton } from "~/components/LinkButton";
import { PageScroll } from "~/components/PageScroll";
import { SectionHeading } from "~/components/SectionHeading";
import { PosterTile } from "~/features/works/components/PosterTile";
import { displayMediaType, genrePair, TITLE_COUNT } from "~/features/works/works.format";
import { homepageSampleOptions } from "~/features/works/works.queries";
import type { WorkView } from "~/features/works/works.view";
import { cn } from "~/lib/cn";

/** What the catalog holds, by kind. Round figures, updated by hand when they are far off. */
const KINDS = [
  { type: "movie", label: "movies", count: "340k" },
  { type: "tv_series", label: "TV series", count: "120k" },
  { type: "anime", label: "anime", count: "7k" },
  { type: "game", label: "games", count: "175k" },
  { type: "book", label: "books", count: "115k" },
  { type: "manga", label: "manga", count: "19k" },
  { type: "comic", label: "comics", count: "8k" },
  { type: "album", label: "music", count: "315k" },
  { type: "podcast", label: "podcasts", count: "6k" },
] as const;

/** How many figures go on a row so that no row is left holding one: three, else two, four or five. */
export function kindsPerRow(count: number): 2 | 3 | 4 | 5 {
  return ([3, 2, 4, 5] as const).find((cols) => count % cols !== 1) ?? 3;
}

/** Well-known titles going by, slowly. Touching the strip holds it, and touching it again lets go. */
function Strip({ items }: { items: WorkView[] }) {
  const [held, setHeld] = useState(false);
  return (
    <div
      className={cn("strip mt-2", held && "held")}
      onPointerDown={(event) => event.pointerType === "touch" && setHeld(!held)}
    >
      <div className="strip-run" style={{ "--n": items.length } as React.CSSProperties}>
        {[false, true].map((echo) =>
          items.map((item) => (
            <PosterTile
              key={`${item.id} ${echo}`}
              echo={echo}
              wikidataId={item.wikidataId}
              title={item.title}
              type={displayMediaType(item.mediaType, item.animationOrigin)}
              year={item.startYear}
              genre={genrePair(item.genres)}
              posterUrl={item.posterUrl}
            />
          )),
        )}
      </div>
    </div>
  );
}

/** The home page for someone who is not signed in: what donguri is, and a look at the catalog. */
export function Landing() {
  const { data: samples } = useQuery(homepageSampleOptions());
  return (
    <PageScroll>
      <div className="page py-4 sm:py-6">
        <h1 className="page-title">
          One catalog for movies, TV, anime, games, books, manga, comics, music and podcasts
        </h1>
        <p className="m-0 mt-1 mb-3 max-w-[640px] text-ink-2">
          Keep what you watch and play in one place, rate it from 0 to 100, and keep a list of what
          is next.
        </p>
        <p className="m-0 flex flex-wrap gap-2">
          <LinkButton to="/login" variant="primary">
            Sign in
          </LinkButton>
          <LinkButton to="/search">Search titles</LinkButton>
        </p>

        <dl className="stats each" data-cols={kindsPerRow(KINDS.length)}>
          {KINDS.map((kind) => (
            <div key={kind.type}>
              <dt>
                <Link to="/search" search={{ type: kind.type }}>
                  {kind.label}
                </Link>
              </dt>
              <dd>{kind.count}</dd>
            </div>
          ))}
        </dl>

        {samples && samples.length > 0 && (
          <section className="mt-4">
            <SectionHeading end={<Link to="/search">Search all</Link>}>Popular</SectionHeading>
            <Strip items={samples} />
          </section>
        )}

        <div className="split">
          <section className="mt-4">
            <SectionHeading>Yours to keep</SectionHeading>
            <p className="m-0 mt-2 text-ink-2">
              Sign in with Bluesky and your catalog is saved to your own account, in the open{" "}
              <a href="https://atproto.com" target="_blank" rel="noopener noreferrer">
                AT Protocol
              </a>{" "}
              format. It is public there, like your posts: other apps can read it, and you can leave
              with it.
            </p>
          </section>
          <section className="mt-4">
            <SectionHeading>{TITLE_COUNT} titles</SectionHeading>
            <p className="m-0 mt-2 text-ink-2">
              From{" "}
              <a href="https://www.wikidata.org" target="_blank" rel="noopener noreferrer">
                Wikidata
              </a>
              , updated three times a day. How well known a game is comes in part from{" "}
              <a href="https://www.igdb.com" target="_blank" rel="noopener noreferrer">
                IGDB
              </a>
              .
            </p>
          </section>
          <section className="mt-4">
            <SectionHeading>Free and open source</SectionHeading>
            <p className="m-0 mt-2 text-ink-2">
              No ad networks, no tracking. Tracking your titles stays free.{" "}
              <Link to="/privacy">What donguri keeps about you</Link>.
            </p>
          </section>
        </div>
      </div>
    </PageScroll>
  );
}
