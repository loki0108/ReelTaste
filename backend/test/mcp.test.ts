import assert from "node:assert/strict";
import path from "node:path";
import { after, before, test } from "node:test";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { buildApp } from "../src/app.ts";
import { embedMovies } from "../src/embeddings.ts";
import { buildMcpServer, findUserId } from "../src/mcp.ts";
import { createTestDatabase, fakeEmbed, registerUser } from "./helpers.ts";

const pool = await createTestDatabase();
const app = buildApp(pool, fakeEmbed, { logger: false });
const client = new Client({ name: "tests", version: "1.0.0" });

// Ids follow the insert order below
const ORBIT = 1;
const EMMA_1996 = 2;
const EMMA_2020 = 3;
const ORBIT_TWO = 4;

const watchedOn = "2026-12-10";

type Film = { id: number };
type Director = { name: string; films: Film[] };
type DirectorOptions = { options: { id: number; exampleFilms: string[] }[] };
type Logged = { logged: boolean; movie: Film; options: Film[] };

let alice: Awaited<ReturnType<typeof registerUser>>;
let bob: typeof alice;

async function call(name: string, args: Record<string, unknown> = {}) {
  const { content, isError = false } = await client.callTool({
    name,
    arguments: args,
  });
  const [first] = content;
  assert.ok(first?.type === "text");
  return { text: first.text, isError };
}

async function callJson<T>(name: string, args?: Record<string, unknown>) {
  const { text, isError } = await call(name, args);
  assert.equal(isError, false, text);
  return JSON.parse(text) as T;
}

const diaryOf = async (user: typeof alice) =>
  (await user("GET", "/api/diary")).json<Film[]>();

const ids = (rows: Film[]) => rows.map((row) => row.id);

