import type { Pool, PoolClient } from "pg";
import type { Embed } from "./embedder.ts";

export type SimilarMovie = {
  id: number;
  title: string;
  releaseYear: number | null;
  posterPath: string | null;
};

type PendingMovie = {
  id: number;
  title: string;
  overview: string | null;
  genres: string | null;
};

// pgvector reads vectors as text in the same format as a JSON array
const toVector = (embedding: number[]) => JSON.stringify(embedding);

// Leaves the title out: with it, films matched on title words alone, so Fight
// Club led to Fist Fight. It's only used when nothing else is known
export function movieText({ title, genres, overview }: PendingMovie): string {
  return [genres, overview].filter(Boolean).join(". ") || title;
}

// Embeds the films that have no vector yet, so a stopped run can be resumed
export async function embedMovies(
  pool: Pool,
  embed: Embed,
  {
    batchSize = 32,
    onBatch,
  }: { batchSize?: number; onBatch?: (done: number) => void } = {},
): Promise<number> {
  let done = 0;

  while (true) {
    // Films still waiting for their TMDB details are left for a later run
    const { rows } = await pool.query<PendingMovie>(
      `SELECT m.id,
              m.title,
              m.overview,
              STRING_AGG(g.name, ', ' ORDER BY g.name) AS genres
       FROM movies m
       LEFT JOIN movie_genres mg ON mg.movie_id = m.id
       LEFT JOIN genres g ON g.id = mg.genre_id
       WHERE m.embedding IS NULL
         AND (m.tmdb_id IS NULL OR m.tmdb_fetched_at IS NOT NULL)
       GROUP BY m.id, m.title, m.overview
       ORDER BY m.id
       LIMIT $1`,
      [batchSize],
    );
    if (rows.length === 0) return done;

    const embeddings = await embed(rows.map(movieText));
    await pool.query(
      `UPDATE movies
       SET embedding = CAST(batch.embedding AS VECTOR)
       FROM UNNEST($1::int[], $2::text[]) AS batch (id, embedding)
       WHERE movies.id = batch.id`,
      [rows.map((row) => row.id), embeddings.map(toVector)],
    );

    done += rows.length;
    onBatch?.(done);
  }
}

// <=> is cosine distance, so the closest films come first. Without an index
// this compares every film, which is exact
async function nearestMovies(
  pool: Pool,
  vector: string,
  limit: number,
  excludedId: number | null = null,
): Promise<SimilarMovie[]> {
  const { rows } = await pool.query<SimilarMovie>(
    `SELECT id,
            title,
            release_year AS "releaseYear",
            poster_path AS "posterPath"
     FROM movies
     WHERE embedding IS NOT NULL AND id <> COALESCE($3, 0)
     ORDER BY embedding <=> CAST($1 AS VECTOR), id
     LIMIT $2`,
    [vector, limit, excludedId],
  );
  return rows;
}

export async function searchByVibe(
  pool: Pool,
  embed: Embed,
  description: string,
  limit: number,
): Promise<SimilarMovie[]> {
  const [embedding] = await embed([description]);
  return nearestMovies(pool, toVector(embedding!), limit);
}

export async function moreLikeThis(
  pool: Pool,
  movieId: number,
  limit: number,
): Promise<SimilarMovie[]> {
  const { rows } = await pool.query<{ embedding: string | null }>(
    "SELECT embedding FROM movies WHERE id = $1",
    [movieId],
  );
  const vector = rows[0]?.embedding;
  return vector ? nearestMovies(pool, vector, limit, movieId) : [];
}

// Recommends from film content alone: the films closest to the average of the
// user's liked films. Used by the evaluation, so it reads the training split
export async function recommendByEmbedding(
  client: PoolClient,
  userId: number,
  limit: number,
): Promise<number[]> {
  // Weighted like the recommender: a 5-star film counts twice as much as a
  // 4-star one. pgvector can only multiply by another vector, hence ARRAY_FILL
  const { rows } = await client.query<{ id: number }>(
    `WITH taste AS (
       SELECT AVG(
                m.embedding
                * CAST(ARRAY_FILL(t.rating - 3, ARRAY[384]) AS VECTOR)
              ) AS embedding
       FROM training_ratings t
       JOIN movies m ON m.id = t.movie_id
       WHERE t.user_id = $1 AND t.rating >= 4
     )
     SELECT m.id
     FROM movies m
     CROSS JOIN taste
     WHERE m.embedding IS NOT NULL
       AND taste.embedding IS NOT NULL
       AND NOT EXISTS (
         SELECT 1 FROM training_ratings seen
         WHERE seen.user_id = $1 AND seen.movie_id = m.id
       )
     ORDER BY m.embedding <=> taste.embedding, m.id
     LIMIT $2`,
    [userId, limit],
  );
  return rows.map((row) => row.id);
}
