import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { startTestApp, tempDir } from './harness.ts';
import { fakeChannel, fakeVideo, fakeYouTube } from './fake-youtube.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = '2026-12-18T12:00:00Z';

test('the daily job updates channel stats and stores one snapshot per tracked channel per day', async (t) => {
  const a = fakeChannel(1, '@a');
  const b = fakeChannel(2, '@b');
  const h = await startTestApp({ now: NOW, fixtures: fakeYouTube([a, b]) });
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: a.id });
  await h.send('POST', '/api/channels', { input: b.id });

  a.subs = 1_100;
  a.views = 52_000;
  a.videos = 11;
  b.views = 105_000;
  h.clock.advance(2 * HOUR);
  const run1 = await h.app.jobs.run('daily');
  assert.deepEqual([run1.status, run1.units], ['ok', 1]); // 1 batched channels.list call for both channels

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

  const growth = await h.get('/api/channels/growth?mode=total');
  assert.equal(growth.status, 200);
  const seriesA = growth.body.channels.find((c: any) => c.id === a.id);
  assert.deepEqual(seriesA.points, [
    { day: '2026-12-18', value: 52_500 },
    { day: '2026-12-19', value: 55_000 },
  ]);
});

test('7, 14 and 28-day views gained, growth rate and average daily views; short history says so', async (t) => {
  const full = fakeChannel(1, '@full');
  full.views = 100_000;
  const recent = fakeChannel(2, '@recent');
  recent.views = 10_000;
  const zeroStart = fakeChannel(3, '@zero');
  zeroStart.views = 0;

  const h = await startTestApp({ now: '2026-12-01T12:00:00Z', fixtures: fakeYouTube([full, recent, zeroStart]) });
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: full.id });
  await h.send('POST', '/api/channels', { input: zeroStart.id });

  for (let d = 1; d <= 28; d++) {
    h.clock.advance(DAY);
    full.views += d <= 14 ? 1_000 : 2_000; // Day 14: 114k, Day 21: 128k, Day 28: 142k
    zeroStart.views += 100;
    if (d === 18) await h.send('POST', '/api/channels', { input: recent.id }); // 10 days tracked by Day 28
    if (d > 18) recent.views += 500;
    await h.app.jobs.run('daily');
  }

  const { body } = await h.get('/api/channels/growth');
  const chFull = body.channels.find((c: any) => c.id === full.id);
  assert.equal(chFull.daysTracked, 28);
  assert.deepEqual(chFull.periods['7'], {
    enoughHistory: true, daysTracked: 28, viewsGained: 14_000,
    growthRatePct: (14_000 / 128_000) * 100, avgDailyViews: 2_000,
  });
  assert.deepEqual(chFull.periods['14'], {
    enoughHistory: true, daysTracked: 28, viewsGained: 28_000,
    growthRatePct: (28_000 / 114_000) * 100, avgDailyViews: 2_000,
  });
  assert.deepEqual(chFull.periods['28'], {
    enoughHistory: true, daysTracked: 28, viewsGained: 42_000,
    growthRatePct: 42, avgDailyViews: 1_500,
  });

  const chRecent = body.channels.find((c: any) => c.id === recent.id);
  assert.equal(chRecent.daysTracked, 10);
  assert.deepEqual(chRecent.periods['7'], {
    enoughHistory: true, daysTracked: 10, viewsGained: 3_500,
    growthRatePct: (3_500 / 11_500) * 100, avgDailyViews: 500,
  });
  assert.deepEqual(chRecent.periods['14'], {
    enoughHistory: false, daysTracked: 10, viewsGained: null, growthRatePct: null, avgDailyViews: null,
  });
  assert.deepEqual(chRecent.periods['28'], {
    enoughHistory: false, daysTracked: 10, viewsGained: null, growthRatePct: null, avgDailyViews: null,
  });

  const chZero = body.channels.find((c: any) => c.id === zeroStart.id);
  assert.equal(chZero.periods['28'].viewsGained, 2_800);
  assert.equal(chZero.periods['28'].avgDailyViews, 100);
  assert.equal(chZero.periods['28'].growthRatePct, null); // cannot divide by 0 starting views
});

