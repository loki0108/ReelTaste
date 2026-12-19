# ReelTaste

A movie diary with recommendations that explain themselves and are measured offline.

> Work in progress. Features are listed here as they are finished.

## Tech stack

- **Backend:** Node.js, TypeScript, Fastify
- **Database:** PostgreSQL 16 with pgvector, plain SQL
- **Embeddings:** all-MiniLM-L6-v2, run locally with transformers.js
- **AI assistants:** MCP server with the official TypeScript SDK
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
npm run embed
npm run dev
```

The TMDB import makes about 9,700 requests. If it stops, run it again and it resumes.

`npm run embed` downloads the model once (about 90 MB, into `.cache/`) and takes a few minutes. It can be stopped and resumed too. Everything runs on your machine, with no API key.

Then open http://127.0.0.1:3000/health

## Vibe search

Each film's genres and overview are turned into a 384-number vector, and so is the search text. The closest films by cosine similarity are the results. "More like this" compares a film's own vector with the others.

The search compares all 9,742 films, with no index: a search takes about 16 ms once the model is loaded, so an approximate index would lose accuracy for no real gain.

Titles are left out on purpose. With them, films matched on title words alone: Fight Club led to Fist Fight, and "lonely robot falls in love" put In a Lonely Place above A.I. Artificial Intelligence. A title is only used for the 122 films with no genres or overview.

The model matches topics well, but it ignores "not" and "without", barely notices moods such as "slow-burn", and doesn't recognise film names in a search.

## Evaluation

How often do the top 10 recommendations contain films a user really liked?

| Method | Precision@10 | Recall@10 | Coverage | Users |
|---|---|---|---|---|
| Popularity | 0.1247 | 0.0951 | 0.7% | 603 |
| Collaborative filtering | 0.1852 | 0.1754 | 3.3% | 603 |
| Embeddings | 0.0041 | 0.0032 | 6.1% | 603 |
| Hybrid | 0.1866 | 0.1770 | 3.3% | 603 |

**The hybrid is not a meaningful win.** It found 1,125 hidden favourites against 1,117 for collaborative filtering, which is under 1% more: better for 8 users, worse for none and the same for 595. The app therefore keeps collaborative filtering, which can also explain each pick.

Embeddings alone do badly here. They know what a film is about, but not whether people like it, so they often pick obscure films that few MovieLens users have rated.

**Method.** For every MovieLens user with at least 5 films rated 4 stars or more, 20% of those films are hidden. Each method sees only the remaining ratings and recommends 10 films the user hasn't rated there. The split is fixed, so every run gives the same numbers, and app accounts are left out.

- **Precision@10:** the share of the 10 films that were hidden favourites. A user with 5 liked films has only one hidden, so their best possible score is 0.1.
- **Recall@10:** the share of a user's hidden favourites that were found.
- **Coverage:** the share of all 9,742 films recommended to at least one user.
- **Popularity:** the films with the most ratings of 4 stars or more.
- **Embeddings:** the films closest to the average vector of the user's liked films, where 5-star films count twice as much as 4-star ones.
- **Hybrid:** merges the top 100 of collaborative filtering and of embeddings by position (reciprocal rank fusion).

**Tuning.** Two settings were tuned on a separate validation split taken from the training data, never the test films above. The first is how strongly the similarity formula penalises popular films.

| Popularity penalty | Precision@10 | Recall@10 | Coverage | Users |
|---|---|---|---|---|
| 0.5 (plain cosine) | 0.1229 | 0.1543 | 1.7% | 599 |
| 0.6 | 0.1244 | 0.1579 | 2.1% | 599 |
| 0.7 | 0.1250 | 0.1628 | 2.6% | 599 |
| **0.8 (used)** | 0.1247 | 0.1593 | 3.1% | 599 |

The rule was to take the strongest penalty with precision within 5% of the best. Scores here can't be compared with the test table, because the split is different.

The second is how much the embeddings count in the hybrid. The weight with the best precision was used.

| Embedding weight | Precision@10 | Recall@10 | Coverage | Users |
|---|---|---|---|---|
| **0.1 (used)** | 0.1252 | 0.1597 | 3.2% | 599 |
| 0.25 | 0.1247 | 0.1594 | 3.3% | 599 |
| 0.5 | 0.0745 | 0.0987 | 6.5% | 599 |
| 0.75 | 0.0083 | 0.0146 | 7.1% | 599 |

To reproduce these tables, run these in `backend/`. Each takes a few minutes:

```sh
npm run evaluate
npm run evaluate -- --tune
```

## Use it from an AI assistant (MCP)

The MCP server lets an assistant use ReelTaste through four tools. It runs on your machine and talks over stdin and stdout.

| Tool | What it does |
|---|---|
| `search_by_vibe` | Finds films from a description |
| `director_filmography` | Lists a director's films with average ratings |
| `recommend_for_me` | Recommends films, with the reason for each |
| `log_watch` | Adds a viewing to your diary, with the same rules as the app |

If a title or name matches several films or directors, the tools return the options. `log_watch` saves nothing unless exactly one film matches.

**Try it with MCP Inspector on Windows**

1. Register in the app, then set `REELTASTE_USERNAME` in `.env` to that username. The server acts as this user, with no password, so only run it on your own machine.
2. Start the database: `docker compose up -d --wait`
3. In PowerShell, open the Inspector. It needs Node.js 24.22.1+ or 26.12.1+:

   ```powershell
   cd backend
   npx.cmd @modelcontextprotocol/inspector npm.cmd run --silent mcp
   ```

4. In the page that opens, turn on the switch next to `npm.cmd` to connect, then open **Tools**, pick one and press **Execute Tool**. `log_watch` writes to your real diary.

`--silent` matters: without it, npm prints a header to stdout, which is reserved for the protocol. Press Ctrl+C to stop.

## Project structure

| Folder | Contents |
|---|---|
| `backend/` | REST API, MCP server and import scripts |
| `db/` | SQL migrations and local data |
| `frontend/` | React app (coming later) |

## Credits

This product uses the TMDB API but is not endorsed or certified by TMDB.
Ratings data comes from [MovieLens](https://grouplens.org/datasets/movielens/) (GroupLens Research).