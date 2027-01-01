CREATE TABLE IF NOT EXISTS reading_sessions (
  id TEXT PRIMARY KEY,
  local_date TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes BETWEEN 1 AND 1440),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_reading_sessions_local_date
  ON reading_sessions(local_date);

CREATE TABLE IF NOT EXISTS reading_books (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  completed_on TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_reading_books_completed_on
  ON reading_books(completed_on);
