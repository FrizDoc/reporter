-- Users who have requested server details (one row per email)
CREATE TABLE IF NOT EXISTS users (
    id          SERIAL PRIMARY KEY,
    name        VARCHAR(100) NOT NULL,
    email       VARCHAR(255) NOT NULL UNIQUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Every request for server details, with request metadata
CREATE TABLE IF NOT EXISTS server_requests (
    id             SERIAL PRIMARY KEY,
    user_id        INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    ip_address     VARCHAR(64),
    user_agent     TEXT,
    server_snapshot JSONB       NOT NULL,
    requested_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_server_requests_user_id ON server_requests(user_id);
CREATE INDEX IF NOT EXISTS idx_server_requests_requested_at ON server_requests(requested_at DESC);
