import { DatabaseSync } from 'node:sqlite';

/** Opens the SQLite store (a file path, or ':memory:' in tests) and makes sure the schema exists. */
export function openStore(path: string): DatabaseSync {
  const db = new DatabaseSync(path);
  // The server and the scheduled jobs are separate processes sharing one file.
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('PRAGMA foreign_keys = ON');
  if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS quota_ledger (
      day   TEXT PRIMARY KEY,
      units INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS channels (
      id               TEXT PRIMARY KEY,
      title            TEXT NOT NULL,
      handle           TEXT NOT NULL,
      thumbnail        TEXT,
      uploads_playlist TEXT NOT NULL,
      subscribers      INTEGER,          -- NULL when the channel hides its count
      views            INTEGER NOT NULL,
      video_count      INTEGER NOT NULL,
      added_at         TEXT NOT NULL,
      stats_at         TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS videos (
      id            TEXT PRIMARY KEY,
      channel_id    TEXT NOT NULL REFERENCES channels (id) ON DELETE CASCADE,
      title         TEXT NOT NULL,
      published_at  TEXT NOT NULL,
      duration_sec  INTEGER NOT NULL,
      is_short      INTEGER NOT NULL,   -- 0/1: 3 minutes or less
      tags          TEXT NOT NULL,      -- JSON array
      thumbnail     TEXT,
      first_seen_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS videos_channel ON videos (channel_id);
    CREATE TABLE IF NOT EXISTS video_snapshots (
      video_id TEXT NOT NULL REFERENCES videos (id) ON DELETE CASCADE,
      taken_at TEXT NOT NULL,
      views    INTEGER NOT NULL,
      likes    INTEGER,                -- NULL when hidden
      comments INTEGER,                -- NULL when turned off
      PRIMARY KEY (video_id, taken_at)
    );
    CREATE TABLE IF NOT EXISTS job_runs (
      id          INTEGER PRIMARY KEY,
      name        TEXT NOT NULL,
      started_at  TEXT NOT NULL,
      finished_at TEXT,
      status      TEXT NOT NULL,       -- running | ok | error | skipped
      units       INTEGER NOT NULL DEFAULT 0,
      detail      TEXT
    );
    CREATE TABLE IF NOT EXISTS job_locks (
      name        TEXT PRIMARY KEY,
      acquired_at TEXT NOT NULL
    );
  `);
  return db;
}
