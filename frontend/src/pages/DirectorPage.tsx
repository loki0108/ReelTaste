import { useParams } from "react-router";
import { useApi } from "../api.ts";
import { MovieGrid } from "../components/MovieGrid.tsx";
import { TrendChart } from "../components/TrendChart.tsx";
import type { DirectorDetails } from "../types.ts";

export function DirectorPage() {
  const { id } = useParams();
  const { data: director, error } = useApi<DirectorDetails>(`/directors/${id}`);

  if (error) return <p className="error">{error}</p>;
  if (!director) return <p className="muted">Loading…</p>;

  return (
    <>
      <h1>{director.name}</h1>

      <section>
        <h2>Ratings over time</h2>
        <TrendChart films={director.films} />
      </section>

      <div className="director-tables">
        <section>
          <h2>By decade</h2>
          <table>
            <thead>
              <tr>
                <th>Decade</th>
                <th>Films</th>
                <th>Average</th>
              </tr>
            </thead>
            <tbody>
              {director.decades.map((row) => {
                const isBest = row.decade === director.bestDecade;
                return (
                  <tr key={row.decade} className={isBest ? "best" : undefined}>
                    <td>
                      {row.decade}s{isBest && " (best)"}
                    </td>
                    <td>{row.filmCount}</td>
                    <td>{row.averageRating ?? "No ratings"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        {director.collaborators.length > 0 && (
          <section>
            <h2>Frequent collaborators</h2>
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Role</th>
                  <th>Films</th>
                </tr>
              </thead>
              <tbody>
                {director.collaborators.map((person) => (
                  // One person can appear twice, as writer and as editor
                  <tr key={`${person.id}-${person.role}`}>
                    <td>{person.name}</td>
                    <td>{person.role}</td>
                    <td>{person.filmCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>

      <section>
        <h2>Films</h2>
        <MovieGrid
          movies={director.films}
          renderExtra={(film) => (
            <span className="muted">
              {film.averageRating
                ? `${film.averageRating} from ${film.ratingCount} ratings`
                : "No ratings yet"}
            </span>
          )}
        />
      </section>
    </>
  );
}
