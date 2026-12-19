import type { Pool, PoolClient } from "pg";

export const TOP_N = 10;

// With fewer liked films there is too little left to learn from
const MIN_LIKED_FILMS = 5;
const HELD_OUT_SHARE = 0.2;

// The usual value; stops the first few places from deciding everything
const RANK_OFFSET = 60;

export type Split = "test" | "validation";

// Returns movie ids, best first. Must learn from training_ratings only
export type Method = (client: PoolClient, userId: number) => Promise<number[]>;

export type UserResult = { recommended: number[]; heldOut: number[] };

export type Metrics = {
  users: number;
  precision: number;
  recall: number;
  coverage: number;
};

// Moves 20% of each user's liked films from training_ratings to held_out
async function holdOut(client: PoolClient, split: Split): Promise<void> {
  await client.query("DELETE FROM held_out");

  // Sorting by a hash is random but repeatable. It uses MovieLens ids because
  // ours depend on the import order
  await client.query(
    `INSERT INTO held_out (user_id, movie_id)
     SELECT user_id, movie_id
     FROM (
       SELECT t.user_id,
              t.movie_id,
              COUNT(*) OVER (PARTITION BY t.user_id) AS liked_films,
              ROW_NUMBER() OVER (
                PARTITION BY t.user_id
                ORDER BY MD5($1 || '-' || u.movielens_id || '-' || m.movielens_id),
                         m.movielens_id
              ) AS position
       FROM training_ratings t
       JOIN users u ON u.id = t.user_id
       JOIN movies m ON m.id = t.movie_id
       WHERE t.rating >= 4
     ) shuffled
     WHERE liked_films >= $2 AND position <= ROUND(liked_films * CAST($3 AS NUMERIC))`,
    [split, MIN_LIKED_FILMS, HELD_OUT_SHARE],
  );
  await client.query(
    `DELETE FROM training_ratings
     WHERE EXISTS (
       SELECT 1 FROM held_out h
       WHERE h.user_id = training_ratings.user_id
         AND h.movie_id = training_ratings.movie_id
     )`,
  );
}

// Gives work a connection with the split ready in temporary tables
export async function withSplit<T>(
  pool: Pool,
  split: Split,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TEMPORARY TABLE training_ratings (
        user_id  INTEGER NOT NULL,
        movie_id INTEGER NOT NULL,
        rating   NUMERIC(2, 1) NOT NULL,
        PRIMARY KEY (user_id, movie_id)
      )
    `);
    await client.query(`
      CREATE TEMPORARY TABLE held_out (
        user_id  INTEGER NOT NULL,
        movie_id INTEGER NOT NULL,
        PRIMARY KEY (user_id, movie_id)
      )
    `);

    // From here on the database itself refuses changes to the real tables;
    // temporary tables can still be filled
    await client.query(
      "SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY",
    );

    // App accounts stay out, so logging a film never changes the results
    await client.query(`
      INSERT INTO training_ratings (user_id, movie_id, rating)
      SELECT r.user_id, r.movie_id, r.rating
      FROM ratings r
      JOIN users u ON u.id = r.user_id
      WHERE u.movielens_id IS NOT NULL
    `);

    await holdOut(client, "test");
    // Comes out of what is left, so tuning never sees the test films
    if (split === "validation") await holdOut(client, "validation");

    return await work(client);
  } finally {
    // Closes the connection, which drops its tables and read-only setting
    client.release(true);
  }
}

// Baseline: the films most people like, skipping what the user already knows
export const popularity: Method = async (client, userId) => {
  const { rows } = await client.query<{ movie_id: number }>(
    `SELECT t.movie_id
     FROM training_ratings t
     WHERE t.rating >= 4
       AND NOT EXISTS (
         SELECT 1 FROM training_ratings seen
         WHERE seen.user_id = $1 AND seen.movie_id = t.movie_id
       )
     GROUP BY t.movie_id
     ORDER BY COUNT(*) DESC, t.movie_id
     LIMIT $2`,
    [userId, TOP_N],
  );
  return rows.map((row) => row.movie_id);
};

// Merges two ranked lists by position, because their scores are on different
// scales (reciprocal rank fusion). The weight is the second list's share
export function fuseRankings(
  first: number[],
  second: number[],
  secondWeight: number,
): number[] {
  const scores = new Map<number, number>();
  const add = (ids: number[], weight: number) =>
    ids.forEach((id, index) => {
      const points = weight / (RANK_OFFSET + index + 1);
      scores.set(id, (scores.get(id) ?? 0) + points);
    });
  add(first, 1 - secondWeight);
  add(second, secondWeight);

  return [...scores]
    .sort(([idA, a], [idB, b]) => b - a || idA - idB)
    .map(([id]) => id);
}

// Precision always divides by TOP_N, so returning fewer films never helps
export function calculateMetrics(
  results: UserResult[],
  catalogueSize: number,
): Metrics {
  let precision = 0;
  let recall = 0;
  const everRecommended = new Set<number>();

  for (const { recommended, heldOut } of results) {
    const hits = recommended.filter((id) => heldOut.includes(id)).length;
    precision += hits / TOP_N;
    recall += hits / heldOut.length;
    for (const id of recommended) everRecommended.add(id);
  }

  return {
    users: results.length,
    precision: precision / results.length,
    recall: recall / results.length,
    coverage: everRecommended.size / catalogueSize,
  };
}

export async function evaluate(
  client: PoolClient,
  method: Method,
): Promise<Metrics> {
  const { rows: users } = await client.query<{
    id: number;
    heldOut: number[];
    training: number[];
  }>(
    `SELECT h.user_id AS id,
            ARRAY_AGG(h.movie_id) AS "heldOut",
            ARRAY(
              SELECT t.movie_id FROM training_ratings t
              WHERE t.user_id = h.user_id
            ) AS training
     FROM held_out h
     GROUP BY h.user_id
     ORDER BY h.user_id`,
  );
  const { rows: catalogue } = await client.query<{ size: number }>(
    "SELECT COUNT(*) AS size FROM movies",
  );

  const results: UserResult[] = [];
  for (const { id, heldOut, training } of users) {
    const recommended = await method(client, id);

    // Every method must play by the same rules, or the comparison is worthless
    const seen = new Set(training);
    if (
      recommended.length > TOP_N ||
      new Set(recommended).size < recommended.length ||
      recommended.some((movieId) => seen.has(movieId))
    ) {
      throw new Error(`Invalid recommendations for user ${id}`);
    }
    results.push({ recommended, heldOut });
  }
  return calculateMetrics(results, catalogue[0]!.size);
}
