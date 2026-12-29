CREATE TABLE IF NOT EXISTS archive_sources (
  uuid TEXT PRIMARY KEY,
  person_id INTEGER NOT NULL REFERENCES persons(id),
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK(byte_size >= 0 AND byte_size <= 10485760),
  sha256 TEXT NOT NULL,
  bytes_b64 TEXT NOT NULL,
  captured_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(person_id, sha256)
);
CREATE INDEX IF NOT EXISTS idx_archive_sources_person ON archive_sources(person_id);
