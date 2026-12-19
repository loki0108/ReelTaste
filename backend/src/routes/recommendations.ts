import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { recommend } from "../recommender.ts";

const PICKS = 12;
const TOP_TRAITS = 5;

// One film is not a pattern
const MIN_FILMS = 2;

// Acts like this many extra films rated at the user's own average, so
// two good films can't outrank a long, consistent run
const PRIOR_FILMS = 3;

type Trait = {
  kind: "genre" | "director" | "decade";
  id: number;
  name: string;
  filmCount: number;
  averageRating: number;
};

export function registerRecommendationRoutes(
  app: FastifyInstance,
  pool: Pool,
): void {
  app.get("/api/recommendations", (request) =>
    recommend(pool, request.userId, { limit: PICKS }),
  );

  app.get("/api/taste-profile", async (request) => {
    const { rows } = await pool.query<Trait>(
      `WITH rated AS (
         SELECT r.movie_id, r.rating, m.release_year
         FROM ratings r
         JOIN movies m ON m.id = r.movie_id
         WHERE r.user_id = $1
       ),
       traits AS (
         SELECT 'genre' AS kind, g.id, g.name, rated.rating
         FROM rated
         JOIN movie_genres mg ON mg.movie_id = rated.movie_id
         JOIN genres g ON g.id = mg.genre_id
         UNION ALL
         SELECT 'director', p.id, p.name, rated.rating
         FROM rated
         JOIN credits c ON c.movie_id = rated.movie_id AND c.role = 'director'
         JOIN people p ON p.id = c.person_id
         UNION ALL
         SELECT 'decade',
                release_year / 10 * 10,
                CAST(release_year / 10 * 10 AS VARCHAR(4)) || 's',
                rating
         FROM rated
         WHERE release_year IS NOT NULL
       ),
       scored AS (
         SELECT kind,
                id,
                name,
                COUNT(*) AS film_count,
                AVG(rating) AS average,
                (SUM(rating) + $2 * (SELECT AVG(rating) FROM rated))
                  / (COUNT(*) + $2) AS score
         FROM traits
         GROUP BY kind, id, name
         HAVING COUNT(*) >= $4
       ),
       ranked AS (
         SELECT kind, id, name, film_count, average,
                ROW_NUMBER() OVER (
                  PARTITION BY kind
                  ORDER BY score DESC, film_count DESC, name, id
                ) AS position
         FROM scored
       )
       SELECT kind,
              id,
              name,
              film_count AS "filmCount",
              ROUND(average, 2) AS "averageRating"
       FROM ranked
       WHERE position <= $3
       ORDER BY kind, position`,
      [request.userId, PRIOR_FILMS, TOP_TRAITS, MIN_FILMS],
    );

    const top = (kind: Trait["kind"]) =>
      rows
        .filter((row) => row.kind === kind)
        .map(({ kind: _, ...trait }) => trait);
    return {
      genres: top("genre"),
      directors: top("director"),
      decades: top("decade"),
    };
  });
}
