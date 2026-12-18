import Fastify, { type FastifyInstance } from "fastify";
import type { Pool } from "pg";

// Separate from server.ts so tests can use the app without opening a port
export function buildApp(pool: Pool): FastifyInstance {
  const app = Fastify({ logger: true });

  app.get("/health", async (request, reply) => {
    try {
      await pool.query("SELECT 1");
      return { status: "ok", database: "up" };
    } catch (err) {
      request.log.error(err);
      return reply.code(503).send({ status: "error", database: "down" });
    }
  });

  return app;
}