import { useState } from "react";
import { Link } from "react-router";
import { callApi, errorMessage, useApi } from "../api.ts";
import { Poster } from "../components/Poster.tsx";
import { Stars } from "../components/Stars.tsx";
import type { DiaryMovieEntry } from "../types.ts";

export function DiaryPage() {
  const { data: entries, error, reload } = useApi<DiaryMovieEntry[]>("/diary");
  const [deleteError, setDeleteError] = useState("");

  async function remove(entry: DiaryMovieEntry) {
    // A deleted review can't be brought back
    if (!window.confirm(`Delete your diary entry for ${entry.title}?`)) return;
    try {
      await callApi("DELETE", `/diary/${entry.id}`);
      setDeleteError("");
      reload();
    } catch (err) {
      setDeleteError(errorMessage(err));
    }
  }

  if (error) return <p className="error">{error}</p>;
  if (!entries) return <p className="muted">Loading…</p>;

  return (
    <>
      <h1>Diary</h1>
      {deleteError && <p className="error">{deleteError}</p>}

      {entries.length === 0 && (
        <p>
          Nothing here yet. <Link to="/">Search for a film</Link> to log it.
        </p>
      )}

      <ul className="diary">
        {entries.map((entry) => (
          <li key={entry.id}>
            <time>{entry.watchedOn}</time>
            <Poster path={entry.posterPath} title={entry.title} />
            <div>
              <h2>
                <Link to={`/movies/${entry.movieId}`}>{entry.title}</Link>{" "}
                <span className="muted">{entry.releaseYear}</span>
              </h2>
              {entry.rating && <Stars rating={entry.rating} />}
              {entry.review && <p>{entry.review}</p>}
            </div>
            <button
              type="button"
              className="link-button"
              aria-label={`Delete entry for ${entry.title}`}
              onClick={() => void remove(entry)}
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
