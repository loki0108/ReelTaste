# ReelTaste

[![CI](https://github.com/loki0108/ReelTaste/actions/workflows/ci.yml/badge.svg)](https://github.com/loki0108/ReelTaste/actions/workflows/ci.yml)

A film diary that recommends what to watch next, says why it picked each film, and measures how good its picks are. It runs on your own computer.

![Home page with recommended films, each with the film that led to it](docs/images/home.jpg)

| Film page | Director page | Vibe search |
|---|---|---|
| ![Film page for Inception](docs/images/movie.jpg) | ![Director page for Christopher Nolan](docs/images/director.jpg) | ![Films found for "heist that goes wrong"](docs/images/vibe.jpg) |

The account in these screenshots holds made-up sample ratings.

## Features

- **Diary:** log films with a date, a rating in half stars and a review. Rewatches keep their own entries.
- **Recommendations with a reason:** each pick names the film you liked that led to it.
- **Taste profile:** your strongest genres, directors and decades.
- **Vibe search:** describe a film in your own words. Each film page also suggests similar films.
- **Director pages:** how a director's ratings changed over time, their best decade and frequent collaborators.
- **Lists:** group films, such as a watchlist.
- **MCP server:** an AI assistant can search, get recommendations and log films for you. See [docs/mcp.md](docs/mcp.md).

## How it works

```mermaid
flowchart LR
  browser["Browser<br>React"] --> web["Web server<br>nginx, or Vite in development"]
  web -->|/api| api["REST API<br>Node.js, TypeScript, Fastify"]
  assistant["AI assistant"] -->|stdio| mcp["MCP server"]
  api --> core["Shared functions<br>diary, search, recommender"]
  mcp --> core
  core --> db[("PostgreSQL<br>+ pgvector")]
  core --> model["MiniLM model<br>runs locally"]
  movielens["MovieLens<br>ratings"] --> import["Import scripts"]
  tmdb["TMDB<br>film details"] --> import
  import --> db
  browser -.->|posters| images["TMDB images"]
```

Recommendations come from collaborative filtering: people who liked the same films as you also liked these. Vibe search turns text into vectors and finds the closest films.

## Results

How often do the top 10 recommendations contain films a person really liked? For each of 603 MovieLens users, some of their favourites were hidden, and each method tried to find them.

| Method | Precision@10 | Recall@10 | Films ever recommended |
|---|---|---|---|
| Popularity | 0.1247 | 0.0951 | 0.7% |
| **Collaborative filtering (used)** | 0.1852 | 0.1754 | 3.3% |
| Embeddings | 0.0041 | 0.0032 | 6.1% |
| Hybrid of the last two | 0.1866 | 0.1770 | 3.3% |

- **Collaborative filtering clearly beats popularity:** about 1.9 of its 10 picks are hidden favourites, against 1.2.
- **The hybrid is not a meaningful win.** It found 1,125 hidden favourites against 1,117, so the app keeps the simpler method, which can also explain its picks.
- **Embeddings alone do badly.** They know what a film is about, not whether people like it.
- **This is one small offline test** on ratings up to 2018. It doesn't show how real users of the app would react.

The method, the tuning and how to reproduce it are in [docs/evaluation.md](docs/evaluation.md).

## Run it

You need [Docker](https://docs.docker.com/get-docker/), Git and a free [TMDB API](https://developer.themoviedb.org/) read access token.

**1. Get the code and add your token**

```sh
git clone https://github.com/loki0108/ReelTaste.git
cd ReelTaste
cp .env.example .env
```

Open `.env` and paste the token after `TMDB_ACCESS_TOKEN=`.

**2. Download the ratings**

Download [ml-latest-small.zip](https://files.grouplens.org/datasets/movielens/ml-latest-small.zip) and extract it into `db/data/`, so that `db/data/ml-latest-small/ratings.csv` exists.

If your system rejects the site's certificate, use the [Internet Archive copy](https://web.archive.org/web/2024id_/https://files.grouplens.org/datasets/movielens/ml-latest-small.zip) and check that its SHA-256 is `696d65a3dfceac7c45750ad32df2c259311949efec81f0f144fdfb91ebc9e436`.

**3. Start the app and import the data**

```sh
docker compose --profile app up -d --build --wait
docker compose exec backend node dist/scripts/import-movielens.js
docker compose exec backend node dist/scripts/import-tmdb.js
docker compose exec backend node dist/scripts/embed.js
```

The last two can be stopped and run again to resume. The TMDB import makes about 9,700 requests. `embed.js` downloads the language model once (about 90 MB) and then takes a few minutes.

**4. Open http://localhost:8080**

Create an account and log a few films with 4 stars or more to get recommendations.

To stop the app and keep its data, run `docker compose --profile app down`. If a port is taken, change `WEB_PORT` or `DB_PORT` in `.env`.

## Development

You also need Node.js 24 or newer (CI uses 26). Start only the database, then the API:

```sh
docker compose up -d --wait
cd backend
npm install
npm run migrate
npm run dev
```

In a second terminal, start the frontend and open http://localhost:5173:

```sh
cd frontend
npm install
npm run dev
```

If the database is still empty, run `npm run import:movielens`, `npm run import:tmdb` and `npm run embed` in `backend/`.

Both folders have `npm run lint`, `npm run typecheck` and `npm run build`. `npm test` in `backend/` needs the database running and uses its own, `reeltaste_test`.

| Folder | Contents |
|---|---|
| `backend/` | REST API, MCP server and import scripts |
| `frontend/` | React app |
| `db/` | SQL migrations and local data |
| `docs/` | Evaluation, MCP guide and images |

## Key decisions

- **Plain SQL, no ORM.** Recommendations and director statistics are SQL queries over 100,000 ratings, so the database does the heavy work.
- **Popular films are held back.** Without a penalty, the same few hits are recommended to everyone. Its strength was tuned on separate data, never on the test films.
- **Titles are left out of the vectors.** With them, Fight Club led to Fist Fight.
- **No vector index.** Comparing all 9,742 films takes about 16 ms, so an approximate index would lose accuracy for no real gain.
- **The MCP server shares the API's code.** It logs a film only when exactly one matches, and otherwise returns the options.

## Known limitations

- **TMDB's terms restrict AI use.** Its [API terms](https://www.themoviedb.org/api-terms-of-use) don't allow TMDB content in machine learning or AI applications. Vibe search and the MCP server both use it, so ask TMDB for permission before relying on either. Recommendations only learn from MovieLens ratings.
- **Film details go stale.** They are imported once and nothing refreshes them, while TMDB allows keeping them for 6 months at most.
- **The catalogue stops in 2018,** with 9,742 films.
- **Vibe search misses "not" and moods.** "Not about war" finds war films, and "slow-burn" has little effect.
- **Made for one computer.** It is served over plain http to your own machine only. There is no password reset or limit on login attempts.
- **No automated tests for the frontend** beyond lint, type-check and build.

## Credits

<a href="https://www.themoviedb.org"><img src="frontend/src/tmdb.svg" alt="TMDB" width="166"></a>

This application uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB. Film details and posters come from TMDB.

Ratings come from [MovieLens](https://grouplens.org/datasets/movielens/) (ml-latest-small), for research and non-commercial use. GroupLens and the University of Minnesota don't endorse this project.

> F. Maxwell Harper and Joseph A. Konstan. 2015. The MovieLens Datasets: History and Context. ACM Transactions on Interactive Intelligent Systems (TiiS) 5, 4: 19:1–19:19. https://doi.org/10.1145/2827872

The language model is [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2).
