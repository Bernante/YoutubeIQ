import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { actAs, createAccounts } from '../server/accounts.ts';
import { readMine } from '../server/settings.ts';
import { createStore, migrate, type Store } from '../server/store.ts';
import { startTestApp, tempDir } from './harness.ts';

test('migrating a database that is up to date applies nothing and keeps its data', async (t) => {
  const dataDir = join(tempDir('yiq-mig-'), 'pglite');
  const first = await startTestApp({ dataDir });
  await first.send('POST', '/api/keywords/saved', { keyword: 'claude code' });
  await first.close();

  const again = await startTestApp({ dataDir }); // opening runs the migrations a second time
  t.after(again.close);

  assert.deepEqual(await migrate(again.app.store), []);
  assert.deepEqual((await again.get('/api/keywords/saved')).body.keywords.map((k: { keyword: string }) => k.keyword), ['claude code']);
});

/** A database as it was before migration 023, filled by `fill`; then 023 runs. */
async function movedToAccounts(fill: string): Promise<Store> {
  const store = createStore(new PGlite());
  const folder = new URL('../server/migrations/', import.meta.url);
  await store.exec('CREATE TABLE schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  for (const name of readdirSync(folder).filter((f) => f < '023').sort()) {
    await store.exec(readFileSync(new URL(name, folder), 'utf8'));
    await store.run('INSERT INTO schema_migrations VALUES ($1, $1)', [name]);
  }
  await store.exec(fill);
  await migrate(store);
  return store;
}
const FIRST = 'UCfirst0000000000000000A', LAST = 'UClast00000000000000000B', RIVAL = 'UCrival0000000000000000C';
const channel = (id: string, handle: string, at: string) => `INSERT INTO channels (id, title, handle, uploads_playlist, views, video_count, added_at, stats_at) VALUES ('${id}', '${handle}', '${handle}', 'UU', 1, 1, '${at}', '${at}');`;
const session = (email: string, visited: string) => `INSERT INTO sessions (token_hash, email, created_at, expires_at) VALUES ('${email}', '${email}', '2026-12-01T00:00:00.000Z', to_char('${visited}'::timestamptz + interval '30 days', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));`;

test('migration 023 gives everything to the channel it was made for, and the connection to the account that made it', async (t) => {
  const store = await movedToAccounts(`SET TIME ZONE 'UTC';
    ${channel(FIRST, '@first', '2026-12-06T10:00:00.000Z')} ${channel(RIVAL, '@rival', '2026-12-06T11:00:00.000Z')} ${channel(LAST, '@last', '2026-12-25T14:00:00.000Z')}
    INSERT INTO settings (key, value) VALUES ('my_channel', '{"id":"${LAST}","handle":"@last"}'), ('topics_detected@${FIRST}', '["ai"]'), ('niche_keywords', '["ai agents"]'), ('suggestions_dismissed', '["UCx"]'), ('live_stats', '{"show":["views60m"],"exact":true}');
    INSERT INTO analytics_connection (id, refresh_token, status, connected_at, client, scopes) VALUES (1, 'sealed', 'ok', '2026-12-25T14:00:05.000Z', 'web', 'a b');
    ${session('one@gmail.com', '2026-12-25T13:30:00Z')} ${session('two@gmail.com', '2026-12-20T13:30:00Z')}
    INSERT INTO saved_keywords (keyword, saved_at) VALUES ('old one', '2026-12-10T00:00:00.000Z'), ('new one', '2026-12-25T15:00:00.000Z');
    INSERT INTO drafts (title, description, tags, updated_at, kept_for) VALUES ('for first', '', '[]', '2026-12-20T00:00:00.000Z', '${FIRST}'), ('for last', '', '[]', '2026-12-25T15:00:00.000Z', NULL);
    INSERT INTO feed_cards (event, kind, made_at, data, private, kept_for) VALUES ('recap:2026-12-20@${FIRST}', 'recap', '2026-12-20T00:00:00.000Z', '{}', 0, '${FIRST}'),
      ('breakout:v1', 'breakout', '2026-12-22T00:00:00.000Z', '{}', 0, NULL), ('milestone:views:100', 'milestone', '2026-12-25T15:00:00.000Z', '{}', 1, NULL);
    INSERT INTO alerts (video_id, day, status, at) VALUES ('v1', '2026-12-22', 'sent', '2026-12-22T00:00:00.000Z');
    INSERT INTO alert_history (video_id) VALUES ('v0');
    INSERT INTO for_you_ideas (keyword, topic, updated_at) VALUES ('idea', 'topic', '2026-12-25T15:00:00.000Z');
    INSERT INTO keyword_cache (cache_key, payload, fetched_at) VALUES ('search:ai', '{}', '2026-12-24T00:00:00.000Z');`);
  t.after(() => store.close());
  const rows = (sql: string) => store.all(sql).then((list) => list.map((r) => Object.values(r)));
  assert.deepEqual(await rows('SELECT email, channel_id, handle, refresh_token, status, scopes FROM accounts ORDER BY email DESC'), [['one@gmail.com', LAST, '@last', 'sealed', 'ok', 'a b'], ['?' + FIRST, FIRST, '@first', null, null, null]]);
  assert.deepEqual(await rows('SELECT channel_id, rival_id FROM competitors'), [[FIRST, RIVAL]]);
  assert.deepEqual(await rows('SELECT channel_id, keyword FROM channel_keywords ORDER BY added'), [[FIRST, 'old one'], [LAST, 'new one']]);
  assert.deepEqual(await rows('SELECT channel_id, title FROM drafts ORDER BY id'), [[FIRST, 'for first'], [LAST, 'for last']]);
  assert.deepEqual(await rows('SELECT channel_id, event FROM feed_cards ORDER BY id'), [[FIRST, 'recap:2026-12-20'], [FIRST, 'breakout:v1'], [LAST, 'milestone:views:100']]);
  assert.deepEqual(await rows('SELECT channel_id, video_id FROM alerts UNION ALL SELECT channel_id, video_id FROM alert_history'), [[FIRST, 'v1'], [FIRST, 'v0']]);
  assert.deepEqual(await rows('SELECT channel_id FROM for_you_ideas'), [[LAST]]);
  assert.deepEqual(await rows('SELECT channel_id, cache_key FROM channel_searches'), [[FIRST, 'search:ai']]);
  assert.deepEqual((await rows("SELECT key FROM settings WHERE key LIKE '%@%' ORDER BY key")).flat(), [`live_stats@${FIRST}`, `live_stats@${LAST}`, `niche_keywords@${FIRST}`, `suggestions_dismissed@${FIRST}`, `topics_detected@${FIRST}`]);
  assert.equal(Number((await store.get<{ n: number }>('SELECT count(*) AS n FROM saved_keywords'))!.n), 2, 'the old version keeps running on its own tables until the new one is live');
});

