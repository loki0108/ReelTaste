import { config } from "../config.ts";
import { createPool } from "../db.ts";
import { recommendByEmbedding } from "../embeddings.ts";
import {
  evaluate,
  fuseRankings,
  type Method,
  popularity,
  TOP_N,
  withSplit,
} from "../evaluation.ts";
import { recommend } from "../recommender.ts";

// How far down each list the hybrid looks for films
const HYBRID_CANDIDATES = 100;

// The embeddings' share of the hybrid. Chosen with --tune
const EMBEDDING_WEIGHT = 0.1;

function collaborativeFiltering(
  popularityPenalty?: number,
  limit = TOP_N,
): Method {
  return async (client, userId) => {
    const movies = await recommend(client, userId, {
      limit,
      ratingsTable: "training_ratings",
      popularityPenalty,
    });
    return movies.map((movie) => movie.id);
  };
}

const embeddings: Method = (client, userId) =>
  recommendByEmbedding(client, userId, TOP_N);

function hybrid(embeddingWeight: number): Method {
  const likedByFans = collaborativeFiltering(undefined, HYBRID_CANDIDATES);
  return async (client, userId) =>
    fuseRankings(
      await likedByFans(client, userId),
      await recommendByEmbedding(client, userId, HYBRID_CANDIDATES),
      embeddingWeight,
    ).slice(0, TOP_N);
}

// To evaluate another method, add it here
const methods: Record<string, Method> = {
  Popularity: popularity,
  "Collaborative filtering": collaborativeFiltering(),
  Embeddings: embeddings,
  Hybrid: hybrid(EMBEDDING_WEIGHT),
};

// Settings to compare with --tune, on the validation split only
const candidates: Record<string, Method> = Object.fromEntries([
  ...[0.5, 0.6, 0.7, 0.8].map((penalty): [string, Method] => [
    `Popularity penalty ${penalty}`,
    collaborativeFiltering(penalty),
  ]),
  ...[0.1, 0.25, 0.5, 0.75].map((weight): [string, Method] => [
    `Hybrid, embedding weight ${weight}`,
    hybrid(weight),
  ]),
]);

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
