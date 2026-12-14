-- Relatórios compartilháveis por código curto.
-- O conteúdo fica no banco; a URL contém apenas um token aleatório.
CREATE TABLE IF NOT EXISTS shared_reports (
  id BIGSERIAL PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS shared_reports_expires_at_idx ON shared_reports (expires_at);
CREATE INDEX IF NOT EXISTS shared_reports_user_id_idx ON shared_reports (user_id);
