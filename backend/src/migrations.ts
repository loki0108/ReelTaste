import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Pool } from "pg";
import { withTransaction } from "./db.ts";

const migrationsDir = path.join(import.meta.dirname, "../../db/migrations");

// Runs the migrations this database hasn't seen yet and returns their names
export async function migrate(pool: Pool): Promise<string[]> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename   VARCHAR(255) PRIMARY KEY,
      applied_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const { rows } = await pool.query<{ filename: string }>(
    "SELECT filename FROM schema_migrations",
  );
  const applied = new Set(rows.map((row) => row.filename));

  const pending = (await readdir(migrationsDir))
    .filter((file) => file.endsWith(".sql") && !applied.has(file))
    .sort();

  for (const file of pending) {
    const sql = await readFile(path.join(migrationsDir, file), "utf8");

    // One transaction per file: a failed migration leaves nothing half-applied
    await withTransaction(pool, async (client) => {
      await client.query(sql);
      await client.query(
        "INSERT INTO schema_migrations (filename) VALUES ($1)",
        [file],
      );
    }).catch((err: unknown) => {
      throw new Error(`Migration ${file} failed`, { cause: err });
    });
  }

  return pending;
}