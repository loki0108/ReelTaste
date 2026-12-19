import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Embed } from "../embedder.ts";
import { moreLikeThis, searchByVibe } from "../embeddings.ts";
import { escapeLike, idParams, searchQuery } from "../schemas.ts";

const VIBE_RESULTS = 20;
const SIMILAR_FILMS = 5;

export function registerMovieRoutes(
  app: FastifyInstance,
  pool: Pool,
  embed: Embed,
): void {
  app.get<{ Querystring: { search: string } }>(
    "/api/movies",
    { schema: { querystring: searchQuery } },
    async (request) => {
      const term = escapeLike(request.query.search.trim().toLowerCase());

      // Titles that start with the term come first, then the most rated
      const { rows } = await pool.query(
        `SELECT m.id,
                m.title,
                m.release_year AS "releaseYear",
                m.poster_path AS "posterPath"
         FROM movies m
         LEFT JOIN ratings r ON r.movie_id = m.id
         WHERE LOWER(m.title) LIKE $1 ESCAPE '\\'
         GROUP BY m.id, m.title, m.release_year, m.poster_path
         ORDER BY CASE WHEN LOWER(m.title) LIKE $2 ESCAPE '\\' THEN 0 ELSE 1 END,
                  COUNT(r.user_id) DESC,
                  m.id
         LIMIT 20`,
        [`%${term}%`, `${term}%`],
      );
      return rows;
    },
  );

  app.get<{ Querystring: { search: string } }>(
    "/api/movies/vibe",
    { schema: { querystring: searchQuery } },
    (request) =>
      searchByVibe(pool, embed, request.query.search.trim(), VIBE_RESULTS),
  );

  app.get<{ Params: { id: number } }>(
    "/api/movies/:id/similar",
    { schema: { params: idParams } },
    (request) => moreLikeThis(pool, request.params.id, SIMILAR_FILMS),
  );

  app.get<{ Params: { id: number } }>(
    "/api/movies/:id",
    { schema: { params: idParams } },
    async (request, reply) => {
      const { id } = request.params;
      const { userId } = request;

      const [movie, genres, credits, diary] = await Promise.all([
        pool.query(
          `SELECT m.id,
                  m.title,
                  m.release_year AS "releaseYear",
                  m.runtime_minutes AS "runtimeMinutes",
                  m.overview,
                  m.poster_path AS "posterPath",
                  COUNT(r.rating) AS "ratingCount",
                  ROUND(AVG(r.rating), 2) AS "averageRating",
                  MAX(CASE WHEN r.user_id = $2 THEN r.rating END) AS "myRating"
           FROM movies m
           LEFT JOIN ratings r ON r.movie_id = m.id
           WHERE m.id = $1
           GROUP BY m.id, m.title, m.release_year, m.runtime_minutes,
                    m.overview, m.poster_path`,
          [id, userId],
        ),
        pool.query<{ name: string }>(
          `SELECT g.name
           FROM movie_genres mg
           JOIN genres g ON g.id = mg.genre_id
           WHERE mg.movie_id = $1
           ORDER BY g.name`,
          [id],
        ),
        pool.query<{ role: string }>(
          `SELECT p.id, p.name, c.role, c.character_name AS "characterName"
           FROM credits c
           JOIN people p ON p.id = c.person_id
           WHERE c.movie_id = $1 AND c.role IN ('director', 'actor')
           ORDER BY c.billing_order, p.name`,
          [id],
        ),
        pool.query(
          `SELECT id, watched_on AS "watchedOn", rating, review
           FROM diary_entries
           WHERE movie_id = $1 AND user_id = $2
           ORDER BY watched_on DESC, id DESC`,
          [id, userId],
        ),
      ]);

      if (!movie.rows[0]) {
        return reply.code(404).send({ message: "Movie not found" });
      }

      return {
        ...movie.rows[0],
        genres: genres.rows.map((g) => g.name),
        directors: credits.rows.filter((c) => c.role === "director"),
        cast: credits.rows.filter((c) => c.role === "actor"),
        diary: diary.rows,
      };
    },
  );
}