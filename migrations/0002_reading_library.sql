ALTER TABLE reading_sessions ADD COLUMN book_id TEXT;

CREATE INDEX IF NOT EXISTS idx_reading_sessions_book_id
  ON reading_sessions(book_id);

CREATE TABLE IF NOT EXISTS reading_library (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  author TEXT,
  url TEXT,
  started_on TEXT NOT NULL,
  completed_on TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_reading_library_completed_on
  ON reading_library(completed_on);

CREATE INDEX IF NOT EXISTS idx_reading_library_started_on
  ON reading_library(started_on);
