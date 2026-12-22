import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, TEST_ENV } from './harness.ts';
import { fakeChannel, fakeVideo, fakeYouTube } from './fake-youtube.ts';

const NOW = '2026-12-20T20:00:00Z'; // noon Pacific
const ENV = { ...TEST_ENV, YOUTUBE_OAUTH_CLIENT_ID: 'desk-client.apps.googleusercontent.com', YOUTUBE_OAUTH_CLIENT_SECRET: 'desk-secret' };
const REPORTS = 'https://youtubeanalytics.googleapis.com/v2/reports';

/** An app whose Google connection answers every YouTube Analytics report with `report`. */
async function app(t: { after: (fn: () => unknown) => void }, report?: unknown, opts: { now?: string; connected?: boolean } = {}) {
  const channel = fakeChannel(1, '@agentdesk');
  const youtube = fakeYouTube([channel], [fakeVideo(channel, '2026-12-10T00:00:00Z', { id: 'mineeeeeeee', views: 50 })]);
  const google = { revoked: false };
  const h = await startTestApp({
    env: ENV, now: opts.now ?? NOW,
    fixtures: (url, init) => {
      if (url.href === 'https://oauth2.googleapis.com/token') {
        return google.revoked ? Response.json({ error: 'invalid_grant' }, { status: 400 }) : { access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 3599 };
      }
      return url.origin + url.pathname === REPORTS ? report : youtube(url, init);
    },
  });
  t.after(h.close);
  if (opts.connected !== false) {
    const start = await h.raw('/api/analytics/connect');
    const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
    const cookie = start.setCookies.find((c) => c.startsWith('yiq_connect='))!.split(';')[0];
    await h.raw(`/api/analytics/callback?code=google-code&state=${state}`, { headers: { cookie } });
  }
  const asked = () => new URL(h.calls.findLast((c) => c.url.startsWith(REPORTS))!.url).searchParams;
  return { h, asked, google };
}

const DAY = 86_400_000;
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const METRICS = ['views', 'engagedViews', 'estimatedMinutesWatched', 'subscribersGained', 'subscribersLost', 'likes', 'comments', 'shares', 'averageViewPercentage'];
const headers = (dimension: string, metrics: string[]) => [
  { name: dimension, dataType: 'STRING', columnType: 'DIMENSION' }, ...metrics.map((name) => ({ name, dataType: 'INTEGER', columnType: 'METRIC' })),
];
/** Daily rows up to and including `last`: `row(daysBefore)` gives the numbers of one day. */
const daily = (last: string, days: number, row: (daysBefore: number) => number[]) => ({
  columnHeaders: headers('day', METRICS), rows: Array.from({ length: days }, (_, i) => [dayOf(Date.parse(last) - i * DAY), ...row(i)]),
});

test('analytics compares the last 28 days with the 28 before, ending at the last day YouTube has counted', async (t) => {
  // Counted up to the 18th (YouTube runs about 2 days late): 28 days of 10 views, then older days of 5.
  const { h, asked } = await app(t, daily('2026-12-18', 57, (i) => (i < 28 ? [10, 8, 20, 2, 1, 3, 1, 0, 50] : [5, 4, 5, 1, 0, 3, 0, 0, 40])));
  const { status, body } = await h.get('/api/my-channel/analytics');
  assert.deepEqual([status, body.connected, body.start, body.end], [200, true, '2026-11-21', '2026-12-18']);
  assert.deepEqual(body.current, {
    views: 280, engagedViews: 224, minutes: 560, subscribersGained: 56, subscribersLost: 28, likes: 84, comments: 28, shares: 0,
    averageViewDuration: 120, averageViewPercentage: 50,
  });
  assert.equal(body.previous.views, 140);
  assert.deepEqual(body.change, {
    views: 100, engagedViews: 100, minutes: 300, subscribersGained: 100, subscribersLost: null, likes: 0, comments: null, shares: null,
    averageViewDuration: 100, averageViewPercentage: 25,
  });
  assert.equal(body.viewsChangeFrom, 'views');
  assert.equal(body.days.length, 28);
  assert.deepEqual([body.days[0].day, body.days[27].day], ['2026-11-21', '2026-12-18']);
  assert.deepEqual(Object.fromEntries(asked()), {
    ids: 'channel==MINE', startDate: '2026-10-23', endDate: '2026-12-20', dimensions: 'day', metrics: METRICS.join(','), sort: 'day', maxResults: '59',
  });
  assert.equal((await h.get('/api/my-channel/analytics?days=3')).status, 400);
});

