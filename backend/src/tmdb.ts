import { setTimeout as sleep } from "node:timers/promises";

const BASE_URL = "https://api.themoviedb.org/3";
const MAX_ATTEMPTS = 5;

export type TmdbMovie = {
  id: number;
  title: string;
  release_date: string;
  runtime: number | null;
  original_language: string;
  overview: string | null;
  poster_path: string | null;
  genres: { id: number; name: string }[];
  credits: {
    cast: {
      id: number;
      name: string;
      profile_path: string | null;
      character: string;
      order: number;
    }[];
    crew: {
      id: number;
      name: string;
      profile_path: string | null;
      job: string;
    }[];
  };
};

// Returns null when TMDB has no movie with this id
export async function fetchMovie(
  tmdbId: number,
  token: string,
): Promise<TmdbMovie | null> {
  // append_to_response returns details and credits in one request
  const url = `${BASE_URL}/movie/${tmdbId}?append_to_response=credits`;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15_000),
    }).catch((err: unknown) => {
      const reason = err instanceof Error ? (err.cause ?? err) : err;
      console.warn(`Movie ${tmdbId}: network problem (${String(reason)})`);
      return null;
    });

    if (response?.ok) {
      // A download cut off halfway counts as a failed attempt
      const movie: unknown = await response.json().catch(() => null);
      if (movie) return movie as TmdbMovie;
    }
    if (response?.status === 404) return null;
    if (response?.status === 401) {
      throw new Error("TMDB rejected the token. Check TMDB_ACCESS_TOKEN in .env");
    }

    // Rate limited or temporary failure: wait longer after each attempt
    const retryAfter = Number(response?.headers.get("retry-after"));
    await sleep((retryAfter || 2 ** attempt) * 1000);
  }

  throw new Error(`Movie ${tmdbId}: gave up after ${MAX_ATTEMPTS} attempts`);
}