before(async () => {
  await pool.query(`
    INSERT INTO movies (title, release_year, overview)
    VALUES ('Orbit', 2000, 'Alone in space'),
           ('Emma', 1996, 'A romance'),
           ('Emma', 2020, 'Another romance'),
           ('Orbit Two', 2005, 'Back in space')
  `);
  await pool.query(`
    INSERT INTO people (tmdb_id, name)
    VALUES (1, 'Ann Lee'), (2, 'Ann Leeson'), (3, 'Sam Park'), (4, 'Sam Park')
  `);
  await pool.query(`
    INSERT INTO credits (movie_id, person_id, role)
    VALUES (1, 1, 'director'), (4, 1, 'director'), (2, 2, 'director'),
           (2, 3, 'director'), (3, 4, 'director')
  `);
  await embedMovies(pool, fakeEmbed);

  alice = await registerUser(app, "alice");
  bob = await registerUser(app, "bob");

  const server = buildMcpServer(
    pool,
    fakeEmbed,
    await findUserId(pool, "Alice"),
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  await client.connect(clientSide);
});

after(async () => {
  await client.close();
  await app.close();
  await pool.end();
});

test("search_by_vibe returns the closest films and respects the limit", async () => {
  const movies = await callJson<Film[]>("search_by_vibe", {
    description: "space",
    limit: 2,
  });
  assert.deepEqual(ids(movies), [ORBIT, ORBIT_TWO]);

  assert.ok((await call("search_by_vibe", { description: "  " })).isError);
  const tooMany = { description: "space", limit: 21 };
  assert.ok((await call("search_by_vibe", tooMany)).isError);
});

test("director_filmography prefers an exact name and lists the films", async () => {
  const director = await callJson<Director>("director_filmography", { name: "ann lee" });
  assert.equal(director.name, "Ann Lee");
  assert.deepEqual(ids(director.films), [ORBIT, ORBIT_TWO]);
});

test("director_filmography returns options for an ambiguous name", async () => {
  const partial = await callJson<DirectorOptions>("director_filmography", { name: "ann" });
  assert.deepEqual(ids(partial.options), [1, 2]);
  const namesakes = await callJson<DirectorOptions>("director_filmography", {
    name: "Sam Park",
  });
  assert.deepEqual(ids(namesakes.options).sort(), [3, 4]);
  assert.deepEqual(namesakes.options[0]?.exampleFilms, ["Emma"]);

  const chosen = await callJson<Director>("director_filmography", { directorId: 4 });
  assert.deepEqual(ids(chosen.films), [EMMA_2020]);

  assert.ok((await call("director_filmography", { name: "Nobody" })).isError);
  assert.ok((await call("director_filmography")).isError);
});

test("log_watch never guesses between films", async () => {
  const ambiguous = await callJson<Logged>("log_watch", { title: "Emma", watchedOn });
  assert.equal(ambiguous.logged, false);
  assert.deepEqual(ids(ambiguous.options), [EMMA_1996, EMMA_2020]);

  // Only part of a title, even though a single film contains it
  const partial = await callJson<Logged>("log_watch", { title: "Orbit T", watchedOn });
  assert.equal(partial.logged, false);
  assert.deepEqual(ids(partial.options), [ORBIT_TWO]);

  const wrongYear = await callJson<Logged>("log_watch", {
    title: "Orbit",
    year: 1999,
    watchedOn,
  });
  assert.equal(wrongYear.logged, false);

  const wrongId = await callJson<Logged>("log_watch", {
    title: "Orbit",
    movieId: EMMA_1996,
    watchedOn,
  });
  assert.equal(wrongId.logged, false);

  const unknown = await call("log_watch", { movieId: 999, watchedOn });
  assert.ok(unknown.isError);
  assert.deepEqual(await diaryOf(alice), []);
});

test("log_watch rejects what the diary API rejects", async () => {
  for (const bad of [
    { rating: 3.2 },
    { rating: 0 },
    { rating: 5.5 },
    { watchedOn: "2026-02-31" },
    { review: "x".repeat(2001) },
  ]) {
    const entry = { movieId: ORBIT, watchedOn, ...bad };
    assert.ok((await call("log_watch", entry)).isError, JSON.stringify(bad));
    assert.equal((await alice("POST", "/api/diary", entry)).statusCode, 400);
  }
  assert.ok((await call("log_watch", { movieId: ORBIT })).isError);
  assert.ok((await call("log_watch", { watchedOn })).isError);
  assert.deepEqual(await diaryOf(alice), []);
});

test("log_watch saves exactly what the diary API saves", async () => {
  // An older viewing logged later must not change the current rating
  const viewings = [
    { watchedOn, rating: 4.5, review: "  Great  " },
    { watchedOn: "2026-01-01", rating: 2 },
    { watchedOn: "2026-12-12", review: " " },
  ];
  for (const viewing of viewings) {
    const result = await callJson<Logged>("log_watch", { title: "orbit", ...viewing });
    assert.equal(result.logged, true);
    assert.equal(result.movie.id, ORBIT);
    await bob("POST", "/api/diary", { movieId: ORBIT, ...viewing });
  }

  const withoutIds = async (user: typeof alice) =>
    (await diaryOf(user)).map(({ id: _, ...entry }) => entry);
  assert.equal((await diaryOf(alice)).length, 3);
  assert.deepEqual(await withoutIds(alice), await withoutIds(bob));

  for (const user of [alice, bob]) {
    const response = await user("GET", `/api/movies/${ORBIT}`);
    assert.equal(response.json<{ myRating: number }>().myRating, 4.5);
  }
});

test("recommend_for_me uses this user's ratings and gives a reason", async () => {
  await pool.query("DELETE FROM diary_entries");
  await pool.query("DELETE FROM ratings");
  const empty = await callJson<{ message: string }>("recommend_for_me");
  assert.match(empty.message, /No recommendations yet/);

  // Five fans who like both films link them
  await pool.query(`
    INSERT INTO users (movielens_id) SELECT n FROM GENERATE_SERIES(1, 5) AS n
  `);
  await pool.query(`
    INSERT INTO ratings (user_id, movie_id, rating)
    SELECT u.id, m.id, 5
    FROM users u
    CROSS JOIN movies m
    WHERE u.movielens_id IS NOT NULL AND m.id IN (${ORBIT}, ${ORBIT_TWO})
  `);
  await callJson("log_watch", { movieId: ORBIT, watchedOn, rating: 5 });

  const movies = await callJson<(Film & { because: { title: string } })[]>("recommend_for_me", { limit: 5 });
  assert.deepEqual(ids(movies), [ORBIT_TWO]);
  assert.equal(movies[0]?.because.title, "Orbit");
});

test("the username must be set and exist", async () => {
  await assert.rejects(findUserId(pool, undefined), /Set REELTASTE_USERNAME/);
  await assert.rejects(findUserId(pool, "nobody"), /called "nobody"/);
});

test("the real process speaks MCP over stdio, or explains why it can't", async () => {
  const start = async (username: string) => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [path.join(import.meta.dirname, "../src/scripts/mcp.ts")],
      env: {
        DATABASE_URL: pool.options.connectionString!,
        REELTASTE_USERNAME: username,
      },
      stderr: "pipe",
    });
    let log = "";
    transport.stderr?.on("data", (chunk) => (log += chunk));
    const stdioClient = new Client({ name: "tests", version: "1.0.0" });
    const errors: Error[] = [];
    stdioClient.onerror = (err) => errors.push(err);
    try {
      await stdioClient.connect(transport);
      const { tools } = await stdioClient.listTools();
      return { tools: tools.map((tool) => tool.name), errors, log };
    } catch {
      return { tools: [], errors, log };
    } finally {
      await stdioClient.close();
    }
  };

  const { tools, errors } = await start("alice");
  assert.deepEqual(tools, [
    "search_by_vibe",
    "director_filmography",
    "recommend_for_me",
    "log_watch",
  ]);
  assert.deepEqual(errors, []);

  assert.match((await start("nobody")).log, /No ReelTaste user is called/);
});
