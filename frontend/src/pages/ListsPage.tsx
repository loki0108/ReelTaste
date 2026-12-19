import { type FormEvent, useState } from "react";
import { Link } from "react-router";
import { callApi, errorMessage, useApi } from "../api.ts";
import type { ListSummary } from "../types.ts";

export function ListsPage() {
  const { data: lists, error, reload } = useApi<ListSummary[]>("/lists");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [createError, setCreateError] = useState("");

  async function create(event: FormEvent) {
    event.preventDefault();
    try {
      await callApi("POST", "/lists", {
        name,
        description: description || undefined,
      });
      setName("");
      setDescription("");
      setCreateError("");
      reload();
    } catch (err) {
      setCreateError(errorMessage(err));
    }
  }

  return (
    <>
      <h1>Lists</h1>

      <form className="new-list" onSubmit={(event) => void create(event)}>
        <label>
          Name
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={100}
            required
          />
        </label>
        <label>
          Description (optional)
          <input
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={500}
          />
        </label>
        <button type="submit">Create list</button>
      </form>

      {createError && <p className="error">{createError}</p>}
      {error && <p className="error">{error}</p>}
      {lists?.length === 0 && <p>No lists yet. Create your first one above.</p>}

      <ul className="lists">
        {lists?.map((list) => (
          <li key={list.id}>
            <h2>
              <Link to={`/lists/${list.id}`}>{list.name}</Link>{" "}
              <span className="muted">
                {list.movieCount} {list.movieCount === 1 ? "film" : "films"}
              </span>
            </h2>
            {list.description && <p>{list.description}</p>}
          </li>
        ))}
      </ul>
    </>
  );
}
