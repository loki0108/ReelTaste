import {
  type CallToolResult,
  fromJsonSchema,
  McpServer,
} from "@modelcontextprotocol/server";
import type { Pool } from "pg";
import { logViewing, type NewEntry, newEntryBody } from "./diary.ts";
import { getDirector, searchDirectors } from "./directors.ts";
import type { Embed } from "./embedder.ts";
import { searchByVibe } from "./embeddings.ts";
import { matchMovies, searchMovies } from "./movies.ts";
import { recommend } from "./recommender.ts";
import { idSchema, searchQuery } from "./schemas.ts";

const DEFAULT_LIMIT = 10;

// Text with at least one character that is not a space
const textSchema = { ...searchQuery.properties.search, pattern: "\\S" };

const limitSchema = {
  type: "integer",
  minimum: 1,
  maximum: 20,
  description: `How many films to return. Default: ${DEFAULT_LIMIT}`,
};

const vibeInput = fromJsonSchema<{ description: string; limit?: number }>({
  type: "object",
  required: ["description"],
  additionalProperties: false,
  properties: {
    description: {
      ...textSchema,
      description: 'Plot or topic, such as "heist that goes wrong"',
    },
    limit: limitSchema,
  },
});

const directorInput = fromJsonSchema<{ name?: string; directorId?: number }>({
  type: "object",
  minProperties: 1,
  maxProperties: 1,
  additionalProperties: false,
  properties: {
    name: { ...textSchema, description: "All or part of the director's name" },
    directorId: {
      ...idSchema,
      description: "Id from an earlier result, instead of a name",
    },
  },
});

const recommendInput = fromJsonSchema<{ limit?: number }>({
  type: "object",
  additionalProperties: false,
  properties: { limit: limitSchema },
});

type LogInput = Omit<NewEntry, "movieId"> & {
  movieId?: number;
  title?: string;
  year?: number;
};

// The diary's own rules, except that a title can replace the film's id
const { movieId, watchedOn, rating, review } = newEntryBody.properties;
const logInput = fromJsonSchema<LogInput>({
  ...newEntryBody,
  required: ["watchedOn"],
  anyOf: [{ required: ["movieId"] }, { required: ["title"] }],
  properties: {
    title: { ...textSchema, description: "The film's full title" },
    year: { type: "integer", description: "Release year, to narrow the title" },
    movieId: { ...movieId, description: "The film's id, if known" },
    watchedOn: {
      ...watchedOn,
      description: "Day it was watched, as YYYY-MM-DD. Ask if you don't know",
    },
    rating: {
      ...rating,
      description: "Stars from 0.5 to 5, in half steps. Never invent one",
    },
    review: { ...review, description: "The user's own words" },
  },
});

function answer(data: unknown): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}

function failure(message: string): CallToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

// Details go to the log, not to the client, as in the API
async function guard(
  work: () => Promise<CallToolResult>,
): Promise<CallToolResult> {
  try {
    return await work();
  } catch (err) {
    console.error(err);
    return failure("Something went wrong. The server log has the details.");
  }
}

// Assistants have no use for poster paths
const withoutPoster = <T extends { posterPath: unknown }>({
  posterPath: _,
  ...rest
}: T) => rest;

export async function findUserId(
  pool: Pool,
  username: string | undefined,
): Promise<number> {
  if (!username) {
    throw new Error("Set REELTASTE_USERNAME in .env to your ReelTaste username");
  }
  const { rows } = await pool.query<{ id: number }>(
    "SELECT id FROM users WHERE username = $1",
    [username.toLowerCase()],
  );
  if (!rows[0]) {
    throw new Error(
      `No ReelTaste user is called "${username}". Register in the app first, or fix REELTASTE_USERNAME in .env`,
    );
  }
  return rows[0].id;
}

export function buildMcpServer(
  pool: Pool,
  embed: Embed,
  userId: number,
): McpServer {
  const server = new McpServer({ name: "reeltaste", version: "0.1.0" });

  server.registerTool(
    "search_by_vibe",
    {
      description:
        "Find films by what they are about, from a free description. It ignores words like 'not' and doesn't look up titles.",
      inputSchema: vibeInput,
      annotations: { readOnlyHint: true },
    },
    ({ description, limit = DEFAULT_LIMIT }) =>
      guard(async () => {
        const movies = await searchByVibe(
          pool,
          embed,
          description.trim(),
          limit,
        );
        return movies.length > 0
          ? answer(movies.map(withoutPoster))
          : failure("No films are ready to search. Run npm run embed first.");
      }),
  );

  server.registerTool(
    "director_filmography",
    {
      description:
        "List a director's films in release order, with average ratings and their best decade. If the name matches several directors, it returns them: ask the user which one, then call again with directorId.",
      inputSchema: directorInput,
      annotations: { readOnlyHint: true },
    },
    ({ name, directorId }) =>
      guard(async () => {
        let id = directorId;

        if (name !== undefined) {
          const found = await searchDirectors(pool, name);
          const exact = found.filter(
            (d) => d.name.toLowerCase() === name.trim().toLowerCase(),
          );
          const matches = exact.length > 0 ? exact : found;
          if (matches.length > 1) {
            return answer({
              message: "Several directors match. Choose one by directorId.",
              options: await Promise.all(
                matches.map(async (match) => ({
                  ...match,
                  // Namesakes can only be told apart by their films
                  exampleFilms: (await getDirector(pool, match.id))?.films
                    .slice(0, 3)
                    .map((film) => film.title),
                })),
              ),
            });
          }
          id = matches[0]?.id;
        }

        const director = id === undefined ? null : await getDirector(pool, id);
        if (!director) return failure("Director not found");

        return answer({
          id: director.id,
          name: director.name,
          bestDecade: director.bestDecade,
          films: director.films.map(withoutPoster),
        });
      }),
  );

  server.registerTool(
    "recommend_for_me",
    {
      description:
        "Recommend films the user hasn't logged, based on their own ratings. 'because' is the film they liked that led to each pick.",
      inputSchema: recommendInput,
      annotations: { readOnlyHint: true },
    },
    ({ limit = DEFAULT_LIMIT }) =>
      guard(async () => {
        const movies = await recommend(pool, userId, { limit });
        return movies.length > 0
          ? answer(movies.map(withoutPoster))
          : answer({
              message:
                "No recommendations yet. Log a few films with 4 stars or more first.",
            });
      }),
  );

  server.registerTool(
    "log_watch",
    {
      description:
        "Add a viewing to the user's diary, with an optional rating and review. Each call adds a new entry. If the title isn't exactly one film, nothing is logged and it returns options: ask the user which one, then call again with movieId.",
      inputSchema: logInput,
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    ({ movieId, title, year, ...viewing }) =>
      guard(async () => {
        // An id sent with a title must agree with it, so a mixed-up id is
        // caught instead of logged
        const matches = await matchMovies(pool, { id: movieId, title, year });
        const [movie] = matches;

        if (!movie || matches.length > 1) {
          const options =
            matches.length > 0 || title === undefined
              ? matches
              : (await searchMovies(pool, title)).map(withoutPoster);
          if (options.length === 0) {
            return failure("Nothing was logged: film not found.");
          }
          return answer({
            logged: false,
            message:
              "Nothing was logged: no single film matches. Ask the user which one they mean, then call again with its movieId.",
            options,
          });
        }

        const entry = await logViewing(pool, userId, {
          ...viewing,
          movieId: movie.id,
        });
        return answer({ logged: true, movie, entry });
      }),
  );

  return server;
}
