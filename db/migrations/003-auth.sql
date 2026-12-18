ALTER TABLE users ADD COLUMN password_hash TEXT;

-- MovieLens users have no username, so they can never log in
ALTER TABLE users ADD CONSTRAINT users_login_check
    CHECK (username IS NULL OR password_hash IS NOT NULL);

-- Only a hash of each token is stored, so a leaked table can't be used to log in
CREATE TABLE sessions (
    token_hash CHAR(64) PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX sessions_user_id_idx ON sessions (user_id);