import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { buildApp } from "../src/app.ts";
import type { Embed } from "../src/embedder.ts";
import {
  embedMovies,
  movieText,
  recommendByEmbedding,
} from "../src/embeddings.ts";
import { withSplit } from "../src/evaluation.ts";
import { createTestDatabase, fakeEmbed, registerUser } from "./helpers.ts";

const pool = await createTestDatabase();
const app = buildApp(pool, fakeEmbed, { logger: false });

// Ids follow the insert order below
const SPACE = 1;
const SPACE_ROMANCE = 2;
const HEIST = 3;
const ROMANCE = 4;
const MORE_SPACE = 5;
const WAITING_FOR_TMDB = 6;

let alice: Awaited<ReturnType<typeof registerUser>>;

const ids = (movies: { id: number }[]) => movies.map((movie) => movie.id);

before(async () => {
  await pool.query(`
    INSERT INTO movies (title, overview, tmdb_id)
    VALUES ('Orbit', 'Alone in space', NULL),
           ('Starlight', 'A romance in space', NULL),
           ('The Vault', 'One last heist', NULL),
           ('Paris', NULL, NULL),
           ('Rocket', 'Lost in space', NULL),
           ('Unknown', NULL, 999)
  `);
  await pool.query("INSERT INTO genres (name) VALUES ('Romance')");
  await pool.query(
    `INSERT INTO movie_genres (movie_id, genre_id) VALUES (${ROMANCE}, 1)`,
  );
  alice = await registerUser(app, "alice");
});

after(async () => {
  await app.close();
  await pool.end();
});

test("a film's text is its genres and overview, or else its title", () => {
  const film = { id: 1, title: "Heat", genres: "Action, Crime" };
  assert.equal(
    movieText({ ...film, overview: "A heist." }),
    "Action, Crime. A heist.",
  );
  assert.equal(movieText({ ...film, overview: null }), "Action, Crime");
  assert.equal(movieText({ ...film, genres: null, overview: null }), "Heat");
});

test("searches are empty before any film is embedded", async () => {
  const vibe = await alice("GET", "/api/movies/vibe?search=space");
  assert.deepEqual(vibe.json(), []);
  const similar = await alice("GET", `/api/movies/${SPACE}/similar`);
  assert.deepEqual(similar.json(), []);
});

test("embedding works in batches and resumes after a failure", async () => {
  const embedded: string[] = [];
  let batches = 0;
  const failsOnSecondBatch: Embed = async (texts) => {
    if (++batches === 2) throw new Error("Stopped");
    embedded.push(...texts);
    return fakeEmbed(texts);
  };
  const run = () => embedMovies(pool, failsOnSecondBatch, { batchSize: 2 });

  await assert.rejects(run(), /Stopped/);
  assert.equal(embedded.length, 2);

  // Only the other three are left, and each film is embedded once
  assert.equal(await run(), 3);
  assert.equal(new Set(embedded).size, 5);
  assert.equal(embedded.length, 5);
  assert.equal(await run(), 0);

  const { rows } = await pool.query<{ id: number }>(
    "SELECT id FROM movies WHERE embedding IS NULL",
  );
  assert.deepEqual(ids(rows), [WAITING_FOR_TMDB]);
});

test("vibe search returns the closest films first", async () => {
  const response = await alice("GET", "/api/movies/vibe?search=space%20romance");
  assert.equal(response.statusCode, 200);
  const movies = response.json<{ id: number }[]>();
  assert.equal(movies[0]?.id, SPACE_ROMANCE);
  assert.equal(movies.at(-1)?.id, HEIST);
  assert.equal(movies.length, 5);
  assert.deepEqual(Object.keys(movies[0] ?? {}), [
    "id",
    "title",
    "releaseYear",
    "posterPath",
  ]);
});

test("vibe search needs a description and a login", async () => {
  const empty = await alice("GET", "/api/movies/vibe?search=");
  assert.equal(empty.statusCode, 400);
  const anonymous = await app.inject({ url: "/api/movies/vibe?search=space" });
  assert.equal(anonymous.statusCode, 401);
});

test("more like this leaves out the film itself", async () => {
  const response = await alice("GET", `/api/movies/${SPACE}/similar`);
  const similar = ids(response.json());
  assert.deepEqual(similar.slice(0, 2), [MORE_SPACE, SPACE_ROMANCE]);
  assert.ok(!similar.includes(SPACE));
});

test("embedding picks follow liked training films and skip rated ones", async () => {
  // Likes space, dislikes heists. With under 5 liked films none are held out
  await pool.query("INSERT INTO users (movielens_id) VALUES (1)");
  await pool.query(`
    INSERT INTO ratings (user_id, movie_id, rating)
    SELECT id, ${SPACE}, 5 FROM users WHERE movielens_id = 1
    UNION ALL
    SELECT id, ${HEIST}, 1 FROM users WHERE movielens_id = 1
  `);
  const { rows } = await pool.query<{ id: number }>(
    "SELECT id FROM users WHERE movielens_id = 1",
  );

  await withSplit(pool, "test", async (client) => {
    assert.deepEqual(await recommendByEmbedding(client, rows[0]!.id, 10), [
      MORE_SPACE,
      SPACE_ROMANCE,
      ROMANCE,
    ]);
    assert.deepEqual(await recommendByEmbedding(client, 999, 10), []);
  });
});
