import cookie from "@fastify/cookie";
import Fastify, { type FastifyError, type FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { requireLogin } from "./auth/require-login.ts";
import type { Embed } from "./embedder.ts";
import { registerAccountRoutes, registerAuthRoutes } from "./routes/auth.ts";
import { registerDiaryRoutes } from "./routes/diary.ts";
import { registerDirectorRoutes } from "./routes/directors.ts";
import { registerListRoutes } from "./routes/lists.ts";
import { registerMovieRoutes } from "./routes/movies.ts";
import { registerRecommendationRoutes } from "./routes/recommendations.ts";

// Standard SQL error codes
const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";

// Separate from server.ts so tests can use the app without opening a port
export function buildApp(
  pool: Pool,
  embed: Embed,
  { logger = true } = {},
): FastifyInstance {
  const app = Fastify({ logger });

  app.setErrorHandler<FastifyError>((err, request, reply) => {
    if (err.code === UNIQUE_VIOLATION) {
      return reply.code(409).send({ message: "Already exists" });
    }
    if (err.code === FOREIGN_KEY_VIOLATION) {
      return reply.code(404).send({ message: "Movie not found" });
    }
    if (err.statusCode && err.statusCode < 500) {
      return reply.code(err.statusCode).send({ message: err.message });
    }

    // Details go to the log, not to the client
    request.log.error(err);
    return reply.code(500).send({ message: "Something went wrong" });
  });

  app.get("/health", async (request, reply) => {
    try {
      await pool.query("SELECT 1");
      return { status: "ok", database: "up" };
    } catch (err) {
      request.log.error(err);
      return reply.code(503).send({ status: "error", database: "down" });
    }
  });

  app.register(cookie);
  registerAuthRoutes(app, pool);

  // Routes registered in here need a login; the ones above don't
  app.register((privateApp, _options, done) => {
    requireLogin(privateApp, pool);
    registerAccountRoutes(privateApp, pool);
    registerMovieRoutes(privateApp, pool, embed);
    registerDiaryRoutes(privateApp, pool);
    registerListRoutes(privateApp, pool);
    registerDirectorRoutes(privateApp, pool);
    registerRecommendationRoutes(privateApp, pool);
    done();
  });

  return app;
}