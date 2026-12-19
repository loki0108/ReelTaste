export type MovieSummary = {
  id: number;
  title: string;
  releaseYear: number | null;
  posterPath: string | null;
};

export type DiaryEntry = {
  id: number;
  watchedOn: string;
  rating: number | null;
  review: string | null;
};

export type DiaryMovieEntry = DiaryEntry & {
  movieId: number;
  title: string;
  releaseYear: number | null;
  posterPath: string | null;
};

export type Person = { id: number; name: string };

export type MovieDetails = MovieSummary & {
  runtimeMinutes: number | null;
  overview: string | null;
  ratingCount: number;
  averageRating: number | null;
  myRating: number | null;
  genres: string[];
  directors: Person[];
  cast: (Person & { characterName: string | null })[];
  diary: DiaryEntry[];
};

export type DirectorSummary = Person & { filmCount: number };

export type DirectorFilm = MovieSummary & {
  ratingCount: number;
  averageRating: number | null;
  trend: number | null;
};

export type DirectorDetails = Person & {
  films: DirectorFilm[];
  decades: {
    decade: number;
    filmCount: number;
    averageRating: number | null;
  }[];
  bestDecade: number | null;
  collaborators: (Person & { role: string; filmCount: number })[];
};

export type ListSummary = {
  id: number;
  name: string;
  description: string | null;
  movieCount: number;
};

export type ListDetails = {
  id: number;
  name: string;
  description: string | null;
  movies: MovieSummary[];
};

export type Recommendation = MovieSummary & {
  because: { id: number; title: string; rating: number };
};

export type Trait = {
  id: number;
  name: string;
  filmCount: number;
  averageRating: number;
};

export type TasteProfile = {
  genres: Trait[];
  directors: Trait[];
  decades: Trait[];
};
