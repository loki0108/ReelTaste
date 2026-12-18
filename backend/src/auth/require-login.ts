import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { findSessionUser } from "./sessions.ts";

declare module "fastify" {
  interface FastifyRequest {
    userId: number;
  }
}

export const SESSION_COOKIE = "session";

// Every route on this app instance needs a valid session
export function requireLogin(app: FastifyInstance, pool: Pool): void {
  app.decorateRequest("userId", 0);

  app.addHook("onRequest", async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE];
    const userId = token ? await findSessionUser(pool, token) : null;
    if (!userId) {
      return reply.code(401).send({ message: "Please log in" });
    }
    request.userId = userId;
  });
}