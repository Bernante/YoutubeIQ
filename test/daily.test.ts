import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { OWN, startTestApp, tempDir } from './harness.ts';
import { fakeChannel, fakeVideo, fakeYouTube } from './fake-youtube.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = '2026-12-18T12:00:00Z';
/** The stored daily counts, read from the database: the page only shows what is worked out from them. */
const dayCounts = (h: Awaited<ReturnType<typeof startTestApp>>, id: string) =>
  h.app.store.all('SELECT day, views FROM channel_snapshots WHERE channel_id = $1 ORDER BY day', [id]);

test('the daily job updates channel stats and stores one snapshot per tracked channel per day', async (t) => {
  const a = fakeChannel(1, '@a');
  const b = fakeChannel(2, '@b');
  const h = await startTestApp({ now: NOW, mine: OWN, fixtures: fakeYouTube([a, b]) });
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: a.id });
  await h.send('POST', '/api/channels', { input: b.id });

  a.subs = 1_100;
  a.views = 52_000;
  a.videos = 11;
  b.views = 105_000;
  h.clock.advance(2 * HOUR);
  const run1 = await h.app.jobs.run('daily');
  assert.deepEqual([run1.status, run1.units], ['ok', 3]); // 1 batched channels.list call for both channels, 1 to look for topics in my own, and 1 for its comments

  // Running daily again on the same day updates that day's snapshot rather than adding a duplicate.
  a.views = 52_500;
  h.clock.advance(2 * HOUR);
  const run2 = await h.app.jobs.run('daily');
  assert.equal(run2.status, 'ok');

  const { body: list } = await h.get('/api/channels');
  const chA = list.channels.find((c: any) => c.id === a.id);
  assert.deepEqual([chA.subscribers, chA.views, chA.videoCount], [1_100, 52_500, 11]);

  h.clock.advance(DAY);
  a.views = 55_000;
  await h.app.jobs.run('daily');

  assert.deepEqual(await dayCounts(h, a.id), [{ day: '2026-12-18', views: 52_500 }, { day: '2026-12-19', views: 55_000 }]);
});

test('daily cleanup expires old stats and cache rows, keeps user data, and allows video checks to resume', async (t) => {
  const dataDir = join(tempDir('youtubeiq-retention-'), 'pglite');
  const channel = fakeChannel(1, '@tracked');
  const video = fakeVideo(channel, '2026-12-17T12:00:00Z');
  const youtube = fakeYouTube([channel], [video]);
  let failRefresh = false;
  const fixtures = (url: URL) => failRefresh && url.pathname.endsWith('/channels') ? new Response(null, { status: 503 }) : youtube(url);
  const h = await startTestApp({ dataDir, now: NOW, fixtures });
  const db = h.app.store;
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: channel.id });
  await h.app.jobs.run('hourly');
  await db.exec(`
    INSERT INTO saved_keywords (keyword, saved_at) VALUES ('tutorial', '2026-12-18T12:00:00.000Z');
    INSERT INTO settings VALUES ('region', 'US');
  `);
  const atCutoff = '2026-12-19T12:00:00.000Z';
  const before = '2026-12-18T12:00:00.000Z';
  const cache = (key: string, at: string) => db.run('INSERT INTO keyword_cache (cache_key, payload, fetched_at) VALUES ($1, $2, $3)', [key, '{}', at]);
  await cache('expired', before);
  await cache('boundary', atCutoff);
  const alert = (id: string, at: string) => db.run("INSERT INTO alerts (video_id, day, status, at) VALUES ($1, '2026-12-18', 'sent', $2)", [id, at]);
  await alert(video.id, before);
  await alert('recent', atCutoff);
  h.clock.advance(31 * DAY);
  failRefresh = true;

  assert.equal((await h.app.jobs.run('daily')).status, 'error');
  const { channels, updatedAt } = (await h.get('/api/channels')).body;
  assert.equal(channels[0].id, channel.id);
  assert.deepEqual([channels[0].views, channels[0].subscribers, channels[0].videoCount, updatedAt], [null, null, null, null]);
  assert.deepEqual(await dayCounts(h, channel.id), []);
  assert.equal((await h.get('/api/videos/' + video.id)).status, 404);
  assert.deepEqual((await db.all("SELECT cache_key FROM keyword_cache WHERE cache_key NOT LIKE 'mine:%'")).map((r) => r.cache_key), ['boundary']);
  assert.deepEqual((await db.all('SELECT video_id FROM alerts')).map((r) => r.video_id), ['recent']);
  assert.equal((await db.get('SELECT keyword FROM saved_keywords'))?.keyword, 'tutorial');
  assert.equal((await db.get("SELECT value FROM settings WHERE key = 'region'"))?.value, 'US');

  await h.close(); // the database folder opens in one app at a time
  const reopened = await startTestApp({ dataDir, now: h.clock.now().toISOString(), fixtures });
  t.after(reopened.close);
  assert.deepEqual(await dayCounts(reopened, channel.id), []);
  assert.equal((await reopened.app.jobs.run('hourly')).status, 'ok');
  const refreshed = await reopened.get('/api/videos/' + video.id);
  assert.equal(refreshed.status, 200);
  assert.equal(refreshed.body.snapshots.length, 1);
});

test('the daily job warns in the job log when the database passes 400 MB of Supabase\'s free 500 MB', async (t) => {
  const MB = 1024 * 1024;
  let size = 399 * MB;
  const h = await startTestApp({ now: '2026-12-18T19:00:00Z', databaseBytes: async () => size });
  t.after(h.close);

  const small = await h.app.jobs.run('daily');
  assert.equal(small.status, 'ok');
  assert.doesNotMatch(small.detail ?? '', /MB/);

  size = 412 * MB;
  h.clock.advance(86_400_000);
  const big = await h.app.jobs.run('daily');
  assert.equal(big.status, 'ok'); // a warning, not a failure
  assert.match(big.detail ?? '', /412 MB of the free 500 MB/);
  const { body } = await h.get('/api/jobs');
  assert.match(body.runs[0].detail, /412 MB/);
});