test('growth chart starts on the day added, supports daily/cumulative/total, and normalize divides by each channel\'s average', async (t) => {
  const small = fakeChannel(1, '@small');
  small.views = 10_000;
  const big = fakeChannel(2, '@big');
  big.views = 1_000_000;
  const flat = fakeChannel(3, '@flat');
  flat.views = 5_000;
  const even = fakeChannel(4, '@even');

  const h = await startTestApp({ now: '2026-12-01T12:00:00Z', fixtures: fakeYouTube([small, big, flat, even]) });
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: small.id });
  await h.send('POST', '/api/channels', { input: flat.id });
  await h.send('POST', '/api/channels', { input: even.id });

  // Day 1: +1,000 for small
  h.clock.advance(DAY);
  small.views += 1_000;
  even.views += 100;
  await h.app.jobs.run('daily');

  // Day 2: +2,000 for small; big added today
  h.clock.advance(DAY);
  small.views += 2_000;
  even.views -= 100;
  await h.send('POST', '/api/channels', { input: big.id });
  await h.app.jobs.run('daily');

  // Day 3: +3,000 for small, +50,000 for big
  h.clock.advance(DAY);
  small.views += 3_000;
  big.views += 50_000;
  await h.app.jobs.run('daily');

  const daily = await h.get('/api/channels/growth?mode=daily');
  const sDaily = daily.body.channels.find((c: any) => c.id === small.id);
  const bDaily = daily.body.channels.find((c: any) => c.id === big.id);
  assert.deepEqual(sDaily.points, [
    { day: '2026-12-02', value: 1_000 },
    { day: '2026-12-03', value: 2_000 },
    { day: '2026-12-04', value: 3_000 },
  ]);
  // Big was added on Dec 3, so its chart has nothing on Dec 1 or Dec 2.
  assert.equal(bDaily.addedDay, '2026-12-03');
  assert.deepEqual(bDaily.points, [{ day: '2026-12-04', value: 50_000 }]);

  // Cumulative starts at 0 on the day the channel was added.
  const cum = await h.get('/api/channels/growth?mode=cumulative');
  assert.deepEqual(cum.body.channels.find((c: any) => c.id === big.id).points, [
    { day: '2026-12-03', value: 0 },
    { day: '2026-12-04', value: 50_000 },
  ]);

  // Add one more day so big has [50k, 150k] daily (avg 100k -> [0.5, 1.5]) and small has [1k, 2k, 3k, 2k] (avg 2k -> [0.5, 1, 1.5, 1]).
  h.clock.advance(DAY);
  small.views += 2_000;
  big.views += 150_000;
  await h.app.jobs.run('daily');

  const norm = await h.get('/api/channels/growth?mode=daily&normalize=1');
  assert.equal(norm.body.normalize, true);
  assert.deepEqual(norm.body.channels.find((c: any) => c.id === small.id).points, [
    { day: '2026-12-02', value: 0.5 },
    { day: '2026-12-03', value: 1 },
    { day: '2026-12-04', value: 1.5 },
    { day: '2026-12-05', value: 1 },
  ]);
  assert.deepEqual(norm.body.channels.find((c: any) => c.id === big.id).points, [
    { day: '2026-12-04', value: 0.5 },
    { day: '2026-12-05', value: 1.5 },
  ]);
  // A channel with zero growth every day normalizes to 0, never NaN/null.
  assert.deepEqual(norm.body.channels.find((c: any) => c.id === flat.id).points.map((p: any) => p.value), [0, 0, 0, 0]);
  assert.deepEqual(norm.body.channels.find((c: any) => c.id === even.id).points.map((p: any) => p.value), [null, null, null, null]);

  for (const bad of ['?days=60', '?metric=likes', '?mode=weekly', '?normalize=maybe']) {
    assert.equal((await h.get('/api/channels/growth' + bad)).status, 400, bad);
  }
});

