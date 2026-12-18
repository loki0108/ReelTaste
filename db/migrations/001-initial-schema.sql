CREATE TABLE movies (
    id                INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    movielens_id      INTEGER UNIQUE,
    tmdb_id           INTEGER UNIQUE,
    title             TEXT NOT NULL,
    release_year      SMALLINT,
    runtime_minutes   SMALLINT,
    original_language VARCHAR(10),
    overview          TEXT,
    poster_path       TEXT
);

CREATE TABLE people (
    id           INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tmdb_id      INTEGER NOT NULL UNIQUE,
    name         TEXT NOT NULL,
    profile_path TEXT
);

CREATE TABLE credits (
    movie_id       INTEGER NOT NULL REFERENCES movies (id) ON DELETE CASCADE,
    person_id      INTEGER NOT NULL REFERENCES people (id) ON DELETE CASCADE,
    role           VARCHAR(20) NOT NULL,
    character_name TEXT,
    billing_order  SMALLINT,
    PRIMARY KEY (movie_id, person_id, role),
    CHECK (role IN ('director', 'writer', 'cinematographer', 'editor', 'composer', 'actor'))
);

CREATE TABLE genres (
    id   INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE
);

CREATE TABLE movie_genres (
    movie_id INTEGER NOT NULL REFERENCES movies (id) ON DELETE CASCADE,
    genre_id INTEGER NOT NULL REFERENCES genres (id) ON DELETE CASCADE,
    PRIMARY KEY (movie_id, genre_id)
);

-- App users have a username; imported MovieLens users are anonymous
CREATE TABLE users (
    id           INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username     VARCHAR(50) UNIQUE,
    movielens_id INTEGER UNIQUE,
    created_at   TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (username IS NOT NULL OR movielens_id IS NOT NULL)
);

-- Current opinion: one rating per user and movie, read by the recommender
CREATE TABLE ratings (
    user_id  INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    movie_id INTEGER NOT NULL REFERENCES movies (id) ON DELETE CASCADE,
    rating   NUMERIC(2, 1) NOT NULL,
    rated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, movie_id),
    CHECK (rating BETWEEN 0.5 AND 5 AND rating * 2 = FLOOR(rating * 2))
);

-- History: one row per viewing, so rewatches keep their own rating and review
CREATE TABLE diary_entries (
    id         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    movie_id   INTEGER NOT NULL REFERENCES movies (id) ON DELETE CASCADE,
    watched_on DATE NOT NULL,
    rating     NUMERIC(2, 1),
    review     VARCHAR(2000),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (rating BETWEEN 0.5 AND 5 AND rating * 2 = FLOOR(rating * 2))
);

CREATE TABLE lists (
    id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id     INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name        VARCHAR(100) NOT NULL,
    description VARCHAR(500),
    created_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, name)
);

CREATE TABLE list_items (
    list_id  INTEGER NOT NULL REFERENCES lists (id) ON DELETE CASCADE,
    movie_id INTEGER NOT NULL REFERENCES movies (id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    PRIMARY KEY (list_id, movie_id)
);

-- Primary keys already index their first column; these cover the other direction
CREATE INDEX credits_person_id_idx ON credits (person_id);
CREATE INDEX movie_genres_genre_id_idx ON movie_genres (genre_id);
CREATE INDEX ratings_movie_id_idx ON ratings (movie_id);
CREATE INDEX diary_entries_user_id_watched_on_idx ON diary_entries (user_id, watched_on);
CREATE INDEX diary_entries_movie_id_idx ON diary_entries (movie_id);
CREATE INDEX list_items_movie_id_idx ON list_items (movie_id);