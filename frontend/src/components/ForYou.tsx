import { Link } from "react-router";
import { useApi } from "../api.ts";
import type { Recommendation, TasteProfile, Trait } from "../types.ts";
import { MovieGrid } from "./MovieGrid.tsx";

export function ForYou() {
  const picks = useApi<Recommendation[]>("/recommendations");
  const profile = useApi<TasteProfile>("/taste-profile");

  const hasProfile =
    profile.data && Object.values(profile.data).some((list) => list.length > 0);

  return (
    <>
      <section>
        <h2>Recommended for you</h2>
        {picks.error && <p className="error">{picks.error}</p>}
        {!picks.data && !picks.error && <p className="muted">Loading…</p>}
        {picks.data?.length === 0 && (
          <p>
            No picks yet. Log films you love with 4 stars or more to get some.
          </p>
        )}
        {picks.data && (
          <MovieGrid
            movies={picks.data}
            renderExtra={({ because }) => (
              <span className="muted">
                Because you rated {because.title} {because.rating} stars
              </span>
            )}
          />
        )}
      </section>

      {profile.error && <p className="error">{profile.error}</p>}
      {profile.data && hasProfile && (
        <section>
          <h2>Your taste</h2>
          <div className="taste">
            <TraitTable label="Genre" traits={profile.data.genres} />
            <TraitTable
              label="Director"
              traits={profile.data.directors}
              linkTo="/directors"
            />
            <TraitTable label="Decade" traits={profile.data.decades} />
          </div>
        </section>
      )}
    </>
  );
}

type TableProps = { label: string; traits: Trait[]; linkTo?: string };

function TraitTable({ label, traits, linkTo }: TableProps) {
  if (traits.length === 0) return null;
  return (
    <table>
      <thead>
        <tr>
          <th>{label}</th>
          <th>Films</th>
          <th>Average</th>
        </tr>
      </thead>
      <tbody>
        {traits.map((trait) => (
          <tr key={trait.id}>
            <td>
              {linkTo ? (
                <Link to={`${linkTo}/${trait.id}`}>{trait.name}</Link>
              ) : (
                trait.name
              )}
            </td>
            <td>{trait.filmCount}</td>
            <td>{trait.averageRating}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
