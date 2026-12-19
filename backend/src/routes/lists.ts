import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { idParams, idSchema } from "../schemas.ts";

type ListSummary = {
  id: number;
  name: string;
  description: string | null;
  movieCount: number;
};

const newListBody = {
  type: "object",
  required: ["name"],
  additionalProperties: false,
  properties: {
    // At least one character that is not a space
    name: { type: "string", pattern: "\\S", maxLength: 100 },
    description: { type: "string", maxLength: 500 },
  },
};

const addMovieBody = {
  type: "object",
  required: ["movieId"],
  additionalProperties: false,
  properties: { movieId: idSchema },
};

const listMovieParams = {
  type: "object",
  required: ["id", "movieId"],
  properties: { id: idSchema, movieId: idSchema },
};

export function registerListRoutes(app: FastifyInstance, pool: Pool): void {
  async function ownsList(listId: number, userId: number): Promise<boolean> {
    const { rows } = await pool.query(
      "SELECT id FROM lists WHERE id = $1 AND user_id = $2",
      [listId, userId],
    );
    return rows.length > 0;
  }

  app.get("/api/lists", async (request) => {
    const { rows } = await pool.query<ListSummary>(
      `SELECT l.id, l.name, l.description, COUNT(li.movie_id) AS "movieCount"
       FROM lists l
       LEFT JOIN list_items li ON li.list_id = l.id
       WHERE l.user_id = $1
       GROUP BY l.id, l.name, l.description
       ORDER BY l.name`,
      [request.userId],
    );
    return rows;
  });

  app.post<{ Body: { name: string; description?: string } }>(
    "/api/lists",
    { schema: { body: newListBody } },
    async (request, reply) => {
      const { name, description } = request.body;
      const { rows } = await pool.query(
        `INSERT INTO lists (user_id, name, description)
         VALUES ($1, $2, $3)
         RETURNING id, name, description`,
        [request.userId, name.trim(), description?.trim() || null],
      );
      return reply.code(201).send(rows[0]);
    },
  );

  app.get<{ Params: { id: number } }>(
    "/api/lists/:id",
    { schema: { params: idParams } },
    async (request, reply) => {
      const { rows } = await pool.query(
        "SELECT id, name, description FROM lists WHERE id = $1 AND user_id = $2",
        [request.params.id, request.userId],
      );
      if (!rows[0]) return reply.code(404).send({ message: "List not found" });

      const movies = await pool.query(
        `SELECT m.id,
                m.title,
                m.release_year AS "releaseYear",
                m.poster_path AS "posterPath"
         FROM list_items li
         JOIN movies m ON m.id = li.movie_id
         WHERE li.list_id = $1
         ORDER BY li.position`,
        [request.params.id],
      );
      return { ...rows[0], movies: movies.rows };
    },
  );

  app.delete<{ Params: { id: number } }>(
    "/api/lists/:id",
    { schema: { params: idParams } },
    async (request, reply) => {
      const { rowCount } = await pool.query(
        "DELETE FROM lists WHERE id = $1 AND user_id = $2",
        [request.params.id, request.userId],
      );
      if (!rowCount) return reply.code(404).send({ message: "List not found" });
      return reply.code(204).send();
    },
  );

  app.post<{ Params: { id: number }; Body: { movieId: number } }>(
    "/api/lists/:id/movies",
    { schema: { params: idParams, body: addMovieBody } },
    async (request, reply) => {
      const { id } = request.params;
      if (!(await ownsList(id, request.userId))) {
        return reply.code(404).send({ message: "List not found" });
      }

      await pool.query(
        `INSERT INTO list_items (list_id, movie_id, position)
         SELECT $1, $2, COALESCE(MAX(position), 0) + 1
         FROM list_items
         WHERE list_id = $1`,
        [id, request.body.movieId],
      );
      return reply.code(204).send();
    },
  );

  app.delete<{ Params: { id: number; movieId: number } }>(
    "/api/lists/:id/movies/:movieId",
    { schema: { params: listMovieParams } },
    async (request, reply) => {
      const { id, movieId } = request.params;
      if (!(await ownsList(id, request.userId))) {
        return reply.code(404).send({ message: "List not found" });
      }

      await pool.query(
        "DELETE FROM list_items WHERE list_id = $1 AND movie_id = $2",
        [id, movieId],
      );
      return reply.code(204).send();
    },
  );
}