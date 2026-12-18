import cookie from "@fastify/cookie";
import Fastify, { type FastifyError, type FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { requireLogin } from "./auth/require-login.ts";
import { registerAccountRoutes, registerAuthRoutes } from "./routes/auth.ts";

// Separate from server.ts so tests can use the app without opening a port
export function buildApp(pool: Pool, { logger = true } = {}): FastifyInstance {
  const app = Fastify({ logger });

  app.setErrorHandler<FastifyError>((err, request, reply) => {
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
  app.register(async (privateApp) => {
    requireLogin(privateApp, pool);
    registerAccountRoutes(privateApp, pool);
  });

  return app;
}