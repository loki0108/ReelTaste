import { useApi } from "../api.ts";
import type { MovieSummary } from "../types.ts";
import { MovieGrid } from "./MovieGrid.tsx";

export function MoreLikeThis({ movieId }: { movieId: number }) {
  const { data: movies, error } = useApi<MovieSummary[]>(
    `/movies/${movieId}/similar`,
  );

  if (error) return <p className="error">{error}</p>;
  if (!movies || movies.length === 0) return null;
  return (
    <section>
      <h2>More like this</h2>
      <MovieGrid movies={movies} />
    </section>
  );
}
