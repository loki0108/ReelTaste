import { useState } from "react";
import { Link } from "react-router";
import { callApi, errorMessage, useApi } from "../api.ts";
import type { ListSummary } from "../types.ts";

export function AddToList({ movieId }: { movieId: number }) {
  const { data: lists } = useApi<ListSummary[]>("/lists");
  const [message, setMessage] = useState("");

  async function add(listId: string) {
    const list = lists?.find((item) => item.id === Number(listId));
    if (!list) return;
    try {
      await callApi("POST", `/lists/${list.id}/movies`, { movieId });
      setMessage(`Added to ${list.name}`);
    } catch (err) {
      setMessage(errorMessage(err));
    }
  }

  if (!lists) return null;
  if (lists.length === 0) {
    return (
      <p className="muted">
        <Link to="/lists">Create a list</Link> to save this film to it.
      </p>
    );
  }

  return (
    <div className="add-to-list">
      <select
        aria-label="Add to a list"
        value=""
        onChange={(event) => void add(event.target.value)}
      >
        <option value="">Add to a list…</option>
        {lists.map((list) => (
          <option key={list.id} value={list.id}>
            {list.name}
          </option>
        ))}
      </select>
      <span role="status">{message}</span>
    </div>
  );
}