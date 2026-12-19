-- db/init only runs for the first database, so the test database needs this
CREATE EXTENSION IF NOT EXISTS vector;

-- 384 is the output size of all-MiniLM-L6-v2. NULL means not embedded yet
ALTER TABLE movies ADD COLUMN embedding VECTOR(384);
