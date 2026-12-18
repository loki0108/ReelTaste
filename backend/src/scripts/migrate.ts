import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { config } from "../config.ts";
import { createPool } from "../db.ts";

const migrationsDir = path.join(import.meta.dirname, "../../../db/migrations");

const pool = createPool(config.databaseUrl);
const client = await pool.connect();

try {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename   VARCHAR(255) PRIMARY KEY,
      applied_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const result = await client.query<{ filename: string }>(
    "SELECT filename FROM schema_migrations",
  );
  const applied = new Set(result.rows.map((row) => row.filename));

  const files = (await readdir(migrationsDir))
    .filter((file) => file.endsWith(".sql"))
    .sort();
  const pending = files.filter((file) => !applied.has(file));

  for (const file of pending) {
    const sql = await readFile(path.join(migrationsDir, file), "utf8");

    // One transaction per file: a failed migration leaves nothing half-applied
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query(
        "INSERT INTO schema_migrations (filename) VALUES ($1)",
        [file],
      );
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw new Error(`Migration ${file} failed`, { cause: err });
    }
    console.log(`Applied ${file}`);
  }

  console.log(
    pending.length === 0
      ? "Database is already up to date"
      : `Done: ${pending.length} migration(s) applied`,
  );
} finally {
  client.release();
  await pool.end();
}