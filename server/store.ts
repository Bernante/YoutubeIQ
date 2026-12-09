import { DatabaseSync } from 'node:sqlite';
import { adTagged } from './outliers.ts';

export function transaction<T>(db: DatabaseSync, write: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = write();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function addChannelSnapshots(db: DatabaseSync) {
  const exists = db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'channel_snapshots'");
  if (exists.get()) return;
  transaction(db, () => {
    if (exists.get()) return;
    db.exec(`
      CREATE TABLE channel_snapshots (
        channel_id  TEXT NOT NULL REFERENCES channels (id) ON DELETE CASCADE,
        day         TEXT NOT NULL,         -- UTC YYYY-MM-DD
        taken_at    TEXT NOT NULL,
        subscribers INTEGER,
        views       INTEGER NOT NULL,
        video_count INTEGER NOT NULL,
        PRIMARY KEY (channel_id, day)
      );
      INSERT INTO channel_snapshots (channel_id, day, taken_at, subscribers, views, video_count)
      SELECT id, substr(stats_at, 1, 10), stats_at, subscribers, views, video_count FROM channels WHERE stats_at <> '';
    `);
  });
}

/** Databases made before ticket 05 lack videos.ad_tagged: add it, filled from the stored titles and tags. */
function addAdTagged(db: DatabaseSync) {
  const has = () => (db.prepare('PRAGMA table_info(videos)').all() as { name: string }[]).some((c) => c.name === 'ad_tagged');
  if (has()) return;
  // One transaction: a crash can't leave the column without its backfill; IMMEDIATE + re-check stops the
  // server and a scheduled job from migrating twice.
  transaction(db, () => {
    if (!has()) {
      db.exec('ALTER TABLE videos ADD COLUMN ad_tagged INTEGER NOT NULL DEFAULT 0');
      // Descriptions were not stored then; the next view check of each video (within a day) adds them.
      const set = db.prepare('UPDATE videos SET ad_tagged = 1 WHERE id = ?');
      for (const v of db.prepare('SELECT id, title, tags FROM videos').all() as { id: string; title: string; tags: string }[]) {
        if (adTagged(v.title, JSON.parse(v.tags), '')) set.run(v.id);
      }
    }
  });
}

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
      first_seen_at TEXT NOT NULL,
      ad_tagged     INTEGER NOT NULL DEFAULT 0  -- 0/1: #...Partner / #ad hashtag or tag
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
    CREATE TABLE IF NOT EXISTS alerts (
      video_id TEXT PRIMARY KEY,         -- one alert per video, ever
      day      TEXT NOT NULL,            -- Pacific day
      status   TEXT NOT NULL,            -- sent | dropped (didn't fit in that day's 5)
      at       TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS quota_warnings (
      day     TEXT PRIMARY KEY,          -- Pacific day: one warning per day
      sent_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS job_locks (
      name        TEXT PRIMARY KEY,
      acquired_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS keyword_cache (
      cache_key  TEXT PRIMARY KEY,
      payload    TEXT NOT NULL,
      fetched_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS keyword_searches (
      day   TEXT PRIMARY KEY,            -- Pacific day: 50 searches a day for the whole team
      count INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS saved_keywords (
      keyword  TEXT PRIMARY KEY,         -- normalized: trimmed, single spaces, lower case
      saved_at TEXT NOT NULL,
      score    TEXT                      -- JSON KeywordScore last fetched for it; NULL until searched (never pruned)
    );
    CREATE TABLE IF NOT EXISTS alert_history (
      video_id TEXT PRIMARY KEY
    );
    CREATE TABLE IF NOT EXISTS analytics_connection (
      id            INTEGER PRIMARY KEY CHECK (id = 1),  -- one connected channel: mine
      refresh_token TEXT NOT NULL,       -- encrypted (key from .env); Google read-only YouTube Analytics access
      status        TEXT NOT NULL,       -- ok | revoked (Google refused it: reconnect)
      connected_at  TEXT NOT NULL,
      reminded_at   TEXT                 -- Telegram reconnect reminder sent (once per connection)
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,       -- sha256 of the cookie value: a copied database can't be used to sign in
      email      TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
  `);
  addAdTagged(db);
  addChannelSnapshots(db);
  // Early ticket-13 test builds made this table without reminded_at.
  if (!(db.prepare('PRAGMA table_info(analytics_connection)').all() as { name: string }[]).some((c) => c.name === 'reminded_at')) {
    db.exec('ALTER TABLE analytics_connection ADD COLUMN reminded_at TEXT');
  }
  return db;
}

/** Prune fetched stats and the alert log. Keep the IDs needed to avoid notifying twice. */
export function pruneYouTubeData(db: DatabaseSync, now: Date) {
  const cutoff = new Date(now.getTime() - 30 * 86_400_000).toISOString();
  return transaction(db, () => {
    db.prepare('INSERT OR IGNORE INTO alert_history SELECT video_id FROM alerts WHERE at < ?').run(cutoff);
    db.prepare('DELETE FROM alerts WHERE at < ?').run(cutoff);
    db.prepare('DELETE FROM keyword_cache WHERE fetched_at < ?').run(cutoff);
    db.prepare('DELETE FROM channel_snapshots WHERE taken_at < ?').run(cutoff);
    db.prepare('DELETE FROM video_snapshots WHERE taken_at < ?').run(cutoff);
    // Preserve tracked channel identities. Empty stats_at marks unavailable stats for the legacy NOT NULL columns.
    db.prepare(`UPDATE channels SET subscribers = NULL, views = 0, video_count = 0, stats_at = ''
      WHERE stats_at <> '' AND stats_at < ?`).run(cutoff);
  });
}
