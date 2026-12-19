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
  const byVibe = params.get("mode") === "vibe";
  const query = term ? `?search=${encodeURIComponent(term)}` : null;

  const movies = useApi<MovieSummary[]>(
    query && `/movies${byVibe ? "/vibe" : ""}${query}`,
  );
  const directors = useApi<DirectorSummary[]>(
    byVibe ? null : query && `/directors${query}`,
  );

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const q = (form.get("q") as string).trim();
    const vibe = form.get("mode") === "vibe";
    setParams({ ...(q && { q }), ...(vibe && { mode: "vibe" }) });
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
          placeholder={
            byVibe
              ? "slow-burn sci-fi like Arrival but darker"
              : "A film or director"
          }
          aria-label={
            byVibe ? "Describe a film" : "Search films and directors"
          }
          autoFocus
        />
        <button type="submit">Search</button>
        <fieldset>
          <legend>Search by</legend>
          {["title", "vibe"].map((mode) => (
            <label key={mode}>
              <input
                type="radio"
                name="mode"
                value={mode}
                checked={byVibe === (mode === "vibe")}
                onChange={(event) => event.currentTarget.form?.requestSubmit()}
              />
              {mode === "vibe" ? "Vibe" : "Title or director"}
            </label>
          ))}
        </fieldset>
      </form>

      {!term && <ForYou />}

      {query && !movies.data && !movies.error && (
        <p className="muted">Searching…</p>
      )}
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
            <p>
              {byVibe
                ? "Vibe search isn't set up yet: no films have been embedded."
                : `No films match “${term}”. Try part of the title.`}
            </p>
          )}
        </section>
      )}
    </>
  );
}