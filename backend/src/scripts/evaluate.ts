import { config } from "../config.ts";
import { createPool } from "../db.ts";
import {
  evaluate,
  type Method,
  popularity,
  TOP_N,
  withSplit,
} from "../evaluation.ts";
import { recommend } from "../recommender.ts";

function collaborativeFiltering(popularityPenalty?: number): Method {
  return async (client, userId) => {
    const movies = await recommend(client, userId, {
      limit: TOP_N,
      ratingsTable: "training_ratings",
      popularityPenalty,
    });
    return movies.map((movie) => movie.id);
  };
}

// To evaluate another method, add it here
const methods: Record<string, Method> = {
  Popularity: popularity,
  "Collaborative filtering": collaborativeFiltering(),
};

// Settings to compare with --tune, on the validation split only
const candidates: Record<string, Method> = Object.fromEntries(
  [0.5, 0.6, 0.7, 0.8].map((penalty) => [
    `Popularity penalty ${penalty}`,
    collaborativeFiltering(penalty),
  ]),
);

const tuning = process.argv.includes("--tune");
const split = tuning ? "validation" : "test";
const percent = (share: number) => `${(share * 100).toFixed(1)}%`;

const pool = createPool(config.databaseUrl);

try {
  await withSplit(pool, split, async (client) => {
    console.log(`Results on the ${split} split\n`);
    console.log(
      `| Method | Precision@${TOP_N} | Recall@${TOP_N} | Coverage | Users |`,
    );
    console.log("|---|---|---|---|---|");

    for (const [name, method] of Object.entries(
      tuning ? candidates : methods,
    )) {
      const { precision, recall, coverage, users } = await evaluate(
        client,
        method,
      );
      console.log(
        `| ${name} | ${precision.toFixed(4)} | ${recall.toFixed(4)} | ${percent(coverage)} | ${users} |`,
      );
    }
  });
} finally {
  await pool.end();
}
