import type { FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { useApi } from "../api.ts";
import { ForYou } from "../components/ForYou.tsx";
import { MovieGrid } from "../components/MovieGrid.tsx";
import type { DirectorSummary, MovieSummary } from "../types.ts";

export function SearchPage() {
  // Kept in the URL, so Back and refresh return to the same results
  const [params, setParams] = useSearchParams();
  const term = params.get("q") ?? "";
  const query = term ? `?search=${encodeURIComponent(term)}` : null;

  const movies = useApi<MovieSummary[]>(query && `/movies${query}`);
  const directors = useApi<DirectorSummary[]>(query && `/directors${query}`);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = String(new FormData(event.currentTarget).get("q")).trim();
    setParams(q ? { q } : {});
  }

  return (
    <>
      <h1>What did you watch?</h1>
      <form className="search" role="search" onSubmit={search}>
        <input
          key={term}
          name="q"
          type="search"
          defaultValue={term}
          maxLength={100}
          placeholder="A film or director"
          aria-label="Search films and directors"
          autoFocus
        />
        <button type="submit">Search</button>
      </form>

      {!term && <ForYou />}

      {movies.error && <p className="error">{movies.error}</p>}

      {directors.data && directors.data.length > 0 && (
        <section>
          <h2>Directors</h2>
          <ul className="chips">
            {directors.data.map((director) => (
              <li key={director.id}>
                <Link to={`/directors/${director.id}`}>
                  {director.name}{" "}
                  <span className="muted">{director.filmCount}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {movies.data && (
        <section>
          <h2>Films</h2>
          {movies.data.length > 0 ? (
            <MovieGrid movies={movies.data} />
          ) : (
            <p>No films match “{term}”. Try part of the title.</p>
          )}
        </section>
      )}
    </>
  );
}