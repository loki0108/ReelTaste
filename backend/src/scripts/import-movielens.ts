import { readFile } from "node:fs/promises";
import path from "node:path";
import { parse } from "csv-parse/sync";
import { config } from "../config.ts";
import { createPool } from "../db.ts";

const dataDir = path.join(
  import.meta.dirname,
  "../../../db/data/ml-latest-small",
);

type MovieRow = { movieId: string; title: string };
type LinkRow = { movieId: string; tmdbId: string };
type RatingRow = {
  userId: string;
  movieId: string;
  rating: string;
  timestamp: string;
};

async function readCsv<T>(file: string): Promise<T[]> {
  const text = await readFile(path.join(dataDir, file), "utf8");
  return parse(text, { columns: true, skip_empty_lines: true }) as T[];
}

// "Arrival (2016)" -> title "Arrival", year 2016
function splitTitle(raw: string): { title: string; year: number | null } {
  const match = /^(.*)\s\((\d{4})\)\s*$/.exec(raw);
  if (!match?.[1]) return { title: raw.trim(), year: null };
  return { title: match[1].trim(), year: Number(match[2]) };
}

const movieRows = await readCsv<MovieRow>("movies.csv");
const linkRows = await readCsv<LinkRow>("links.csv");
const ratingRows = await readCsv<RatingRow>("ratings.csv");

// tmdb_id is unique, so only the first movie to claim an id keeps it
const tmdbIds = new Map<string, number>();
const claimed = new Set<number>();
for (const link of linkRows) {
  const tmdbId = Number(link.tmdbId);
  if (!tmdbId || claimed.has(tmdbId)) continue;
  claimed.add(tmdbId);
  tmdbIds.set(link.movieId, tmdbId);
}

const movies = movieRows.map((row) => ({
  movielensId: Number(row.movieId),
  tmdbId: tmdbIds.get(row.movieId) ?? null,
  ...splitTitle(row.title),
}));
const userIds = [...new Set(ratingRows.map((row) => Number(row.userId)))];

const pool = createPool(config.databaseUrl);
const client = await pool.connect();

try {
  await client.query("BEGIN");

  // UNNEST turns arrays into rows: one query instead of thousands
  const insertedMovies = await client.query(
    `INSERT INTO movies (movielens_id, tmdb_id, title, release_year)
     SELECT * FROM UNNEST($1::int[], $2::int[], $3::text[], $4::int[])
     ON CONFLICT DO NOTHING`,
    [
      movies.map((m) => m.movielensId),
      movies.map((m) => m.tmdbId),
      movies.map((m) => m.title),
      movies.map((m) => m.year),
    ],
  );

  const insertedUsers = await client.query(
    `INSERT INTO users (movielens_id)
     SELECT * FROM UNNEST($1::int[])
     ON CONFLICT DO NOTHING`,
    [userIds],
  );

  // The CSV uses MovieLens ids, so join to find our own ids
  const insertedRatings = await client.query(
    `INSERT INTO ratings (user_id, movie_id, rating, rated_at)
     SELECT u.id, m.id, r.rating, TO_TIMESTAMP(r.rated_at)
     FROM UNNEST($1::int[], $2::int[], $3::numeric[], $4::bigint[])
       AS r (user_movielens_id, movie_movielens_id, rating, rated_at)
     JOIN users u ON u.movielens_id = r.user_movielens_id
     JOIN movies m ON m.movielens_id = r.movie_movielens_id
     ON CONFLICT DO NOTHING`,
    [
      ratingRows.map((r) => r.userId),
      ratingRows.map((r) => r.movieId),
      ratingRows.map((r) => r.rating),
      ratingRows.map((r) => r.timestamp),
    ],
  );

  await client.query("COMMIT");
  console.log(`Movies added:  ${insertedMovies.rowCount}`);
  console.log(`Users added:   ${insertedUsers.rowCount}`);
  console.log(`Ratings added: ${insertedRatings.rowCount}`);
} catch (err) {
  await client.query("ROLLBACK");
  throw err;
} finally {
  client.release();
  await pool.end();
}