import { Link, useParams } from "react-router";
import { useApi } from "../api.ts";
import { AddToList } from "../components/AddToList.tsx";
import { LogForm } from "../components/LogForm.tsx";
import { MoreLikeThis } from "../components/MoreLikeThis.tsx";
import { Poster } from "../components/Poster.tsx";
import { Stars } from "../components/Stars.tsx";
import type { MovieDetails } from "../types.ts";

export function MoviePage() {
  const { id } = useParams();
  const { data: movie, error, reload } = useApi<MovieDetails>(`/movies/${id}`);

  if (error) return <p className="error">{error}</p>;
  if (!movie) return <p className="muted">Loading…</p>;

  const facts = [
    movie.releaseYear,
    movie.runtimeMinutes && `${movie.runtimeMinutes} min`,
    movie.genres.join(", "),
  ].filter(Boolean);

  return (
    <div className="movie-page">
      <aside>
        <Poster path={movie.posterPath} title={movie.title} />
        <AddToList key={movie.id} movieId={movie.id} />
      </aside>

      <div>
        <h1>{movie.title}</h1>
        <p className="muted">{facts.join(" · ")}</p>

        {movie.directors.length > 0 && (
          <p>
            Directed by{" "}
            {movie.directors.map((director, i) => (
              <span key={director.id}>
                {i > 0 && ", "}
                <Link to={`/directors/${director.id}`}>{director.name}</Link>
              </span>
            ))}
          </p>
        )}

        <dl className="scores">
          <div>
            <dt>You</dt>
            <dd>
              {movie.myRating ? <Stars rating={movie.myRating} /> : "Not rated"}
            </dd>
          </div>
          <div>
            <dt>Average</dt>
            <dd>
              {movie.averageRating
                ? `${movie.averageRating} from ${movie.ratingCount} ratings`
                : "No ratings yet"}
            </dd>
          </div>
        </dl>

        {movie.overview && <p className="overview">{movie.overview}</p>}

        <LogForm key={movie.id} movieId={movie.id} onSaved={reload} />

        {movie.diary.length > 0 && (
          <section>
            <h2>Your viewings</h2>
            <ul className="viewings">
              {movie.diary.map((entry) => (
                <li key={entry.id}>
                  <time>{entry.watchedOn}</time>
                  {entry.rating && <Stars rating={entry.rating} />}
                  {entry.review && <p>{entry.review}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {movie.cast.length > 0 && (
          <section>
            <h2>Cast</h2>
            <ul className="cast">
              {movie.cast.map((actor) => (
                <li key={actor.id}>
                  {actor.name}{" "}
                  <span className="muted">{actor.characterName}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <MoreLikeThis movieId={movie.id} />
      </div>
    </div>
  );
}