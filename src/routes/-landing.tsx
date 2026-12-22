import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { LinkButton } from "~/components/LinkButton";
import { PageScroll } from "~/components/PageScroll";
import { SectionHeading } from "~/components/SectionHeading";
import { PosterTile } from "~/features/works/components/PosterTile";
import { displayMediaType, genrePair, kindPlural } from "~/features/works/works.format";
import { homepageSampleOptions } from "~/features/works/works.queries";
import type { WorkView } from "~/features/works/works.view";
import { cn } from "~/lib/cn";
import { m } from "~/paraglide/messages";

/** What the catalog holds, by kind. Round figures, updated by hand when they are far off. */
const KINDS = [
  { type: "movie", thousands: 340 },
  { type: "tv_series", thousands: 120 },
  { type: "anime", thousands: 7 },
  { type: "game", thousands: 175 },
  { type: "book", thousands: 115 },
  { type: "manga", thousands: 19 },
  { type: "comic", thousands: 8 },
  { type: "album", thousands: 315 },
  { type: "podcast", thousands: 6 },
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
        <h1 className="page-title">{m.one_catalog_for_movies_tv_anime()}</h1>
        <p className="m-0 mt-1 mb-3 max-w-[640px] text-ink-2">{m.keep_what_you_watch_and_play()}</p>
        <p className="m-0 flex flex-wrap gap-2">
          <LinkButton to="/login" variant="primary">
            {m.sign_in_2()}
          </LinkButton>
          <LinkButton to="/search">{m.search_titles()}</LinkButton>
        </p>

        <dl className="stats each" data-cols={kindsPerRow(KINDS.length)}>
          {KINDS.map((kind) => (
            <div key={kind.type}>
              <dt>
                <Link to="/search" search={{ type: kind.type }}>
                  {kindPlural(kind.type)}
                </Link>
              </dt>
              <dd>{m.thousands({ n: kind.thousands })}</dd>
            </div>
          ))}
        </dl>

        {samples && samples.length > 0 && (
          <section className="mt-4">
            <SectionHeading end={<Link to="/search">{m.search_all()}</Link>}>
              {m.popular()}
            </SectionHeading>
            <Strip items={samples} />
          </section>
        )}

        <div className="split">
          <section className="mt-4">
            <SectionHeading>{m.yours_to_keep()}</SectionHeading>
            <p className="m-0 mt-2 text-ink-2">
              {m.sign_in_with_bluesky_and_your()}{" "}
              <a href="https://atproto.com" target="_blank" rel="noopener noreferrer">
                AT Protocol
              </a>
              {m.format_it_is_public_there_like()}
            </p>
          </section>
          <section className="mt-4">
            <SectionHeading>{m.n_titles({ n: m.title_count() })}</SectionHeading>
            <p className="m-0 mt-2 text-ink-2">
              {m.from_2()}{" "}
              <a href="https://www.wikidata.org" target="_blank" rel="noopener noreferrer">
                Wikidata
              </a>
              {m.updated_three_times_a_day_how()}{" "}
              <a href="https://www.igdb.com" target="_blank" rel="noopener noreferrer">
                IGDB
              </a>
              .
            </p>
          </section>
          <section className="mt-4">
            <SectionHeading>{m.free_and_open_source()}</SectionHeading>
            <p className="m-0 mt-2 text-ink-2">
              {m.no_ad_networks_no_tracking_tracking()}{" "}
              <Link to="/privacy">{m.what_donguri_keeps_about_you()}</Link>.
            </p>
          </section>
        </div>
      </div>
    </PageScroll>
  );
}
