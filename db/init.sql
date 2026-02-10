PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

BEGIN TRANSACTION;

-- Key-value settings table used by Deskbot runtime.
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_settings_updated_at ON settings(updated_at);

-- Optional bootstrap defaults. These values are JSON-encoded strings/booleans.
INSERT INTO settings (key, value, updated_at)
VALUES
  ('autoLaunch', 'true', strftime('%s', 'now') * 1000),
  ('llmSettings', '{"provider":"openai","model":"gpt-4o","apiKey":""}', strftime('%s', 'now') * 1000),
  ('webSearchApiKey', '""', strftime('%s', 'now') * 1000)
ON CONFLICT(key) DO NOTHING;

COMMIT;
