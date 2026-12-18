import type { ReactNode } from "react";
import { Link } from "react-router";
import type { MovieSummary } from "../types.ts";
import { Poster } from "./Poster.tsx";

type Props<T extends MovieSummary> = {
  movies: T[];
  renderExtra?: (movie: T) => ReactNode;
};

export function MovieGrid<T extends MovieSummary>({
  movies,
  renderExtra,
}: Props<T>) {
  return (
    <ul className="movie-grid">
      {movies.map((movie) => (
        <li key={movie.id}>
          <Link to={`/movies/${movie.id}`}>
            <Poster path={movie.posterPath} title={movie.title} />
            <strong>{movie.title}</strong>
            <span className="muted">{movie.releaseYear}</span>
          </Link>
          {renderExtra?.(movie)}
        </li>
      ))}
    </ul>
  );
}