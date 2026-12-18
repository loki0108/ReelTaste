import { config } from "../config.ts";
import { createPool } from "../db.ts";
import { migrate } from "../migrations.ts";

const pool = createPool(config.databaseUrl);

try {
  const applied = await migrate(pool);
  for (const file of applied) console.log(`Applied ${file}`);
  console.log(
    applied.length === 0
      ? "Database is already up to date"
      : `Done: ${applied.length} migration(s) applied`,
  );
} finally {
  await pool.end();
}