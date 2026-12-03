-- Chaos Games Neon PostgreSQL state table.
-- The application also creates this table automatically on its first API request.
CREATE TABLE IF NOT EXISTS chaos_games_state (
  id SMALLINT PRIMARY KEY CHECK (id = 1),
  revision BIGINT NOT NULL DEFAULT 1,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
