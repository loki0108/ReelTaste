-- The text behind each vector no longer includes the title, so the old vectors
-- can't be compared with new ones. npm run embed fills them in again
UPDATE movies SET embedding = NULL;
