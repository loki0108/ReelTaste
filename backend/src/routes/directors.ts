import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { escapeLike, idParams, searchQuery } from "../schemas.ts";

// A decade with only a few ratings shouldn't win "best decade" by luck
const MIN_DECADE_RATINGS = 10;

export function registerDirectorRoutes(app: FastifyInstance, pool: Pool): void {
  app.get<{ Querystring: { search: string } }>(
    "/api/directors",
    { schema: { querystring: searchQuery } },
    async (request) => {
      const term = escapeLike(request.query.search.trim().toLowerCase());
      const { rows } = await pool.query(
        `SELECT p.id, p.name, COUNT(*) AS "filmCount"
         FROM people p
         JOIN credits c ON c.person_id = p.id AND c.role = 'director'
         WHERE LOWER(p.name) LIKE $1 ESCAPE '\\'
         GROUP BY p.id, p.name
         ORDER BY COUNT(*) DESC, p.name
         LIMIT 10`,
        [`%${term}%`],
      );
      return rows;
    },
  );

  app.get<{ Params: { id: number } }>(
    "/api/directors/:id",
    { schema: { params: idParams } },
    async (request, reply) => {
      const { id } = request.params;

      const [person, films, decades, collaborators] = await Promise.all([
        pool.query(
          `SELECT id, name, profile_path AS "profilePath"
           FROM people
           WHERE id = $1`,
          [id],
        ),

        // trend = average of this film and the two before it
        pool.query(
          `WITH films AS (
             SELECT m.id,
                    m.title,
                    m.release_year,
                    m.poster_path,
                    COUNT(r.rating) AS rating_count,
                    AVG(r.rating) AS average
             FROM credits c
             JOIN movies m ON m.id = c.movie_id
             LEFT JOIN ratings r ON r.movie_id = m.id
             WHERE c.person_id = $1 AND c.role = 'director'
             GROUP BY m.id, m.title, m.release_year, m.poster_path
           )
           SELECT id,
                  title,
                  release_year AS "releaseYear",
                  poster_path AS "posterPath",
                  rating_count AS "ratingCount",
                  ROUND(average, 2) AS "averageRating",
                  ROUND(AVG(average) OVER (
                    ORDER BY release_year, id
                    ROWS BETWEEN 2 PRECEDING AND CURRENT ROW
                  ), 2) AS trend
           FROM films
           ORDER BY release_year, id`,
          [id],
        ),

        // Integer division drops the last digit: 1994 / 10 * 10 = 1990
        pool.query<{ decade: number; isBest: boolean }>(
          `WITH decades AS (
             SELECT m.release_year / 10 * 10 AS decade,
                    COUNT(DISTINCT m.id) AS film_count,
                    COUNT(r.rating) AS rating_count,
                    AVG(r.rating) AS average
             FROM credits c
             JOIN movies m ON m.id = c.movie_id
             LEFT JOIN ratings r ON r.movie_id = m.id
             WHERE c.person_id = $1
               AND c.role = 'director'
               AND m.release_year IS NOT NULL
             GROUP BY m.release_year / 10 * 10
           )
           SELECT decade,
                  film_count AS "filmCount",
                  rating_count AS "ratingCount",
                  ROUND(average, 2) AS "averageRating",
                  rating_count >= $2 AND RANK() OVER (
                    ORDER BY CASE WHEN rating_count >= $2 THEN average END
                    DESC NULLS LAST
                  ) = 1 AS "isBest"
           FROM decades
           ORDER BY decade`,
          [id, MIN_DECADE_RATINGS],
        ),

        // Joining credits to itself finds everyone who shared a film
        pool.query(
          `SELECT p.id, p.name, other.role, COUNT(*) AS "filmCount"
           FROM credits directed
           JOIN credits other ON other.movie_id = directed.movie_id
                             AND other.person_id <> directed.person_id
           JOIN people p ON p.id = other.person_id
           WHERE directed.person_id = $1
             AND directed.role = 'director'
             AND other.role <> 'director'
           GROUP BY p.id, p.name, other.role
           HAVING COUNT(*) >= 2
           ORDER BY COUNT(*) DESC, p.name
           LIMIT 10`,
          [id],
        ),
      ]);

      if (!person.rows[0] || films.rows.length === 0) {
        return reply.code(404).send({ message: "Director not found" });
      }

      return {
        ...person.rows[0],
        films: films.rows,
        decades: decades.rows,
        bestDecade: decades.rows.find((d) => d.isBest)?.decade ?? null,
        collaborators: collaborators.rows,
      };
    },
  );
}   