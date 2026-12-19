import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { callApi, errorMessage, useApi } from "../api.ts";
import { MovieGrid } from "../components/MovieGrid.tsx";
import type { ListDetails } from "../types.ts";

export function ListPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: list, error, reload } = useApi<ListDetails>(`/lists/${id}`);
  const [actionError, setActionError] = useState("");

  async function removeMovie(movieId: number) {
    try {
      await callApi("DELETE", `/lists/${id}/movies/${movieId}`);
      setActionError("");
      reload();
    } catch (err) {
      setActionError(errorMessage(err));
    }
  }

  async function deleteList(name: string) {
    if (!window.confirm(`Delete the list "${name}"?`)) return;
    try {
      await callApi("DELETE", `/lists/${id}`);
      // Replace, so Back doesn't return to a list that no longer exists
      await navigate("/lists", { replace: true });
    } catch (err) {
      setActionError(errorMessage(err));
    }
  }

  if (error) return <p className="error">{error}</p>;
  if (!list) return <p className="muted">Loading…</p>;

  return (
    <>
      <h1>{list.name}</h1>
      {list.description && <p>{list.description}</p>}
      {actionError && <p className="error">{actionError}</p>}

      {list.movies.length > 0 ? (
        <MovieGrid
          movies={list.movies}
          renderExtra={(movie) => (
            <button
              type="button"
              className="link-button"
              aria-label={`Remove ${movie.title} from this list`}
              onClick={() => void removeMovie(movie.id)}
            >
              Remove
            </button>
          )}
        />
      ) : (
        <p>
          This list is empty. <Link to="/">Search for a film</Link> and add it
          from its page.
        </p>
      )}

      <button type="button" onClick={() => void deleteList(list.name)}>
        Delete list
      </button>
    </>
  );
}
