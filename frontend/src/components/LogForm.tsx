import { type FormEvent, useState } from "react";
import { callApi, errorMessage } from "../api.ts";
import { StarInput } from "./Stars.tsx";

// Local date; toISOString() would give the UTC day
function today(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

type Props = { movieId: number; onSaved: () => void };

export function LogForm({ movieId, onSaved }: Props) {
  const [watchedOn, setWatchedOn] = useState(today);
  const [rating, setRating] = useState(0);
  const [review, setReview] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaved(false);
    try {
      await callApi("POST", "/diary", {
        movieId,
        watchedOn,
        rating: rating || undefined,
        review: review || undefined,
      });
      setRating(0);
      setReview("");
      setError("");
      setSaved(true);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <form className="log-form" onSubmit={(event) => void save(event)}>
      <h2>Log this film</h2>
      <StarInput value={rating} onChange={setRating} />
      <label>
        Watched on
        <input
          type="date"
          value={watchedOn}
          max={today()}
          onChange={(event) => setWatchedOn(event.target.value)}
          required
        />
      </label>
      <label>
        Review (optional)
        <textarea
          value={review}
          maxLength={2000}
          rows={3}
          onChange={(event) => setReview(event.target.value)}
        />
      </label>
      {error && <p className="error">{error}</p>}
      <button type="submit">Add to diary</button>
      <span role="status">{saved && "Saved to your diary"}</span>
    </form>
  );
}