test('migration 023: when two people had visited, nobody gets the connection by guessing', async (t) => {
  const store = await movedToAccounts(`${channel(LAST, '@last', '2026-12-25T14:00:00.000Z')}
    INSERT INTO settings (key, value) VALUES ('my_channel', '{"id":"${LAST}","handle":"@last"}');
    INSERT INTO analytics_connection (id, refresh_token, status, connected_at, client, scopes) VALUES (1, 'sealed', 'ok', '2026-12-25T14:00:05.000Z', 'web', 'a b');
    ${session('one@gmail.com', '2026-12-25T13:30:00Z')} ${session('two@gmail.com', '2026-12-25T12:30:00Z')}`);
  t.after(() => store.close());
  assert.deepEqual((await store.all<{ email: string }>('SELECT email FROM accounts')).map((r) => r.email), ['?' + LAST]);
});

test('data from before accounts, of a channel only AGENT_DESK_HANDLE knows, is given to it once', async (t) => {
  const store = await movedToAccounts(`${channel(FIRST, '@first', '2026-12-06T10:00:00.000Z')} ${channel(RIVAL, '@rival', '2026-12-06T11:00:00.000Z')}
    INSERT INTO settings (key, value) VALUES ('topics_mine', '["ai"]');
    INSERT INTO saved_keywords (keyword, saved_at) VALUES ('old one', '2026-12-10T00:00:00.000Z');`);
  t.after(() => store.close());
  assert.deepEqual(await createAccounts({ store, now: () => new Date() }).everyChannel(), [], 'nothing is built in');
  const accounts = createAccounts({ store, now: () => new Date(), oldHandle: 'First' });
  const who = await accounts.here();
  assert.deepEqual([who.channel, await accounts.everyChannel()], [{ id: FIRST, handle: '@first' }, [who]]);
  assert.deepEqual(await actAs(who, () => readMine(store, 'topics_mine')), ['ai']);
  assert.deepEqual((await store.all('SELECT channel_id, rival_id FROM competitors')), [{ channel_id: FIRST, rival_id: RIVAL }]);
  assert.deepEqual((await store.all('SELECT channel_id, keyword FROM channel_keywords')), [{ channel_id: FIRST, keyword: 'old one' }]);
  assert.deepEqual((await createAccounts({ store, now: () => new Date(), oldHandle: '@rival' }).here()).channel?.id, FIRST);
});