test('a comparison across 27 August 2026 uses engaged views, because YouTube counts views differently since then', async (t) => {
  // Views doubled on the day of the change, engaged views did not move.
  const { h } = await app(t, daily('2026-09-23', 58, (i) => (i < 28 ? [20, 10, 20, 0, 0, 0, 0, 0, 50] : [10, 10, 20, 0, 0, 0, 0, 0, 50])), { now: '2026-09-25T20:00:00Z' });
  const { body } = await h.get('/api/my-channel/analytics?days=28');
  assert.deepEqual([body.current.views, body.previous.views], [560, 280], 'the totals are still YouTube\'s views');
  assert.deepEqual([body.change.views, body.viewsChangeFrom], [0, 'engagedViews']);
  assert.deepEqual([body.change.averageViewDuration, body.change.averageViewPercentage], [null, null], 'averages per view cannot be compared');
});

test('a channel with no views yet gets empty days and no percentages, not an error', async (t) => {
  const { h } = await app(t, { columnHeaders: headers('day', METRICS) }); // YouTube leaves out "rows" without data
  const { status, body } = await h.get('/api/my-channel/analytics?days=7');
  assert.deepEqual([status, body.end, body.current.views, body.current.averageViewDuration, body.change.views, body.days], [200, '2026-12-17', 0, null, null, []]);
});

test('traffic sources are listed by views', async (t) => {
  const { h, asked } = await app(t, {
    columnHeaders: headers('insightTrafficSourceType', ['views', 'engagedViews', 'estimatedMinutesWatched']), rows: [['YT_SEARCH', 40, 30, 95.5], ['SHORTS', 90, 60, 20]],
  });
  assert.deepEqual((await h.get('/api/my-channel/traffic?days=7')).body, { connected: true, traffic: [
    { from: 'SHORTS', views: 90, engagedViews: 60, minutes: 20 }, { from: 'YT_SEARCH', views: 40, engagedViews: 30, minutes: 95.5 },
  ] });
  assert.deepEqual([asked().get('startDate'), asked().get('endDate')], ['2026-12-14', '2026-12-20']);
});

test('without a Google connection, or when Google ended it, the reply says so instead of showing zeros', async (t) => {
  const none = await app(t, undefined, { connected: false });
  for (const path of ['analytics', 'traffic']) assert.deepEqual((await none.h.get('/api/my-channel/' + path)).body, { connected: false });
  assert.deepEqual((await none.h.get('/api/analytics/connection')).body, { connected: false });

  const ended = await app(t);
  assert.deepEqual((await ended.h.get('/api/analytics/connection')).body, { connected: true, connectedAt: '2026-12-20T20:00:00.000Z' });
  ended.google.revoked = true;
  ended.h.clock.advance(2 * 3_600_000); // past the access token's hour
  assert.deepEqual((await ended.h.get('/api/my-channel/analytics')).body, { connected: false, reconnect: true });
  assert.deepEqual((await ended.h.get('/api/analytics/connection')).body, { connected: false, reconnect: true });
});

test('my videos are the public ones youtubeIQ follows, newest first', async (t) => {
  const { h } = await app(t, undefined, { connected: false });
  await h.send('POST', '/api/channels', { input: '@agentdesk' });
  await h.app.jobs.run('hourly');
  const { body } = await h.get('/api/my-channel/videos');
  assert.deepEqual(body.videos.map((v: any) => [v.id, v.type, v.views]), [['mineeeeeeee', 'long', 50]]);
});
