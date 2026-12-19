import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { buildApp } from "../src/app.ts";
import { withTransaction } from "../src/db.ts";
import { recommend } from "../src/recommender.ts";
import { createTestDatabase, fakeEmbed, registerUser } from "./helpers.ts";

const pool = await createTestDatabase();
const app = buildApp(pool, fakeEmbed, { logger: false });

// Ids follow the insert order below
const LIKED = 1;
const SIMILAR = 2;
const BLOCKBUSTER = 3;
const RARE = 4;
const DISLIKED = 5;
const OTHER_LIKED = 6;
const OTHER_SIMILAR = 7;

let alice: Awaited<ReturnType<typeof registerUser>>;

type Pick = { id: number; because: { id: number } };

const picks = async (user: typeof alice) =>
  (await user("GET", "/api/recommendations")).json<Pick[]>();
const ids = (movies: { id: number }[]) => movies.map((movie) => movie.id);

async function log(user: typeof alice, movieId: number, rating?: number) {
  const response = await user("POST", "/api/diary", {
    movieId,
    watchedOn: "2026-12-10",
    rating,
  });
  assert.equal(response.statusCode, 201);
}

before(async () => {
  await pool.query(`
    INSERT INTO movies (title, release_year)
    VALUES ('Liked', 1994), ('Similar', 1995), ('Blockbuster', 1999),
           ('Rare', 2001), ('Disliked', 2002), ('Other Liked', 2011),
           ('Other Similar', 2012)
  `);
  await pool.query(`
    INSERT INTO users (movielens_id) SELECT * FROM GENERATE_SERIES(1, 40)
  `);

  // Viewers 1-10 like Liked and Similar, 11-20 the two Other films, and all 40
  // like Blockbuster. Only four of Liked's fans know Rare
  await pool.query(`
    INSERT INTO ratings (user_id, movie_id, rating)
    SELECT u.id, m.id, CASE WHEN m.id = 5 THEN 1 ELSE 5 END
    FROM users u CROSS JOIN movies m
    WHERE (m.id IN (1, 2, 5) AND u.movielens_id <= 10)
       OR m.id = 3
       OR (m.id = 4 AND u.movielens_id <= 4)
       OR (m.id IN (6, 7) AND u.movielens_id BETWEEN 11 AND 20)
  `);

  alice = await registerUser(app, "alice");
  await log(alice, LIKED, 5);
});

after(async () => {
  await app.close();
  await pool.end();
});

test("similar films beat popular ones; rare and disliked films stay out", async () => {
  const movies = await picks(alice);
  assert.deepEqual(ids(movies), [SIMILAR, BLOCKBUSTER]);
  assert.deepEqual(movies[0]?.because, { id: LIKED, title: "Liked", rating: 5 });
});

test("each pick names the liked film that led to it", async () => {
  const user = await registerUser(app, "two_tastes");
  await log(user, LIKED, 4);
  await log(user, OTHER_LIKED, 5);

  const reasons = new Map(
    (await picks(user)).map((movie) => [movie.id, movie.because.id]),
  );
  assert.equal(reasons.get(SIMILAR), LIKED);
  assert.equal(reasons.get(OTHER_SIMILAR), OTHER_LIKED);
});

test("logged films are never recommended, rated or not", async () => {
  const user = await registerUser(app, "logger");
  await log(user, LIKED, 5);
  await log(user, SIMILAR);
  await log(user, BLOCKBUSTER, 2);
  assert.deepEqual(await picks(user), []);
});

test("no picks or profile without ratings", async () => {
  const user = await registerUser(app, "newcomer");
  assert.deepEqual(await picks(user), []);
  assert.deepEqual((await user("GET", "/api/taste-profile")).json(), {
    genres: [],
    directors: [],
    decades: [],
  });
});

test("a training split is the only ratings source when one is given", async () => {
  await withTransaction(pool, async (client) => {
    const { rows } = await client.query<{ id: number }>(
      "SELECT id FROM users WHERE movielens_id = 1",
    );
    const userId = rows[0]!.id;
    const fromTraining = () =>
      recommend(client, userId, {
        limit: 10,
        ratingsTable: "training_ratings",
      });

    await client.query(
      `CREATE TEMPORARY TABLE training_ratings ON COMMIT DROP AS
       SELECT * FROM ratings WHERE NOT (user_id = ${userId} AND movie_id = ${SIMILAR})`,
    );
    assert.ok(!ids(await recommend(client, userId, { limit: 10 })).includes(SIMILAR));
    assert.equal((await fromTraining())[0]?.id, SIMILAR);

    // Other people's ratings must come from the split too
    await client.query(
      `DELETE FROM training_ratings WHERE user_id <> ${userId}`,
    );
    assert.deepEqual(await fromTraining(), []);
  });
});

test("taste profile: a few lucky films don't beat a consistent favourite", async () => {
  await pool.query(`
    INSERT INTO genres (name) VALUES ('Drama'), ('Comedy')
  `);
  await pool.query(`
    INSERT INTO movie_genres (movie_id, genre_id)
    VALUES (1, 1), (2, 1), (3, 1), (4, 2), (5, 2)
  `);
  await pool.query(`
    INSERT INTO people (tmdb_id, name) VALUES (1, 'Steady'), (2, 'Lucky'), (3, 'One Film')
  `);
  await pool.query(`
    INSERT INTO credits (movie_id, person_id, role)
    VALUES (1, 1, 'director'), (2, 1, 'director'), (3, 1, 'director'),
           (1, 2, 'director'), (4, 2, 'director'), (5, 3, 'director')
  `);

  const user = await registerUser(app, "critic");
  await log(user, LIKED, 5);
  await log(user, SIMILAR, 5);
  await log(user, BLOCKBUSTER, 4.5);
  await log(user, RARE, 5);
  await log(user, DISLIKED, 1);

  const profile = await user("GET", "/api/taste-profile");
  assert.deepEqual(profile.json(), {
    genres: [
      { id: 1, name: "Drama", filmCount: 3, averageRating: 4.83 },
      { id: 2, name: "Comedy", filmCount: 2, averageRating: 3 },
    ],
    directors: [
      { id: 1, name: "Steady", filmCount: 3, averageRating: 4.83 },
      { id: 2, name: "Lucky", filmCount: 2, averageRating: 5 },
    ],
    decades: [
      { id: 1990, name: "1990s", filmCount: 3, averageRating: 4.83 },
      { id: 2000, name: "2000s", filmCount: 2, averageRating: 3 },
    ],
  });
});
