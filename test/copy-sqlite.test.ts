import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { copyFromSqlite } from '../server/copy-sqlite.ts';
import { startTestApp, tempDir } from './harness.ts';

const NOW = '2026-12-18T12:00:00.000Z';

/** A small laptop database in the SQLite layout, with known rows. */
function laptopFile(): string {
  const file = join(tempDir('yiq-copy-'), 'youtubeiq.db');
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE channels (id TEXT PRIMARY KEY, title TEXT NOT NULL, handle TEXT NOT NULL, thumbnail TEXT, uploads_playlist TEXT NOT NULL,
      subscribers INTEGER, views INTEGER NOT NULL, video_count INTEGER NOT NULL, added_at TEXT NOT NULL, stats_at TEXT NOT NULL);
    CREATE TABLE videos (id TEXT PRIMARY KEY, channel_id TEXT NOT NULL, title TEXT NOT NULL, published_at TEXT NOT NULL,
      duration_sec INTEGER NOT NULL, is_short INTEGER NOT NULL, tags TEXT NOT NULL, thumbnail TEXT, first_seen_at TEXT NOT NULL,
      ad_tagged INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE video_snapshots (video_id TEXT NOT NULL, taken_at TEXT NOT NULL, views INTEGER NOT NULL, likes INTEGER, comments INTEGER,
      PRIMARY KEY (video_id, taken_at));
    CREATE TABLE job_runs (id INTEGER PRIMARY KEY, name TEXT NOT NULL, started_at TEXT NOT NULL, finished_at TEXT, status TEXT NOT NULL,
      units INTEGER NOT NULL DEFAULT 0, detail TEXT);
    CREATE TABLE saved_keywords (keyword TEXT PRIMARY KEY, saved_at TEXT NOT NULL, score TEXT);
    CREATE TABLE analytics_connection (id INTEGER PRIMARY KEY, refresh_token TEXT NOT NULL, status TEXT NOT NULL,
      connected_at TEXT NOT NULL, reminded_at TEXT);
    CREATE TABLE channel_snapshots (channel_id TEXT NOT NULL, day TEXT NOT NULL, taken_at TEXT NOT NULL, subscribers INTEGER,
      views INTEGER NOT NULL, video_count INTEGER NOT NULL, PRIMARY KEY (channel_id, day));
    CREATE TABLE quota_ledger (day TEXT PRIMARY KEY, units INTEGER NOT NULL);
    CREATE TABLE quota_warnings (day TEXT PRIMARY KEY, sent_at TEXT NOT NULL);
    CREATE TABLE alerts (video_id TEXT PRIMARY KEY, day TEXT NOT NULL, status TEXT NOT NULL, at TEXT NOT NULL);
    CREATE TABLE alert_history (video_id TEXT PRIMARY KEY);
    CREATE TABLE keyword_cache (cache_key TEXT PRIMARY KEY, payload TEXT NOT NULL, fetched_at TEXT NOT NULL);
    CREATE TABLE keyword_searches (day TEXT PRIMARY KEY, count INTEGER NOT NULL);
    CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, email TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL);
    CREATE TABLE job_locks (name TEXT PRIMARY KEY, acquired_at TEXT NOT NULL);

    INSERT INTO channels VALUES ('UCbig', 'Big Channel', '@big', NULL, 'UUbig', 5000000, 3000000000, 900, '${NOW}', '${NOW}');
    INSERT INTO videos VALUES ('vid1', 'UCbig', 'First video', '${NOW}', 600, 0, '["ai"]', NULL, '${NOW}', 0);
    INSERT INTO video_snapshots VALUES ('vid1', '2026-12-18T11:00:00.000Z', 100, 5, 1), ('vid1', '${NOW}', 250, 9, NULL);
    INSERT INTO job_runs VALUES (7, 'hourly', '${NOW}', '${NOW}', 'ok', 12, NULL);
    INSERT INTO saved_keywords VALUES ('older pick', '${NOW}', NULL), ('newer pick', '${NOW}', NULL); -- same time: save order decides
    INSERT INTO analytics_connection VALUES (1, 'encrypted-with-a-laptop-key', 'ok', '${NOW}', NULL);
    INSERT INTO channel_snapshots VALUES ('UCbig', '2026-12-18', '${NOW}', 5000000, 3000000000, 900);
    INSERT INTO quota_ledger VALUES ('2026-12-18', 1234);
    INSERT INTO quota_warnings VALUES ('2026-12-17', '${NOW}');
    INSERT INTO alerts VALUES ('vid1', '2026-12-18', 'sent', '${NOW}');
    INSERT INTO alert_history VALUES ('old-video');
    INSERT INTO keyword_cache VALUES ('kw:claude', '{}', '${NOW}');
    INSERT INTO keyword_searches VALUES ('2026-12-18', 3);
    INSERT INTO sessions VALUES ('hash', 'owner@gmail.com', '${NOW}', '2027-01-17T12:00:00.000Z');
    INSERT INTO job_locks VALUES ('hourly', '${NOW}');
  `);
  db.close();
  return file;
}

test('the copy moves every row from the laptop SQLite file, keeps the analytics connection out, and a rerun adds nothing', async (t) => {
  const file = laptopFile();
  const h = await startTestApp({ now: NOW });
  t.after(h.close);

  const counts = await copyFromSqlite(file, h.app.store);

  assert.deepEqual(counts.map((c) => [c.table, c.source, c.copied, c.target]), [
    ['channels', 1, 1, 1], ['videos', 1, 1, 1], ['video_snapshots', 2, 2, 2], ['channel_snapshots', 1, 1, 1],
    ['quota_ledger', 1, 1, 1], ['quota_warnings', 1, 1, 1], ['job_runs', 1, 1, 1], ['alerts', 1, 1, 1],
    ['alert_history', 1, 1, 1], ['keyword_cache', 1, 1, 1], ['keyword_searches', 1, 1, 1], ['saved_keywords', 2, 2, 2],
    ['sessions', 1, 1, 1],
  ], 'analytics_connection (laptop-only key: reconnect) and job_locks (would hold up the next run) stay out');
  assert.equal((await h.get('/api/quota')).body.used, 1234);
  assert.equal((await h.get('/api/keywords/limit')).body.used, 3);
  assert.equal((await h.get('/api/channels/growth?mode=total')).body.channels[0].points.length, 1);
  const { channels } = (await h.get('/api/channels')).body;
  assert.deepEqual(channels.map((c: any) => [c.title, c.views, c.subscribers]), [['Big Channel', 3_000_000_000, 5_000_000]]);
  assert.deepEqual((await h.get('/api/videos/vid1')).body.snapshots.map((s: any) => s.views), [100, 250]);
  assert.deepEqual((await h.get('/api/keywords/saved')).body.keywords.map((k: any) => k.keyword), ['newer pick', 'older pick']);
  assert.deepEqual((await h.get('/api/jobs')).body.runs.map((r: any) => [r.id, r.name]), [[7, 'hourly']]);
  await h.app.jobs.run('hourly'); // no YouTube answers here: the run fails, but it is logged under a new id
  assert.deepEqual((await h.get('/api/jobs')).body.runs.map((r: any) => r.id), [8, 7]);

  const again = await copyFromSqlite(file, h.app.store);
  assert.ok(again.every((c) => c.copied === 0), JSON.stringify(again));
  assert.equal((await h.get('/api/videos/vid1')).body.snapshots.length, 2);
  assert.equal((await h.get('/api/jobs')).body.runs.length, 2);
});
