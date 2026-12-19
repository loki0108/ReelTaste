import type { FastifyInstance, FastifyReply } from "fastify";
import type { Pool } from "pg";
import { hashPassword, verifyPassword } from "../auth/password.ts";
import { SESSION_COOKIE } from "../auth/require-login.ts";
import {
  createSession,
  deleteSession,
  SESSION_DAYS,
} from "../auth/sessions.ts";
import { secureCookies } from "../config.ts";

type Credentials = { username: string; password: string };

const credentialsBody = {
  type: "object",
  required: ["username", "password"],
  additionalProperties: false,
  properties: {
    username: { type: "string", pattern: "^[A-Za-z0-9_]{3,30}$" },
    password: { type: "string", minLength: 8, maxLength: 128 },
  },
};

function setSessionCookie(reply: FastifyReply, token: string): void {
  reply.setCookie(SESSION_COOKIE, token, {
    path: "/",
    httpOnly: true, // JavaScript in the page can't read it
    sameSite: "lax", // other sites can't send it with their POST requests
    secure: secureCookies(),
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export function registerAuthRoutes(app: FastifyInstance, pool: Pool): void {
  // Compared against when the username is unknown, so that a login attempt
  // takes equally long and doesn't reveal which usernames exist
  const dummyHash = hashPassword("no such user");

  app.post<{ Body: Credentials }>(
    "/api/auth/register",
    { schema: { body: credentialsBody } },
    async (request, reply) => {
      const username = request.body.username.toLowerCase();
      const passwordHash = await hashPassword(request.body.password);

      const { rows } = await pool.query<{ id: number }>(
        `INSERT INTO users (username, password_hash)
         VALUES ($1, $2)
         ON CONFLICT DO NOTHING
         RETURNING id`,
        [username, passwordHash],
      );
      if (!rows[0]) {
        return reply.code(409).send({ message: "Username is already taken" });
      }

      setSessionCookie(reply, await createSession(pool, rows[0].id));
      return reply.code(201).send({ username });
    },
  );

  app.post<{ Body: Credentials }>(
    "/api/auth/login",
    { schema: { body: credentialsBody } },
    async (request, reply) => {
      const username = request.body.username.toLowerCase();
      const { rows } = await pool.query<{ id: number; password_hash: string }>(
        "SELECT id, password_hash FROM users WHERE username = $1",
        [username],
      );
      const user = rows[0];
      const valid = await verifyPassword(
        request.body.password,
        user?.password_hash ?? (await dummyHash),
      );

      if (!user || !valid) {
        return reply.code(401).send({ message: "Wrong username or password" });
      }

      setSessionCookie(reply, await createSession(pool, user.id));
      return { username };
    },
  );

  app.post("/api/auth/logout", async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE];
    if (token) await deleteSession(pool, token);
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return reply.code(204).send();
  });
}

export function registerAccountRoutes(app: FastifyInstance, pool: Pool): void {
  app.get("/api/auth/me", async (request) => {
    const { rows } = await pool.query(
      "SELECT username FROM users WHERE id = $1",
      [request.userId],
    );
    return rows[0];
  });
}