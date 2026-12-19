import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { buildApp } from "../src/app.ts";
import { secureCookies } from "../src/config.ts";
import { createTestDatabase, fakeEmbed, registerUser } from "./helpers.ts";

const pool = await createTestDatabase();
const app = buildApp(pool, fakeEmbed, { logger: false });

let alice: Awaited<ReturnType<typeof registerUser>>;
let bob: typeof alice;

before(async () => {
  await pool.query(`
    INSERT INTO movies (title, release_year)
    VALUES ('First', 1994), ('Second', 1999), ('Third', 2004), ('100% Wolf', 2020)
  `);
  await pool.query(`
    INSERT INTO people (tmdb_id, name)
    VALUES (1, 'Dana Director'), (2, 'Cory Composer'), (3, 'One-Time Actor')
  `);
  await pool.query(`
    INSERT INTO credits (movie_id, person_id, role)
    VALUES (1, 1, 'director'), (2, 1, 'director'), (3, 1, 'director'),
           (1, 2, 'composer'), (2, 2, 'composer'), (3, 3, 'actor')
  `);

  // Ten viewers rate the 1990s films 4 and 5; only one rates the 2004 film
  await pool.query(`
    INSERT INTO users (movielens_id) SELECT * FROM GENERATE_SERIES(1, 10)
  `);
  await pool.query(`
    INSERT INTO ratings (user_id, movie_id, rating)
    SELECT u.id, m.id, CASE WHEN m.id = 1 THEN 4 ELSE 5 END
    FROM users u CROSS JOIN movies m
    WHERE m.id IN (1, 2) OR (m.id = 3 AND u.movielens_id = 1)
  `);

  alice = await registerUser(app, "alice");
  bob = await registerUser(app, "bob");
});

after(async () => {
  await app.close();
  await pool.end();
});

test("private routes reject requests without a session", async () => {
  const response = await app.inject({ url: "/api/diary" });
  assert.equal(response.statusCode, 401);
});

test("login rejects a wrong password", async () => {
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { username: "alice", password: "wrong-password" },
  });
  assert.equal(response.statusCode, 401);
});

test("production cookies are Secure unless turned off on purpose", () => {
  assert.equal(secureCookies({ NODE_ENV: "production" }), true);
  assert.equal(
    secureCookies({ NODE_ENV: "production", COOKIE_SECURE: "false" }),
    false,
  );
  assert.equal(secureCookies({}), false);
});

test("logout ends the session", async () => {
  const carol = await registerUser(app, "carol");
  assert.equal((await carol("GET", "/api/auth/me")).statusCode, 200);
  await carol("POST", "/api/auth/logout");
  assert.equal((await carol("GET", "/api/auth/me")).statusCode, 401);
});

test("search treats % as text, not as a wildcard", async () => {
  const response = await alice("GET", "/api/movies?search=%25");
  assert.deepEqual(
    response.json<{ title: string }[]>().map((movie) => movie.title),
    ["100% Wolf"],
  );
});

test("current rating follows the latest rated viewing", async () => {
  const myRating = async () =>
    (await alice("GET", "/api/movies/4")).json<{ myRating: number }>()
      .myRating;

  const latest = await alice("POST", "/api/diary", {
    movieId: 4,
    watchedOn: "2026-12-10",
    rating: 4.5,
  });
  assert.equal(latest.statusCode, 201);

  // An older viewing logged later must not win
  await alice("POST", "/api/diary", {
    movieId: 4,
    watchedOn: "2026-01-01",
    rating: 2,
  });
  assert.equal(await myRating(), 4.5);

  await alice("DELETE", `/api/diary/${latest.json<{ id: number }>().id}`);
  assert.equal(await myRating(), 2);
});

test("diary rejects invalid ratings and dates", async () => {
  const entry = { movieId: 1, watchedOn: "2026-12-10" };
  const badRating = await alice("POST", "/api/diary", { ...entry, rating: 3.2 });
  const badDate = await alice("POST", "/api/diary", {
    ...entry,
    watchedOn: "2026-02-31",
  });
  assert.equal(badRating.statusCode, 400);
  assert.equal(badDate.statusCode, 400);
});

test("users can't see or delete each other's data", async () => {
  const entry = await alice("POST", "/api/diary", {
    movieId: 4,
    watchedOn: "2026-12-11",
  });
  const list = await alice("POST", "/api/lists", { name: "Private" });

  assert.deepEqual((await bob("GET", "/api/diary")).json(), []);
  const attempts = await Promise.all([
    bob("DELETE", `/api/diary/${entry.json<{ id: number }>().id}`),
    bob("GET", `/api/lists/${list.json<{ id: number }>().id}`),
    bob("DELETE", `/api/lists/${list.json<{ id: number }>().id}`),
  ]);
  assert.deepEqual(
    attempts.map((response) => response.statusCode),
    [404, 404, 404],
  );
});

test("lists keep the order movies were added in, without duplicates", async () => {
  const created = await bob("POST", "/api/lists", { name: "Favourites" });
  const { id } = created.json<{ id: number }>();
  const url = `/api/lists/${id}/movies`;

  await bob("POST", url, { movieId: 3 });
  await bob("POST", url, { movieId: 1 });
  assert.equal((await bob("POST", url, { movieId: 1 })).statusCode, 409);

  const list = await bob("GET", `/api/lists/${id}`);
  const { movies } = list.json<{ movies: { id: number }[] }>();
  assert.deepEqual(
    movies.map((movie) => movie.id),
    [3, 1],
  );
});

test("director stats: trend, best decade and collaborators", async () => {
  const response = await alice("GET", "/api/directors/1");
  const director = response.json<{
    films: { trend: number }[];
    bestDecade: number;
    collaborators: unknown[];
  }>();

  // Averages are 4, 5, 5, so the running averages are 4, 4.5, 4.67
  assert.deepEqual(
    director.films.map((film) => film.trend),
    [4, 4.5, 4.67],
  );

  // The 2000s average 5 but have a single rating, so the 1990s win
  assert.equal(director.bestDecade, 1990);

  assert.deepEqual(director.collaborators, [
    { id: 2, name: "Cory Composer", role: "composer", filmCount: 2 },
  ]);
});

test("an actor who never directed has no director page", async () => {
  const response = await alice("GET", "/api/directors/3");
  assert.equal(response.statusCode, 404);
});