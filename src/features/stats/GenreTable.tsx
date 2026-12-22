import { Link } from "@tanstack/react-router";
import type { GenreFigure } from "~/features/entries/entries.stats";
import { RADAR_GENRES } from "./GenreRadar";

/** The most common genres in numbers; each leads to its titles in the catalog. */
export function GenreTable({ genres }: { genres: readonly GenreFigure[] }) {
  return (
    <table className="rt tight">
      <thead>
        <tr>
          <th>Genre</th>
          <th className="num">Titles</th>
          <th className="num">Average rating</th>
        </tr>
      </thead>
      <tbody>
        {genres.slice(0, RADAR_GENRES).map((genre) => (
          <tr key={genre.id}>
            <td>
              <Link to="/" search={{ genre: genre.id }}>
                {genre.name}
              </Link>
            </td>
            <td className="num">{genre.count}</td>
            <td className="num">{genre.average}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
