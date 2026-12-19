import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { PoolClient } from "pg";
import {
  calculateMetrics,
  evaluate,
  fuseRankings,
  popularity,
  type Split,
  withSplit,
} from "../src/evaluation.ts";
import { createTestDatabase } from "./helpers.ts";

const pool = await createTestDatabase();

type Row = { user_id: number; movie_id: number };

const rowsOf = async (client: PoolClient, table: string) =>
  (
    await client.query<Row>(
      `SELECT user_id, movie_id FROM ${table} ORDER BY user_id, movie_id`,
    )
  ).rows;

const readSplit = (split: Split) =>
  withSplit(pool, split, async (client) => ({
    heldOut: await rowsOf(client, "held_out"),
    training: await rowsOf(client, "training_ratings"),
  }));

const keys = (rows: Row[]) => rows.map((r) => `${r.user_id}-${r.movie_id}`);

// User 1 likes 10 films and dislikes 2, user 2 likes 5, user 3 only 4.
// User 4 is an app account that likes everything
before(async () => {
  await pool.query(`
    INSERT INTO movies (title, movielens_id)
    SELECT 'Film ' || n, n * 100 FROM GENERATE_SERIES(1, 12) AS n
  `);
  await pool.query(`
    INSERT INTO users (movielens_id) SELECT * FROM GENERATE_SERIES(1, 3)
  `);
  await pool.query(
    "INSERT INTO users (username, password_hash) VALUES ('app_user', 'x')",
  );
  await pool.query(`
    INSERT INTO ratings (user_id, movie_id, rating)
    SELECT u.id, m.id, CASE WHEN u.id = 1 AND m.id > 10 THEN 2 ELSE 4.5 END
    FROM users u CROSS JOIN movies m
    WHERE u.id IN (1, 4)
       OR (u.id = 2 AND m.id <= 5)
       OR (u.id = 3 AND m.id <= 4)
  `);
});

after(() => pool.end());

test("metrics match an example worked out by hand", () => {
  const metrics = calculateMetrics(
    [
      // 2 hits: precision 2/10, recall 2/3
      { recommended: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], heldOut: [1, 2, 99] },
      // No hits: 0 and 0
      { recommended: [1, 20], heldOut: [30] },
      // 1 hit: precision 1/10 even with one film returned, recall 1/1
      { recommended: [5], heldOut: [5] },
    ],
    44,
  );

  assert.equal(metrics.users, 3);
  assert.ok(Math.abs(metrics.precision - 0.3 / 3) < 1e-9);
  assert.ok(Math.abs(metrics.recall - (2 / 3 + 1) / 3) < 1e-9);
  // Films 1-10 and 20: 11 of 44
  assert.equal(metrics.coverage, 0.25);
});

test("fused rankings match an example worked out by hand", () => {
  // Equal weights: 2 is in both lists and wins, then 1 (first) beats 3 (second)
  assert.deepEqual(fuseRankings([1, 2], [2, 3], 0.5), [2, 1, 3]);
  // A weight of 0 or 1 puts that list's own order first
  assert.deepEqual(fuseRankings([1, 2], [2, 3], 0), [1, 2, 3]);
  assert.deepEqual(fuseRankings([1, 2], [2, 3], 1), [2, 3, 1]);
});

test("holds out 20% of liked films, from users with at least five", async () => {
  const { heldOut, training } = await readSplit("test");

  assert.deepEqual(
    heldOut.map((row) => row.user_id),
    [1, 1, 2],
  );
  assert.ok(heldOut.every((row) => row.movie_id <= 10));

  // Everything else is training data, except the app account
  assert.equal(training.length, 12 + 5 + 4 - 3);
  assert.ok(training.every((row) => row.user_id !== 4));
  const trained = new Set(keys(training));
  assert.ok(keys(heldOut).every((key) => !trained.has(key)));
});

test("the split is the same on every run", async () => {
  assert.deepEqual(await readSplit("test"), await readSplit("test"));
});

test("the validation split never contains test films", async () => {
  const testKeys = new Set(keys((await readSplit("test")).heldOut));
  const { heldOut, training } = await readSplit("validation");

  assert.ok(heldOut.length > 0);
  assert.ok(keys([...heldOut, ...training]).every((key) => !testKeys.has(key)));
});

test("real ratings can't be changed during an evaluation", async () => {
  await assert.rejects(
    withSplit(pool, "test", (client) => client.query("DELETE FROM ratings")),
    /read-only transaction/,
  );
  const { rows } = await pool.query<{ total: number }>(
    "SELECT COUNT(*) AS total FROM ratings",
  );
  assert.equal(rows[0]?.total, 33);
});

test("popularity skips films the user already rated", async () => {
  await withSplit(pool, "test", async (client) => {
    const known = (await rowsOf(client, "training_ratings"))
      .filter((row) => row.user_id === 2)
      .map((row) => row.movie_id);
    const recommended = await popularity(client, 2);
    assert.ok(recommended.length > 0);
    assert.ok(recommended.every((id) => !known.includes(id)));

    assert.equal((await evaluate(client, popularity)).users, 2);
  });
});

test("a method that recommends training films is rejected", async () => {
  await withSplit(pool, "test", async (client) => {
    const cheating = async (c: PoolClient, userId: number) =>
      (await rowsOf(c, "training_ratings"))
        .filter((row) => row.user_id === userId)
        .map((row) => row.movie_id)
        .slice(0, 1);
    await assert.rejects(evaluate(client, cheating), /Invalid recommendations/);
  });
});
