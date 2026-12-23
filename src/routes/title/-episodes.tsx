import { useQuery } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { Button } from "~/components/Button";
import { Field } from "~/components/Field";
import { ProgressBar } from "~/components/ProgressBar";
import { SectionHeading } from "~/components/SectionHeading";
import type { WatchedEpisodes } from "~/db/schema";
import { useDisplay } from "~/features/display/display.queries";
import {
  clearSeasonFrom,
  countSeasonWatched,
  markEpisode,
  markThroughEpisode,
  nextEpisode,
  todayISO,
} from "~/features/entries/entries.tracking";
import { seasonEpisodesOptions } from "~/features/works/works.queries";
import { cn } from "~/lib/cn";
import { formatWrittenDate } from "~/lib/partial-date";
import { playSound } from "~/lib/sound";
import { m } from "~/paraglide/messages";

export type Season = {
  id: string;
  seasonNumber: number;
  episodeCount: number | null;
  title: string | null;
  dataSource: string;
  fromTvmaze: boolean;
};

/** A long-running series shows this many seasons, around the one you are on, until asked for all. */
const SEASONS_SHOWN = 12;

/** What a season's list of episodes needs to log them: what is logged, the day, and a press. */
function useSeasonLog(
  { seasonNumber: number, episodeCount }: Season,
  watched: WatchedEpisodes,
  onChange?: (watched: WatchedEpisodes) => void,
) {
  const today = todayISO();
  const [date, setDate] = useState(today);
  const seen = watched[String(number)] ?? {};
  const seenCount = countSeasonWatched(watched, number);
  const press = (episode: number, through: boolean) => {
    const next = through
      ? markThroughEpisode(watched, number, episode, date)
      : episode in seen
        ? clearSeasonFrom(watched, number, episode, episode)
        : markEpisode(watched, number, episode, date);
    // The episode that completes the season, or "Mark all", is answered with the done sound.
    const count = episodeCount ?? 0;
    if (seenCount < count && countSeasonWatched(next, number) >= count) playSound("done");
    onChange?.(next);
  };
  return { today, date, setDate, seen, seenCount, press };
}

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
  const { today, date, setDate, seen, seenCount, press } = useSeasonLog(season, watched, onChange);
  // Names and air dates arrive after the buttons are drawn; a run made of a count has none.
  const { data: named } = useQuery({
    ...seasonEpisodesOptions(season.id),
    enabled: season.dataSource !== "total",
  });
  const known = new Map(named?.map((episode) => [episode.number, episode]));
  const number = season.seasonNumber;
  const count = season.episodeCount ?? 0;

  return (
    <div className="grid gap-2">
      {season.title && <p className="meta m-0">{season.title}</p>}
      <div className="ep-grid">
        {Array.from({ length: count }, (_, i) => {
          const episode = i + 1;
          const on = episode in seen;
          // Empty for one watched on a day nobody noted.
          const day = seen[String(episode)];
          const info = known.get(episode);
          // What the episode is, on hover: "Cancer Man · aired Feb 17, 2008 · watched Dec 14, 2026".
          const hint = [
            info?.title,
            info?.airDate && m.aired({ date: formatWrittenDate(info.airDate) }),
            day && m.watched_date({ date: formatWrittenDate(day) }),
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            <Button
              key={episode}
              size="small"
              aria-pressed={on}
              aria-label={m.episode_n({ n: episode })}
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
          {m.log_all()}
        </Button>
        <Button
          size="small"
          disabled={seenCount === 0}
          onClick={() => onChange(clearSeasonFrom(watched, number, 1, count))}
        >
          {m.clear()}
        </Button>
        <span className="ml-auto flex items-center gap-2 text-ink-2">
          {m.watched_on()}
          <Field
            type="date"
            aria-label={m.watched_on()}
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
  const { today, date, setDate, seen, seenCount, press } = useSeasonLog(season, watched, onChange);
  const [all, setAll] = useState(false);
  const count = season.episodeCount ?? 0;
  const { data: named } = useQuery(seasonEpisodesOptions(season.id, count));
  const known = new Map(named?.map((episode) => [episode.number, episode]));
  const number = season.seasonNumber;
  const [{ episodes: order }, setDisplay] = useDisplay();
  const numbers = Array.from({ length: count }, (_, i) => (order === "oldest" ? i + 1 : count - i));
  const shown = all ? numbers : numbers.slice(0, EPISODES_SHOWN);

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
                {order === "oldest" ? m.newest_first() : m.oldest_first()}
              </button>
            )}
            {count > EPISODES_SHOWN && (
              <button type="button" className="linklike" onClick={() => setAll(!all)}>
                {all ? m.fewer() : m.see_all()}
              </button>
            )}
          </span>
        }
      >
        {m.episodes()}
      </SectionHeading>
      <table className="rt tight">
        <thead>
          <tr>
            <th className="num w-px">{m.no()}</th>
            <th>{m.episode()}</th>
            <th className="num w-px">{m.out()}</th>
            {onChange && <th className="num w-px">{m.heard()}</th>}
          </tr>
        </thead>
        <tbody>
          {shown.map((episode) => {
            const info = known.get(episode);
            const on = episode in seen;
            // Empty for one watched on a day nobody noted.
            const day = seen[String(episode)];
            return (
              <tr key={episode}>
                <td className="num">{episode}</td>
                <td>{info?.title ?? m.episode_n({ n: episode })}</td>
                <td className="num whitespace-nowrap">
                  {info?.airDate ? formatWrittenDate(info.airDate) : "–"}
                </td>
                {onChange && (
                  <td className="num">
                    <Button
                      size="small"
                      aria-pressed={on}
                      aria-label={m.heard_episode({ n: episode })}
                      title={day ? m.heard_date({ date: formatWrittenDate(day) }) : undefined}
                      onClick={(e) => press(episode, e.shiftKey)}
                    >
                      {on ? m.heard() : m.log()}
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
            {m.log_all()}
          </Button>
          <Button
            size="small"
            disabled={seenCount === 0}
            onClick={() => onChange(clearSeasonFrom(watched, number, 1, count))}
          >
            {m.clear()}
          </Button>
          <span className="tabular-nums text-ink-2">
            {m.n_heard({ n: seenCount, total: count })}
          </span>
          <span className="ml-auto flex items-center gap-2 text-ink-2">
            {m.heard_on()}
            <Field
              type="date"
              aria-label={m.heard_on()}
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
  tvmazeId,
  watched = {},
  onWatchedChange,
}: {
  seasons: Season[];
  tvmazeId: string | null;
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
              {all ? m.fewer() : m.see_all_seasons()}
            </button>
          )
        }
      >
        {m.seasons()}
      </SectionHeading>
      <table className="rt tight">
        <thead>
          <tr>
            <th>{m.season()}</th>
            <th className="num">{m.episodes()}</th>
            {onWatchedChange && <th>{m.watched_2()}</th>}
          </tr>
        </thead>
        <tbody>
          {shown.map((season) => {
            const number = season.seasonNumber;
            const count = season.episodeCount ?? 0;
            const seenCount = countSeasonWatched(watched, number);
            const isOpen = open === number;
            const name = number === 0 ? m.specials() : m.season_n({ n: number });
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
                      <ProgressBar label={m.watched_of({ name })} value={seenCount} max={count} />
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
        <p className="meta m-0 mt-1">{m.some_seasons_have_no_episode_count()}</p>
      )}
      {tvmazeId && seasons.some((s) => s.fromTvmaze) && (
        <p className="meta m-0 mt-1">
          <a
            href={`https://www.tvmaze.com/shows/${tvmazeId}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            TVmaze
          </a>
          {", CC BY-SA"}
        </p>
      )}
    </section>
  );
}
