import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyStore } from '../server/copy-store.ts';
import { openStore, type Store } from '../server/store.ts';

const AT = '2026-12-18T12:00:00.000Z';

/** A laptop database with a few rows in every kind of table that matters. */
async function laptop(): Promise<Store> {
  const db = openStore();
  await db.run(`INSERT INTO channels (id, title, handle, uploads_playlist, subscribers, views, video_count, added_at, stats_at)
    VALUES ('UC1', 'Nate', '@nate', 'UU1', 5000000000, 7, 3, $1, $1)`, [AT]); // a count past 2^31 survives
  await db.run(`INSERT INTO videos (id, channel_id, title, published_at, duration_sec, is_short, tags, first_seen_at)
    VALUES ('v1', 'UC1', 'A video', $1, 60, 1, '[]', $1)`, [AT]);
  await db.run(`INSERT INTO video_snapshots (video_id, taken_at, views) VALUES ('v1', $1, 10)`, [AT]);
  await db.run(`INSERT INTO saved_keywords (keyword, saved_at) VALUES ('claude code', $1), ('n8n', $1)`, [AT]);
  await db.run(`INSERT INTO job_runs (name, started_at, status) VALUES ('hourly', $1, 'ok'), ('daily', $1, 'ok')`, [AT]);
  await db.run(`INSERT INTO settings (key, value) VALUES ('topics_mine', '["n8n"]')`);
  await db.run(`INSERT INTO rising_views (video_id, day, views, published_at) VALUES ('v1', '2026-12-18', 10, $1)`, [AT]);
  await db.run(`INSERT INTO analytics_connection (id, refresh_token, status, connected_at) VALUES (1, 'sealed', 'ok', $1)`, [AT]);
  await db.run(`INSERT INTO vidiq_connection (id, client_id, access_token, refresh_token, expires_at, connected_at) VALUES (1, 'c', 'sealed', 'sealed', $1, $1)`, [AT]);
  await db.run(`INSERT INTO sessions (token_hash, email, created_at, expires_at) VALUES ('h', 'me@x.com', $1, $1)`, [AT]);
  await db.run(`INSERT INTO job_locks (name, acquired_at) VALUES ('hourly', $1)`, [AT]);
  return db;
}

const count = async (db: Store, table: string) => Number((await db.get<{ n: number }>(`SELECT count(*) AS n FROM ${table}`))!.n);

test('the laptop database is copied whole, except its Google and vidIQ sign-ins, sessions and job locks; a rerun adds only new rows', async (t) => {
  const from = await laptop(), to = openStore();
  t.after(async () => { await from.close(); await to.close(); });

  const first = await copyStore(from, to);
  const row = (table: string) => first.find((c) => c.table === table)!;
  assert.deepEqual([row('channels').copied, row('videos').copied, row('saved_keywords').copied, row('settings').copied], [1, 1, 2, 1]);
  assert.equal((await to.get<{ subscribers: number }>("SELECT subscribers FROM channels"))!.subscribers, 5_000_000_000);
  for (const table of ['analytics_connection', 'vidiq_connection', 'sessions', 'job_locks']) {
    assert.equal(await count(to, table), 0, table);
    assert.equal(first.some((c) => c.table === table), false);
  }
  assert.ok(first.every((c) => c.target === c.source), 'every table ends with the laptop\'s rows');

  await from.run(`INSERT INTO saved_keywords (keyword, saved_at) VALUES ('ai agents', $1)`, [AT]);
  const again = await copyStore(from, to);
  assert.equal(again.reduce((s, c) => s + c.copied, 0), 1); // only the new keyword
  // New rows online number on from the copied ones.
  const next = await to.get<{ id: number }>(`INSERT INTO job_runs (name, started_at, status) VALUES ('hourly', $1, 'ok') RETURNING id`, [AT]);
  assert.equal(next!.id, 3);
});

test('a table the copy doesn\'t know stops it before anything is written', async (t) => {
  const from = await laptop(), to = openStore();
  t.after(async () => { await from.close(); await to.close(); });
  await from.exec('CREATE TABLE brand_new (id TEXT PRIMARY KEY)');
  await assert.rejects(copyStore(from, to), /brand_new/);
  assert.equal(await count(to, 'channels'), 0);
});
