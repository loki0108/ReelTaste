import type { FastifyInstance } from "fastify";
import type { Pool, PoolClient } from "pg";
import { withTransaction } from "../db.ts";
import { idParams, idSchema } from "../schemas.ts";

type NewEntry = {
  movieId: number;
  watchedOn: string;
  rating?: number;
  review?: string;
};

const newEntryBody = {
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
async function syncRating(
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

export function registerDiaryRoutes(app: FastifyInstance, pool: Pool): void {
  app.get("/api/diary", async (request) => {
    const { rows } = await pool.query(
      `SELECT d.id,
              d.watched_on AS "watchedOn",
              d.rating,
              d.review,
              m.id AS "movieId",
              m.title,
              m.release_year AS "releaseYear",
              m.poster_path AS "posterPath"
       FROM diary_entries d
       JOIN movies m ON m.id = d.movie_id
       WHERE d.user_id = $1
       ORDER BY d.watched_on DESC, d.id DESC`,
      [request.userId],
    );
    return rows;
  });

  app.post<{ Body: NewEntry }>(
    "/api/diary",
    { schema: { body: newEntryBody } },
    async (request, reply) => {
      const { movieId, watchedOn, rating, review } = request.body;
      const { userId } = request;

      const entry = await withTransaction(pool, async (client) => {
        const { rows } = await client.query(
          `INSERT INTO diary_entries (user_id, movie_id, watched_on, rating, review)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id, movie_id AS "movieId", watched_on AS "watchedOn",
                     rating, review`,
          [userId, movieId, watchedOn, rating ?? null, review?.trim() || null],
        );
        await syncRating(client, userId, movieId);
        return rows[0];
      });

      return reply.code(201).send(entry);
    },
  );

  app.delete<{ Params: { id: number } }>(
    "/api/diary/:id",
    { schema: { params: idParams } },
    async (request, reply) => {
      const { userId } = request;

      const deleted = await withTransaction(pool, async (client) => {
        const { rows } = await client.query<{ movie_id: number }>(
          `DELETE FROM diary_entries
           WHERE id = $1 AND user_id = $2
           RETURNING movie_id`,
          [request.params.id, userId],
        );
        if (rows[0]) await syncRating(client, userId, rows[0].movie_id);
        return rows.length > 0;
      });

      if (!deleted) {
        return reply.code(404).send({ message: "Diary entry not found" });
      }
      return reply.code(204).send();
    },
  );
}