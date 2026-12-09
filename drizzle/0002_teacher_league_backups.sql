CREATE TABLE IF NOT EXISTS teacher_league_backups (
  owner_key TEXT PRIMARY KEY NOT NULL,
  revision TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  snapshot TEXT NOT NULL
);
