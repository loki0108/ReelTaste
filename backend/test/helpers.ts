import assert from "node:assert/strict";
import type { FastifyInstance, InjectOptions } from "fastify";
import type { Pool } from "pg";
import { config } from "../src/config.ts";
import { createPool } from "../src/db.ts";
import type { Embed } from "../src/embedder.ts";
import { migrate } from "../src/migrations.ts";

const TEST_DATABASE = "reeltaste_test";

// A fresh database for every test file, so tests never touch real data
export async function createTestDatabase(): Promise<Pool> {
  const admin = createPool(config.databaseUrl);
  await admin.query(`DROP DATABASE IF EXISTS ${TEST_DATABASE} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${TEST_DATABASE}`);
  await admin.end();

  const url = new URL(config.databaseUrl);
  url.pathname = `/${TEST_DATABASE}`;
  const pool = createPool(url.href);
  await migrate(pool);
  return pool;
}

const THEMES = ["space", "heist", "romance"];

// Stands in for the real model: one number per theme word, so texts that share
// a theme are close. The last number keeps a text without any from being zero
export const fakeEmbed: Embed = (texts) => {
  const embeddings = texts.map((text) => {
    const embedding = new Array<number>(384).fill(0);
    THEMES.forEach((theme, i) => {
      embedding[i] = text.toLowerCase().split(theme).length - 1;
    });
    embedding[383] = 0.1;
    return embedding;
  });
  return Promise.resolve(embeddings);
};

type Method = "GET" | "POST" | "DELETE";

// Registers a user and returns a function that sends requests as them
export async function registerUser(app: FastifyInstance, username: string) {
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/register",
    payload: { username, password: "correct-horse" },
  });
  assert.equal(response.statusCode, 201);
  const session = response.cookies[0]?.value ?? "";

  return (method: Method, url: string, payload?: InjectOptions["payload"]) =>
    app.inject({ method, url, payload, cookies: { session } });
}