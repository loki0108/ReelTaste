# ReelTaste

A movie diary with recommendations that explain themselves and are measured offline.

> Work in progress. Features are listed here as they are finished.

## Tech stack

- **Backend:** Node.js, TypeScript, Fastify
- **Database:** PostgreSQL 16 with pgvector, plain SQL
- **Infrastructure:** Docker Compose

## Run locally

Requires Node.js 24+, Docker and a free [TMDB API](https://developer.themoviedb.org/) read access token.

**1. Start the database**

```sh
cp .env.example .env    # then add your TMDB token
docker compose up -d --wait
```

**2. Download MovieLens**

Download [ml-latest-small.zip](https://files.grouplens.org/datasets/movielens/ml-latest-small.zip) and extract it into `db/data/`, so that `db/data/ml-latest-small/ratings.csv` exists.

If your system rejects the site's certificate, use the [Internet Archive copy](https://web.archive.org/web/2024id_/https://files.grouplens.org/datasets/movielens/ml-latest-small.zip) and check its SHA-256:

```text
696d65a3dfceac7c45750ad32df2c259311949efec81f0f144fdfb91ebc9e436
```

**3. Import the data and start the API**

```sh
cd backend
npm install
npm run migrate
npm run import:movielens
npm run import:tmdb
npm run dev
```

The TMDB import makes about 9,700 requests. If it stops, run it again and it resumes.

Then open http://127.0.0.1:3000/health

## Project structure

| Folder | Contents |
|---|---|
| `backend/` | REST API and import scripts |
| `db/` | SQL migrations and local data |
| `frontend/` | React app (coming later) |

## Credits

This product uses the TMDB API but is not endorsed or certified by TMDB.
Ratings data comes from [MovieLens](https://grouplens.org/datasets/movielens/) (GroupLens Research).