import type { PoolClient } from "pg";
import { config } from "../config.ts";
import { createPool } from "../db.ts";
import { fetchMovie, type TmdbMovie } from "../tmdb.ts";

// 20 requests at a time keeps us near TMDB's rate limit without hammering it
const BATCH_SIZE = 20;
const MAX_CAST = 15;

const ROLE_BY_JOB = new Map([
  ["Director", "director"],
  ["Screenplay", "writer"],
  ["Writer", "writer"],
  ["Story", "writer"],
  ["Director of Photography", "cinematographer"],
  ["Editor", "editor"],
  ["Original Music Composer", "composer"],
]);

type Credit = {
  personTmdbId: number;
  name: string;
  profilePath: string | null;
  role: string;
  character: string | null;
  order: number | null;
};

function collectCredits(movie: TmdbMovie): Credit[] {
  const credits = new Map<string, Credit>();

  // Someone credited twice in one role (e.g. Writer and Story) is kept once
  const add = (credit: Credit) => {
    const key = `${credit.personTmdbId}:${credit.role}`;
    if (!credits.has(key)) credits.set(key, credit);
  };

  for (const member of movie.credits.cast.slice(0, MAX_CAST)) {
    add({
      personTmdbId: member.id,
      name: member.name,
      profilePath: member.profile_path,
      role: "actor",
      character: member.character || null,
      order: member.order,
    });
  }

  for (const member of movie.credits.crew) {
    const role = ROLE_BY_JOB.get(member.job);
    if (!role) continue;
    add({
      personTmdbId: member.id,
      name: member.name,
      profilePath: member.profile_path,
      role,
      character: null,
      order: null,
    });
  }

  return [...credits.values()];
}

async function saveMovie(
  client: PoolClient,
  movieId: number,
  movie: TmdbMovie,
): Promise<void> {
  // COALESCE keeps the MovieLens year when TMDB has no release date
  await client.query(
    `UPDATE movies
     SET title = $2,
         release_year = COALESCE($3, release_year),
         runtime_minutes = $4,
         original_language = $5,
         overview = $6,
         poster_path = $7
     WHERE id = $1`,
    [
      movieId,
      movie.title,
      Number(movie.release_date?.slice(0, 4)) || null,
      movie.runtime || null,
      movie.original_language,
      movie.overview || null,
      movie.poster_path,
    ],
  );

  const credits = collectCredits(movie);
  const people = new Map(credits.map((c) => [c.personTmdbId, c]));

  await client.query(
    `INSERT INTO people (tmdb_id, name, profile_path)
     SELECT * FROM UNNEST($1::int[], $2::text[], $3::text[])
     ON CONFLICT DO NOTHING`,
    [
      [...people.keys()],
      [...people.values()].map((p) => p.name),
      [...people.values()].map((p) => p.profilePath),
    ],
  );

  await client.query(
    `INSERT INTO credits (movie_id, person_id, role, character_name, billing_order)
     SELECT $1, p.id, c.role, c.character_name, c.billing_order
     FROM UNNEST($2::int[], $3::text[], $4::text[], $5::int[])
       AS c (person_tmdb_id, role, character_name, billing_order)
     JOIN people p ON p.tmdb_id = c.person_tmdb_id
     ON CONFLICT DO NOTHING`,
    [
      movieId,
      credits.map((c) => c.personTmdbId),
      credits.map((c) => c.role),
      credits.map((c) => c.character),
      credits.map((c) => c.order),
    ],
  );

  const genreNames = movie.genres.map((g) => g.name);
  await client.query(
    `INSERT INTO genres (name)
     SELECT * FROM UNNEST($1::text[])
     ON CONFLICT DO NOTHING`,
    [genreNames],
  );
  await client.query(
    `INSERT INTO movie_genres (movie_id, genre_id)
     SELECT $1, id FROM genres WHERE name = ANY($2::text[])
     ON CONFLICT DO NOTHING`,
    [movieId, genreNames],
  );
}

const token = process.env.TMDB_ACCESS_TOKEN;
if (!token) throw new Error("TMDB_ACCESS_TOKEN is empty in .env");

const pool = createPool(config.databaseUrl);
const client = await pool.connect();

try {
  const { rows: pending } = await client.query<{ id: number; tmdb_id: number }>(
    `SELECT id, tmdb_id
     FROM movies
     WHERE tmdb_id IS NOT NULL AND tmdb_fetched_at IS NULL
     ORDER BY id`,
  );
  console.log(`Movies to fetch: ${pending.length}`);

  let done = 0;
  let notFound = 0;

  for (let start = 0; start < pending.length; start += BATCH_SIZE) {
    const batch = pending.slice(start, start + BATCH_SIZE);
    const results = await Promise.all(
      batch.map(async (row) => ({
        movieId: row.id,
        movie: await fetchMovie(row.tmdb_id, token),
      })),
    );

    // Each batch is saved as a whole, so stopping midway loses one batch at most
    await client.query("BEGIN");
    try {
      for (const { movieId, movie } of results) {
        if (movie) await saveMovie(client, movieId, movie);
        else notFound++;
      }
      await client.query(
        `UPDATE movies SET tmdb_fetched_at = CURRENT_TIMESTAMP
         WHERE id = ANY($1::int[])`,
        [batch.map((row) => row.id)],
      );
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    }

    done += batch.length;
    if (done % 500 === 0 || done === pending.length) {
      console.log(`${done} / ${pending.length}`);
    }
  }

  console.log(`Finished. Not found on TMDB: ${notFound}`);
} finally {
  client.release();
  await pool.end();
}