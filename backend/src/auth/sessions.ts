import { createHash, randomBytes } from "node:crypto";
import type { Pool } from "pg";

export const SESSION_DAYS = 30;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(
  pool: Pool,
  userId: number,
): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);

  await pool.query("DELETE FROM sessions WHERE expires_at < CURRENT_TIMESTAMP");
  await pool.query(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)",
    [hashToken(token), userId, expiresAt],
  );
  return token;
}

export async function findSessionUser(
  pool: Pool,
  token: string,
): Promise<number | null> {
  const { rows } = await pool.query<{ user_id: number }>(
    `SELECT user_id
     FROM sessions
     WHERE token_hash = $1 AND expires_at > CURRENT_TIMESTAMP`,
    [hashToken(token)],
  );
  return rows[0]?.user_id ?? null;
}

export async function deleteSession(pool: Pool, token: string): Promise<void> {
  await pool.query("DELETE FROM sessions WHERE token_hash = $1", [
    hashToken(token),
  ]);
}