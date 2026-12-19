import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { getDirector, searchDirectors } from "../directors.ts";
import { idParams, searchQuery } from "../schemas.ts";

export function registerDirectorRoutes(app: FastifyInstance, pool: Pool): void {
  app.get<{ Querystring: { search: string } }>(
    "/api/directors",
    { schema: { querystring: searchQuery } },
    (request) => searchDirectors(pool, request.query.search),
  );

  app.get<{ Params: { id: number } }>(
    "/api/directors/:id",
    { schema: { params: idParams } },
    async (request, reply) => {
      const director = await getDirector(pool, request.params.id);
      if (!director) {
        return reply.code(404).send({ message: "Director not found" });
      }
      return director;
    },
  );
}
