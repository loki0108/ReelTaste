-- Lets the TMDB import resume where it stopped
ALTER TABLE movies ADD COLUMN tmdb_fetched_at TIMESTAMP WITH TIME ZONE;