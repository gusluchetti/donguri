import { useQuery } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { Button } from "~/components/Button";
import { Field } from "~/components/Field";
import { ProgressBar } from "~/components/ProgressBar";
import { SectionHeading } from "~/components/SectionHeading";
import { useDisplay } from "~/features/display/display.queries";
import {
  clearSeasonFrom,
  countSeasonWatched,
  markEpisode,
  markThroughEpisode,
  nextEpisode,
  todayISO,
  type WatchedEpisodes,
} from "~/features/entries/entries.tracking";
import { seasonEpisodesOptions } from "~/features/works/works.queries";
import { cn } from "~/lib/cn";
import { formatWrittenDate } from "~/lib/partial-date";
import { playSound } from "~/lib/sound";

export type Season = {
  id: string;
  seasonNumber: number;
  episodeCount: number | null;
  title: string | null;
  dataSource: string;
};

/** A long-running series shows this many seasons, around the one you are on, until asked for all. */
const SEASONS_SHOWN = 12;

/**
 * One season's episodes, under its row: a button each, pressed when watched. A click marks or
 * unmarks that one episode; a Shift-click marks every episode up to it.
 */
function SeasonEpisodes({
  season,
  watched,
  onChange,
}: {
  season: Season;
  watched: WatchedEpisodes;
  onChange: (watched: WatchedEpisodes) => void;
}) {
  const today = todayISO();
  const [date, setDate] = useState(today);
  // Names and air dates arrive after the buttons are drawn; only seasons from Wikidata have them.
  const { data: named } = useQuery({
    ...seasonEpisodesOptions(season.id),
    enabled: season.dataSource === "wikidata",
  });
  const known = new Map(named?.map((episode) => [episode.number, episode]));
  const number = season.seasonNumber;
  const count = season.episodeCount ?? 0;
  const seen = watched[String(number)] ?? {};
  const seenCount = countSeasonWatched(watched, number);

  const press = (episode: number, through: boolean) => {
    if (through) change(markThroughEpisode(watched, number, episode, date));
    else if (seen[String(episode)]) change(clearSeasonFrom(watched, number, episode, episode));
    else change(markEpisode(watched, number, episode, date));
  };
  // The episode that completes the season, or "Mark all", is answered with the done sound.
  const change = (next: WatchedEpisodes) => {
    if (seenCount < count && countSeasonWatched(next, number) >= count) playSound("done");
    onChange(next);
  };

  return (
    <div className="grid gap-2">
      {season.title && <p className="meta m-0">{season.title}</p>}
      <div className="ep-grid">
        {Array.from({ length: count }, (_, i) => {
          const episode = i + 1;
          const on = seen[String(episode)];
          const info = known.get(episode);
          // What the episode is, on hover: "Cancer Man · aired Feb 17, 2008 · watched Dec 14, 2026".
          const hint = [
            info?.title,
            info?.airDate && `aired ${formatWrittenDate(info.airDate)}`,
            on && `watched ${formatWrittenDate(on)}`,
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            <Button
              key={episode}
              size="small"
              aria-pressed={!!on}
              aria-label={`Episode ${episode}`}
              title={hint || undefined}
              onClick={(e) => press(episode, e.shiftKey)}
            >
              {episode}
            </Button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="small" disabled={seenCount >= count} onClick={() => press(count, true)}>
          Mark all
        </Button>
        <Button
          size="small"
          disabled={seenCount === 0}
          onClick={() => onChange(clearSeasonFrom(watched, number, 1, count))}
        >
          Clear
        </Button>
        <span className="ml-auto flex items-center gap-2 text-ink-2">
          Watched on
          <Field
            type="date"
            aria-label="Watched on"
            value={date}
            max={today}
            onChange={(e) => setDate(e.target.value || today)}
          />
        </span>
      </div>
    </div>
  );
}

/** A podcast shows this many of its latest episodes until asked for all. */
const EPISODES_SHOWN = 20;

/**
 * A podcast's episodes by name, newest first, for everyone. Signed in (`onChange` given), each
 * has a button, pressed when heard; a Shift-click marks every episode up to it.
 */
function FeedEpisodes({
  season,
  watched = {},
  onChange,
}: {
  season: Season;
  watched?: WatchedEpisodes;
  onChange?: (watched: WatchedEpisodes) => void;
}) {
  const today = todayISO();
  const [date, setDate] = useState(today);
  const [all, setAll] = useState(false);
  const count = season.episodeCount ?? 0;
  const { data: named } = useQuery(seasonEpisodesOptions(season.id, count));
  const known = new Map(named?.map((episode) => [episode.number, episode]));
  const number = season.seasonNumber;
  const seen = watched[String(number)] ?? {};
  const seenCount = countSeasonWatched(watched, number);
  const [{ episodes: order }, setDisplay] = useDisplay();
  const numbers = Array.from({ length: count }, (_, i) => (order === "oldest" ? i + 1 : count - i));
  const shown = all ? numbers : numbers.slice(0, EPISODES_SHOWN);

  const change = (next: WatchedEpisodes) => {
    if (seenCount < count && countSeasonWatched(next, number) >= count) playSound("done");
    onChange?.(next);
  };
  const press = (episode: number, through: boolean) => {
    if (through) change(markThroughEpisode(watched, number, episode, date));
    else if (seen[String(episode)]) change(clearSeasonFrom(watched, number, episode, episode));
    else change(markEpisode(watched, number, episode, date));
  };

  return (
    <section className="mt-6">
      <SectionHeading
        end={
          <span className="flex gap-3">
            {count > 1 && (
              <button
                type="button"
                className="linklike"
                onClick={() => setDisplay({ episodes: order === "oldest" ? "newest" : "oldest" })}
              >
                {order === "oldest" ? "Newest first" : "Oldest first"}
              </button>
            )}
            {count > EPISODES_SHOWN && (
              <button type="button" className="linklike" onClick={() => setAll(!all)}>
                {all ? "Fewer" : `All ${count}`}
              </button>
            )}
          </span>
        }
      >
        Episodes
      </SectionHeading>
      <table className="rt tight">
        <thead>
          <tr>
            <th className="num w-px">No.</th>
            <th>Episode</th>
            <th className="num w-px">Out</th>
            {onChange && <th className="num w-px">Heard</th>}
          </tr>
        </thead>
        <tbody>
          {shown.map((episode) => {
            const info = known.get(episode);
            const on = seen[String(episode)];
            return (
              <tr key={episode}>
                <td className="num">{episode}</td>
                <td>{info?.title ?? `Episode ${episode}`}</td>
                <td className="num whitespace-nowrap">
                  {info?.airDate ? formatWrittenDate(info.airDate) : "–"}
                </td>
                {onChange && (
                  <td className="num">
                    <Button
                      size="small"
                      aria-pressed={!!on}
                      aria-label={`Heard episode ${episode}`}
                      title={on ? `heard ${formatWrittenDate(on)}` : undefined}
                      onClick={(e) => press(episode, e.shiftKey)}
                    >
                      {on ? "Heard" : "Mark"}
                    </Button>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      {onChange && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button size="small" disabled={seenCount >= count} onClick={() => press(count, true)}>
            Mark all
          </Button>
          <Button
            size="small"
            disabled={seenCount === 0}
            onClick={() => onChange(clearSeasonFrom(watched, number, 1, count))}
          >
            Clear
          </Button>
          <span className="tabular-nums text-ink-2">
            {seenCount} of {count} heard
          </span>
          <span className="ml-auto flex items-center gap-2 text-ink-2">
            Heard on
            <Field
              type="date"
              aria-label="Heard on"
              value={date}
              max={today}
              onChange={(e) => setDate(e.target.value || today)}
            />
          </span>
        </div>
      )}
    </section>
  );
}

/**
 * A series' seasons as a table. Signed in (`onWatchedChange` given), each row shows how much of
 * the season is watched and opens to its episodes, which are marked one by one.
 */
export function Seasons({
  seasons,
  watched = {},
  onWatchedChange,
}: {
  seasons: Season[];
  watched?: WatchedEpisodes;
  onWatchedChange?: (watched: WatchedEpisodes) => void;
}) {
  // The season you are on is open until you open or close one yourself.
  const [picked, setPicked] = useState<number | null>();
  const [all, setAll] = useState(false);

  // A podcast has no seasons: its feed's episodes are one run, listed by name.
  if (seasons.length === 1 && seasons[0].dataSource === "feed") {
    return <FeedEpisodes season={seasons[0]} watched={watched} onChange={onWatchedChange} />;
  }
  const started = Object.keys(watched).length > 0;
  const current = started ? (nextEpisode(seasons, watched)?.season ?? null) : null;
  const open = onWatchedChange ? (picked === undefined ? current : picked) : null;

  // A long list is cut to the seasons around the open one, or the one you are on.
  const at = Math.max(
    0,
    seasons.findIndex((s) => s.seasonNumber === (open ?? current)),
  );
  const from = Math.max(0, Math.min(at - 2, seasons.length - SEASONS_SHOWN));
  const cut = seasons.length > SEASONS_SHOWN && !all;
  const shown = cut ? seasons.slice(from, from + SEASONS_SHOWN) : seasons;

  return (
    <section className="mt-6">
      <SectionHeading
        end={
          seasons.length > SEASONS_SHOWN && (
            <button type="button" className="linklike" onClick={() => setAll(!all)}>
              {all ? "Fewer" : `All ${seasons.length}`}
            </button>
          )
        }
      >
        Seasons
      </SectionHeading>
      <table className="rt tight">
        <thead>
          <tr>
            <th>Season</th>
            <th className="num">Episodes</th>
            {onWatchedChange && <th>Watched</th>}
          </tr>
        </thead>
        <tbody>
          {shown.map((season) => {
            const number = season.seasonNumber;
            const count = season.episodeCount ?? 0;
            const seenCount = countSeasonWatched(watched, number);
            const isOpen = open === number;
            const name = number === 0 ? "Specials" : `Season ${number}`;
            return (
              <Fragment key={season.id}>
                <tr className={isOpen ? "picked" : undefined}>
                  <td>
                    {onWatchedChange && count > 0 ? (
                      <button
                        type="button"
                        className={cn("linklike", seenCount >= count && "seen")}
                        aria-expanded={isOpen}
                        onClick={() => setPicked(isOpen ? null : number)}
                      >
                        {name}
                      </button>
                    ) : (
                      name
                    )}
                  </td>
                  <td className="num">{season.episodeCount ?? "–"}</td>
                  {onWatchedChange && (
                    <td className="wbar">
                      <ProgressBar
                        label={`Episodes watched of ${name}`}
                        value={seenCount}
                        max={count}
                      />
                      <span className="tabular-nums">{seenCount}</span>
                    </td>
                  )}
                </tr>
                {isOpen && onWatchedChange && (
                  <tr>
                    <td colSpan={3} className="open">
                      <SeasonEpisodes
                        season={season}
                        watched={watched}
                        onChange={(next) => {
                          // Stay on this season even when marking its last episode moves "next" on.
                          setPicked(number);
                          onWatchedChange(next);
                        }}
                      />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      {seasons.some((s) => s.episodeCount == null) && (
        <p className="meta m-0 mt-1">Some seasons have no episode count yet.</p>
      )}
    </section>
  );
}
