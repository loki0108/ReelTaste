import type { Pool, PoolClient } from "pg";

// Fans two films must share; below this, similarity is mostly luck
const MIN_SHARED_FANS = 5;

// Similarity is cut in half at this many shared fans, and less above it
const SHRINKAGE = 10;

// 0.5 is plain cosine similarity; higher values push blockbusters down.
// Chosen with npm run evaluate -- --tune
const POPULARITY_PENALTY = 0.8;

export type Recommendation = {
  id: number;
  title: string;
  releaseYear: number | null;
  posterPath: string | null;
  because: { id: number; title: string; rating: number };
};

type Options = {
  limit: number;
  // The offline evaluation passes its training split here. Table names can't
  // be query parameters, so only these fixed names are allowed into the SQL
  ratingsTable?: "ratings" | "training_ratings";
  popularityPenalty?: number;
};

// Item-based collaborative filtering: films liked by the people who liked the
// same films as this user. Takes a client too, because a temporary training
// table is only visible on the connection that created it
export async function recommend(
  db: Pool | PoolClient,
  userId: number,
  {
    limit,
    ratingsTable = "ratings",
    popularityPenalty = POPULARITY_PENALTY,
  }: Options,
): Promise<Recommendation[]> {
  const { rows } = await db.query<Recommendation>(
    `WITH likes AS (
       SELECT user_id, movie_id, rating
       FROM ${ratingsTable}
       WHERE rating >= 4
     ),
     -- Films with fewer fans could never share enough; dropping them here is faster
     fan_counts AS (
       SELECT movie_id, COUNT(*) AS fans
       FROM likes
       GROUP BY movie_id
       HAVING COUNT(*) >= $2
     ),
     shared AS (
       SELECT mine.movie_id AS liked_id,
              mine.rating,
              other.movie_id,
              COUNT(*) AS fans
       FROM likes mine
       JOIN likes fan ON fan.movie_id = mine.movie_id
       JOIN likes other ON other.user_id = fan.user_id
       JOIN fan_counts known ON known.movie_id = other.movie_id
       WHERE mine.user_id = $1
         AND NOT EXISTS (
           SELECT 1 FROM ${ratingsTable} r
           WHERE r.user_id = $1 AND r.movie_id = other.movie_id
         )
         AND NOT EXISTS (
           SELECT 1 FROM diary_entries d
           WHERE d.user_id = $1 AND d.movie_id = other.movie_id
         )
       GROUP BY mine.movie_id, mine.rating, other.movie_id
       HAVING COUNT(*) >= $2
     ),
     -- Cosine similarity with an adjustable penalty for popular films,
     -- shrunk when few fans are shared.
     -- rating - 3 makes a 5-star film count twice as much as a 4-star one
     points AS (
       SELECT s.movie_id,
              s.liked_id,
              s.rating,
              (s.rating - 3)
                * s.fans / (SQRT(a.fans) * POWER(b.fans, CAST($5 AS DOUBLE PRECISION)))
                * s.fans / (s.fans + $3) AS points
       FROM shared s
       JOIN fan_counts a ON a.movie_id = s.liked_id
       JOIN fan_counts b ON b.movie_id = s.movie_id
     ),
     -- The liked film that adds the most points is the reason for the pick
     ranked AS (
       SELECT movie_id,
              liked_id,
              rating,
              SUM(points) OVER (PARTITION BY movie_id) AS score,
              ROW_NUMBER() OVER (
                PARTITION BY movie_id
                ORDER BY points DESC, liked_id
              ) AS reason_rank
       FROM points
     )
     SELECT m.id,
            m.title,
            m.release_year AS "releaseYear",
            m.poster_path AS "posterPath",
            JSON_BUILD_OBJECT(
              'id', liked.id, 'title', liked.title, 'rating', ranked.rating
            ) AS because
     FROM ranked
     JOIN movies m ON m.id = ranked.movie_id
     JOIN movies liked ON liked.id = ranked.liked_id
     WHERE ranked.reason_rank = 1
     ORDER BY ranked.score DESC, m.id
     LIMIT $4`,
    [userId, MIN_SHARED_FANS, SHRINKAGE, limit, popularityPenalty],
  );
  return rows;
}
