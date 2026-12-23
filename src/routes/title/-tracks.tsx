import { useQuery } from "@tanstack/react-query";
import { SectionHeading } from "~/components/SectionHeading";
import { albumTracksOptions } from "~/features/works/works.queries";
import { m } from "~/paraglide/messages";

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** An album's tracks. Last in its column: they may arrive after the page, and move nothing. */
export function Tracks({ wikidataId }: { wikidataId: string }) {
  const { data: tracks } = useQuery(albumTracksOptions(wikidataId));
  if (!tracks?.length) return null;
  return (
    <section className="mt-6">
      <SectionHeading>{m.tracks()}</SectionHeading>
      <table className="rt tight">
        <thead>
          <tr>
            <th className="num w-px">{m.no()}</th>
            <th>{m.title()}</th>
            <th className="num w-px">{m.length()}</th>
          </tr>
        </thead>
        <tbody>
          {tracks.map((track, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: an album may hold one title twice, and never changes order
            <tr key={at}>
              <td className="num">{at + 1}</td>
              <td>{track.title}</td>
              <td className="num">{track.seconds ? clock(track.seconds) : "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
