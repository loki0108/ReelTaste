import { config } from "../config.ts";
import { createPool } from "../db.ts";
import { embedLocally } from "../embedder.ts";
import { embedMovies } from "../embeddings.ts";

const pool = createPool(config.databaseUrl);

try {
  const total = await embedMovies(pool, embedLocally, {
    onBatch: (done) => console.log(`Embedded ${done}`),
  });
  console.log(`Finished: ${total} film(s) embedded`);
} finally {
  await pool.end();
}
