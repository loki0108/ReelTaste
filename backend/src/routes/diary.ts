import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { withTransaction } from "../db.ts";
import {
  logViewing,
  type NewEntry,
  newEntryBody,
  syncRating,
} from "../diary.ts";
import { idParams } from "../schemas.ts";

type DiaryRow = {
  id: number;
  watchedOn: string;
  rating: number | null;
  review: string | null;
  movieId: number;
  title: string;
  releaseYear: number | null;
  posterPath: string | null;
};

export function registerDiaryRoutes(app: FastifyInstance, pool: Pool): void {
  app.get("/api/diary", async (request) => {
    const { rows } = await pool.query<DiaryRow>(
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
      const entry = await logViewing(pool, request.userId, request.body);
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
