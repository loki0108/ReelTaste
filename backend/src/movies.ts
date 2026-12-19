import type { Pool } from "pg";
import { escapeLike } from "./schemas.ts";

type FoundMovie = {
  id: number;
  title: string;
  releaseYear: number | null;
  posterPath: string | null;
};

export async function searchMovies(
  pool: Pool,
  search: string,
): Promise<FoundMovie[]> {
  const term = escapeLike(search.trim().toLowerCase());

  // Titles that start with the term come first, then the most rated
  const { rows } = await pool.query<FoundMovie>(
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
}

export type MovieMatch = {
  id: number;
  title: string;
  releaseYear: number | null;
  directors: string | null;
};

// Films that match everything given. Unlike a search, the title must be the
// whole title. Directors tell apart films with the same title and year
export async function matchMovies(
  pool: Pool,
  { id, title, year }: { id?: number; title?: string; year?: number },
): Promise<MovieMatch[]> {
  const { rows } = await pool.query<MovieMatch>(
    `SELECT m.id,
            m.title,
            m.release_year AS "releaseYear",
            STRING_AGG(p.name, ', ' ORDER BY p.name) AS directors
     FROM movies m
     LEFT JOIN credits c ON c.movie_id = m.id AND c.role = 'director'
     LEFT JOIN people p ON p.id = c.person_id
     WHERE (CAST($1 AS INTEGER) IS NULL OR m.id = $1)
       AND (CAST($2 AS TEXT) IS NULL OR LOWER(m.title) = LOWER($2))
       AND (CAST($3 AS INTEGER) IS NULL OR m.release_year = $3)
     GROUP BY m.id, m.title, m.release_year
     ORDER BY m.release_year, m.id`,
    [id ?? null, title?.trim() ?? null, year ?? null],
  );
  return rows;
}
