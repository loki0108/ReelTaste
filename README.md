# ReelTaste

A movie diary with recommendations that explain themselves and are measured offline.

> Work in progress. Features are listed here as they are finished.

## Tech stack

- **Backend:** Node.js, TypeScript, Fastify
- **Database:** PostgreSQL 16 with pgvector, plain SQL
- **Infrastructure:** Docker Compose

## Run locally

Requires Node.js 24+ and Docker.

```sh
cp .env.example .env
docker compose up -d --wait
cd backend
npm install
npm run migrate
npm run dev
```

Then open http://127.0.0.1:3000/health

## Project structure

| Folder | Contents |
|---|---|
| `backend/` | REST API and scripts |
| `db/` | SQL migrations |
| `frontend/` | React app (coming later) |

## Credits

This product uses the TMDB API but is not endorsed or certified by TMDB.
Ratings data comes from [MovieLens](https://grouplens.org/datasets/movielens/) (GroupLens Research).