test('a missing baseline does not turn a longer interval into an estimated seven-day total', async (t) => {
  const channel = fakeChannel(1, '@gap');
  const h = await startTestApp({ now: NOW, fixtures: fakeYouTube([channel]) });
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: channel.id });
  h.clock.advance(8 * DAY);
  channel.views += 8_000;
  await h.app.jobs.run('daily');
  const { body } = await h.get('/api/channels/growth');
  assert.equal(body.channels[0].periods[7].enoughHistory, false);
  assert.equal(body.channels[0].stats.views.thisWeek, null);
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
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);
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
  assert.deepEqual((await h.get('/api/channels/growth?mode=total')).body.channels[0].points, []);
  assert.equal((await h.get('/api/videos/' + video.id)).status, 404);
  assert.deepEqual((await db.all('SELECT cache_key FROM keyword_cache')).map((r) => r.cache_key), ['boundary']);
  assert.deepEqual((await db.all('SELECT video_id FROM alerts')).map((r) => r.video_id), ['recent']);
  assert.equal((await db.get('SELECT keyword FROM saved_keywords'))?.keyword, 'tutorial');
  assert.equal((await db.get('SELECT value FROM settings'))?.value, 'US');

  await h.close(); // the database folder opens in one app at a time
  const reopened = await startTestApp({ dataDir, now: h.clock.now().toISOString(), fixtures });
  t.after(reopened.close);
  assert.deepEqual((await reopened.get('/api/channels/growth?mode=total')).body.channels[0].points, []);
  assert.equal((await reopened.app.jobs.run('hourly')).status, 'ok');
  const refreshed = await reopened.get('/api/videos/' + video.id);
  assert.equal(refreshed.status, 200);
  assert.equal(refreshed.body.snapshots.length, 1);
});

test('channel stats compare this week vs previous week, and omit incomplete weeks', async (t) => {
  const veteran = fakeChannel(1, '@vet');
  veteran.views = 100_000;
  veteran.subs = 1_000;
  veteran.videos = 10;
  const newer = fakeChannel(2, '@new');
  newer.views = 5_000;

  const h = await startTestApp({ now: '2026-12-01T12:00:00Z', fixtures: fakeYouTube([veteran, newer]) });
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: veteran.id });

  for (let d = 1; d <= 28; d++) {
    h.clock.advance(DAY);
    if (d <= 14) {
      veteran.views += 1_000; // Day 14: 114,000
      veteran.subs += 10;
    } else if (d <= 21) {
      veteran.views += 2_000; // Day 21: 128,000 (+14k prev week)
      veteran.subs += 10; // +70 subs prev week
    } else {
      veteran.views += 3_000; // Day 28: 149,000 (+21k this week, +50%)
      veteran.subs += 5; // +35 subs this week (-50%)
    }
    if (d === 21) veteran.videos = 13;
    if (d === 28) veteran.videos = 15;
    if (d === 18) await h.send('POST', '/api/channels', { input: newer.id }); // 10 days tracked by Day 28
    if (d > 18) newer.views += 200;
    await h.app.jobs.run('daily');
  }

  const { body } = await h.get('/api/channels/growth');
  const vet = body.channels.find((c: any) => c.id === veteran.id);
  assert.deepEqual(vet.stats.views, {
    total: 149_000,
    thisWeek: 21_000,
    previousWeek: 14_000,
    vsPreviousWeekPct: 50,
  });
  assert.deepEqual(vet.stats.subscribers, {
    total: 1_245,
    thisWeek: 35,
    previousWeek: 70,
    vsPreviousWeekPct: -50,
  });

  const chNew = body.channels.find((c: any) => c.id === newer.id);
  assert.deepEqual(chNew.stats.views, {
    total: 7_000,
    thisWeek: 1_400,
    previousWeek: null,
    vsPreviousWeekPct: null,
  });
});

test('the daily job warns in the job log when the database passes 400 MB of Supabase\'s free 500 MB', async (t) => {
  const MB = 1024 * 1024;
  let size = 399 * MB;
  const h = await startTestApp({ now: '2026-12-18T19:00:00Z', databaseBytes: async () => size });
  t.after(h.close);

  const small = await h.app.jobs.run('daily');
  assert.equal(small.status, 'ok');
  assert.equal(small.detail, null);

  size = 412 * MB;
  h.clock.advance(86_400_000);
  const big = await h.app.jobs.run('daily');
  assert.equal(big.status, 'ok'); // a warning, not a failure
  assert.match(big.detail ?? '', /412 MB of the free 500 MB/);
  const { body } = await h.get('/api/jobs');
  assert.match(body.runs[0].detail, /412 MB/);
});
