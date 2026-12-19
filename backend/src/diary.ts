import type { Pool, PoolClient } from "pg";
import { withTransaction } from "./db.ts";
import { idSchema } from "./schemas.ts";

export type NewEntry = {
  movieId: number;
  watchedOn: string;
  rating?: number;
  review?: string;
};

export const newEntryBody = {
  type: "object",
  required: ["movieId", "watchedOn"],
  additionalProperties: false,
  properties: {
    movieId: idSchema,
    watchedOn: { type: "string", format: "date" },
    rating: { type: "number", minimum: 0.5, maximum: 5, multipleOf: 0.5 },
    review: { type: "string", maxLength: 2000 },
  },
};

// The current rating is always the one from the latest rated viewing
export async function syncRating(
  client: PoolClient,
  userId: number,
  movieId: number,
): Promise<void> {
  await client.query(
    "DELETE FROM ratings WHERE user_id = $1 AND movie_id = $2",
    [userId, movieId],
  );
  await client.query(
    `INSERT INTO ratings (user_id, movie_id, rating)
     SELECT user_id, movie_id, rating
     FROM diary_entries
     WHERE user_id = $1 AND movie_id = $2 AND rating IS NOT NULL
     ORDER BY watched_on DESC, id DESC
     LIMIT 1`,
    [userId, movieId],
  );
}

type Entry = {
  id: number;
  movieId: number;
  watchedOn: string;
  rating: number | null;
  review: string | null;
};

export async function logViewing(
  pool: Pool,
  userId: number,
  { movieId, watchedOn, rating, review }: NewEntry,
): Promise<Entry> {
  return withTransaction(pool, async (client) => {
    const { rows } = await client.query<Entry>(
      `INSERT INTO diary_entries (user_id, movie_id, watched_on, rating, review)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, movie_id AS "movieId", watched_on AS "watchedOn",
                 rating, review`,
      [userId, movieId, watchedOn, rating ?? null, review?.trim() || null],
    );
    await syncRating(client, userId, movieId);
    return rows[0]!;
  });
}
