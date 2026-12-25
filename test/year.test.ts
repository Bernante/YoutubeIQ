import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, TEST_ENV } from './harness.ts';
import { connectChannel } from './fake-google.ts';
import { fakeChannel, fakeVideo, fakeYouTube, type FakeChannel, type FakeVideo } from './fake-youtube.ts';

const REPORTS = 'https://youtubeanalytics.googleapis.com/v2/reports';
const SCOPES = 'https://www.googleapis.com/auth/yt-analytics.readonly https://www.googleapis.com/auth/youtube.force-ssl';

/** What one day on the stand-in Analytics gave my channel, and one video on a day. */
type Life = { day: string; views?: number; minutes?: number; gained?: number; lost?: number };
type Watched = { day: string; video: string; views: number; minutes?: number };
type Google = { life?: Life[]; watched?: Watched[]; ended?: boolean; fails?: 'day' | 'video' };

/** YouTube Analytics as its documentation describes the reports by day and by video. */
function analytics(google: Google, q: URLSearchParams): unknown {
  const dimensions = q.get('dimensions')!.split(','), metrics = q.get('metrics')!.split(','), by = dimensions.join();
  if (google.fails === by) return new Response('', { status: 500 });
  const inside = (r: { day: string }) => r.day >= q.get('startDate')! && r.day <= q.get('endDate')!;
  const answer = (rows: Record<string, unknown>[]) => ({ columnHeaders: [...dimensions, ...metrics].map((name) => ({ name })), rows: rows.map((r) => [...dimensions, ...metrics].map((name) => r[name] ?? 0)) });
  if (by === 'day') return answer((google.life ?? []).filter(inside).map((r) => ({ day: r.day, views: r.views, estimatedMinutesWatched: r.minutes, subscribersGained: r.gained, subscribersLost: r.lost })));
  if (by !== 'video') return answer([]);
  if (q.get('sort') !== '-views' || !(Number(q.get('maxResults')) <= 200)) return new Response('', { status: 400 }); // YouTube's own rule for this report
  const videos = new Map<string, { video: string; views: number; estimatedMinutesWatched: number }>();
  for (const w of (google.watched ?? []).filter(inside)) {
    const v = videos.get(w.video) ?? { video: w.video, views: 0, estimatedMinutesWatched: 0 };
    videos.set(w.video, { ...v, views: v.views + w.views, estimatedMinutesWatched: v.estimatedMinutesWatched + (w.minutes ?? 0) });
  }
  return answer([...videos.values()].sort((a, b) => b.views - a.views).slice(0, Number(q.get('maxResults'))));
}

async function app(t: TestContext, now: string, channel: FakeChannel, videos: FakeVideo[], google: Google = {}) {
  const youtube = fakeYouTube([channel], videos);
  const h = await startTestApp({
    env: { ...TEST_ENV, YOUTUBE_OAUTH_CLIENT_ID: 'desk-client', YOUTUBE_OAUTH_CLIENT_SECRET: 'desk-secret' }, now,
    fixtures: (url, init) => {
      if (url.href === 'https://oauth2.googleapis.com/token') return google.ended ? Response.json({ error: 'invalid_grant' }, { status: 400 }) : { access_token: 'access', refresh_token: 'refresh', expires_in: 3599, scope: SCOPES };
      if (url.origin + url.pathname === REPORTS) return analytics(google, url.searchParams);
      return youtube(url.searchParams.get('mine') ? new URL(url.href.replace('mine=true', 'id=' + channel.id)) : url, init);
    },
  });
  t.after(h.close);
  return h;
}
const agentDesk = (over: Partial<FakeChannel> = {}): FakeChannel => ({ ...fakeChannel(1, '@agentdesk', 'Agent Desk'), subs: 19, views: 0, created: '2025-06-01T00:00:00Z', ...over });
const NOW = '2027-03-20T20:00:00Z'; // YouTube has counted up to about Mar 18

test("the year's numbers are those YouTube Analytics counted in that year, not our own store", async (t) => {
  const channel = agentDesk({ views: 5000 });
  const h = await app(t, NOW, channel, [fakeVideo(channel, '2026-11-10T12:00:00Z')], { life: [
    { day: '2026-11-10', views: 100, minutes: 90, gained: 3 }, { day: '2026-12-31', views: 300, minutes: 1200, gained: 5, lost: 2 },
    { day: '2027-01-01', views: 900, minutes: 60, gained: 1, lost: 4 }, { day: '2027-03-18', views: 50 },
  ] });
  await connectChannel(h);
  const { status, body } = await h.get('/api/year?year=2026');
  assert.equal(status, 200);
  assert.deepEqual([body.channel.title, body.year, body.years, body.connected], ['Agent Desk', 2026, [2027, 2026], true]);
  assert.deepEqual(body.counted, { start: '2026-01-01', end: '2026-12-31' });
  assert.deepEqual(body.numbers, { views: 400, hours: 21.5, gained: 8, lost: 2, best: { month: '2026-12', views: 300 } });
  assert.deepEqual(body.months.map((m: any) => m.views), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 100, 300]);
  const now = (await h.get('/api/year')).body; // the year it is
  assert.deepEqual([now.year, now.counted, now.numbers.views, now.numbers.gained, now.numbers.lost], [2027, { start: '2027-01-01', end: '2027-03-18' }, 950, 1, 4]);
  assert.deepEqual(now.months.map((m: any) => m.views), [900, 0, 50, ...Array(9).fill(null)], 'a month that has not begun is not 0');
});

test('the best video of the year is my public video with the most views in that year', async (t) => {
  const channel = agentDesk(), old = '2026-11-10T12:00:00Z';
  const [a, b, hidden] = [fakeVideo(channel, old, { title: 'A' }), fakeVideo(channel, old, { title: 'B', views: 1 }), fakeVideo(channel, old, { title: 'Secret', privacy: 'private' })];
  const google: Google = { life: [{ day: '2026-12-01', views: 900 }], watched: [
    { day: '2026-12-01', video: a.id, views: 200, minutes: 30 }, { day: '2026-12-02', video: b.id, views: 300, minutes: 90 }, { day: '2027-01-05', video: a.id, views: 5000 },
    { day: '2026-12-03', video: hidden.id, views: 400 },
  ] };
  const h = await app(t, NOW, channel, [a, b, hidden], google);
  await connectChannel(h);
  const { body } = await h.get('/api/year?year=2026');
  assert.deepEqual(body.video, { id: b.id, title: 'B', thumbnail: `https://i.ytimg.com/${b.id}.jpg`, views: 300, hours: 1.5 });
  assert.match(body.videoNote, /private, unlisted or deleted/);
  assert.ok(!JSON.stringify(body).includes('Secret'));
  assert.deepEqual([(await h.get('/api/year?year=2027')).body.video.id, (await h.get('/api/year?year=2027')).body.videoNote], [a.id, null]);
});

test('uploads are counted by the day they came out in Manila, long videos and Shorts apart', async (t) => {
  const channel = agentDesk();
  const h = await app(t, NOW, channel, [
    fakeVideo(channel, '2026-11-10T12:00:00Z'), fakeVideo(channel, '2026-12-31T15:00:00Z', { durationSec: 40 }),
    fakeVideo(channel, '2026-12-31T17:00:00Z'), // Jan 1 in Manila
    fakeVideo(channel, '2026-12-01T12:00:00Z', { privacy: 'unlisted' }),
  ]);
  const { body } = await h.get('/api/year?year=2026');
  assert.deepEqual(body.uploads, { total: 2, long: 1, shorts: 1, until: '2026-12-31' });
  assert.deepEqual(body.months.map((m: any) => m.uploads), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1]);
  const now = (await h.get('/api/year?year=2027')).body.uploads;
  assert.deepEqual([now.total, now.until], [1, '2027-03-21']);
});

test('without the connection there are no numbers but the reason, and what is public still shows', async (t) => {
  const channel = agentDesk({ views: 1234 }), google: Google = {};
  const h = await app(t, NOW, channel, [fakeVideo(channel, '2027-02-01T12:00:00Z', { title: 'Hello' })], google);
  let { body } = await h.get('/api/year');
  assert.deepEqual([body.connected, body.numbers, body.video, body.counted, body.uploads.total], [false, null, null, null, 1]);
  assert.ok(body.months.every((m: any) => m.views === null));
  assert.match(body.why, /not connected to Google/);
  assert.equal(body.videoNote, null, 'one reason is enough');
  assert.equal(body.journey.first.title, 'Hello');
  assert.deepEqual(body.journey.views[0], { at: 100, reached: true, on: null });
  await connectChannel(h);
  google.life = [{ day: '2027-02-01', views: 10 }];
  assert.equal((await h.get('/api/year')).body.numbers.views, 10);
  await h.send('DELETE', '/api/analytics/connection');
  assert.equal((await h.get('/api/year')).body.numbers, null, 'gone with the connection');
});

test('a year YouTube has not counted a day of has no numbers, and in January the page opens on the year before', async (t) => {
  const channel = agentDesk(), h = await app(t, '2027-01-01T20:00:00Z', channel, [fakeVideo(channel, '2026-12-06T12:00:00Z')], { life: [{ day: '2026-12-29', views: 40 }] });
  await connectChannel(h);
  const old = (await h.get('/api/year')).body, fresh = (await h.get('/api/year?year=2027')).body;
  assert.deepEqual([old.year, old.numbers.views, old.counted.end], [2026, 40, '2026-12-29'], 'not all of it yet');
  assert.deepEqual([fresh.numbers, fresh.counted, fresh.connected], [null, null, true]);
  assert.match(fresh.why, /has not counted a day of 2027 yet/);
  assert.equal((await h.get('/api/year?year=2025')).status, 400);
  assert.equal((await h.get('/api/year?year=x')).status, 400);
});

test('the year goes to the last day YouTube has counted, however late it is, unless nobody watched for a week', async (t) => {
  for (const [day, end] of [['2027-03-15', '2027-03-15'], ['2027-02-01', '2027-03-17']]) {
    const h = await app(t, NOW, agentDesk(), [], { life: [{ day, views: 10 }] });
    await connectChannel(h);
    assert.equal((await h.get('/api/year')).body.counted.end, end);
  }
});

test('a channel without a video or a view has an empty year, not an error', async (t) => {
  const h = await app(t, NOW, agentDesk(), []);
  await connectChannel(h);
  const { status, body } = await h.get('/api/year');
  assert.deepEqual([status, body.years, body.numbers, body.video], [200, [2027], { views: 0, hours: 0, gained: 0, lost: 0, best: null }, null]);
  assert.match(body.videoNote, /no video with views/);
  assert.deepEqual(body.journey, { first: null, views: [100, 1000, 10_000].map((at) => ({ at, reached: false, on: null })), count: 0, best: [], counted: true });
});

test('a report that fails says so and does not take the rest along', async (t) => {
  const channel = agentDesk(), google: Google = { life: [{ day: '2027-02-01', views: 10 }], fails: 'video' };
  const h = await app(t, NOW, channel, [fakeVideo(channel, '2027-02-01T12:00:00Z')], google);
  await connectChannel(h);
  let { body } = await h.get('/api/year');
  assert.deepEqual([body.numbers.views, body.video], [10, null]);
  assert.match(body.videoNote, /answered 500/);
  google.fails = undefined;
  body = (await h.get('/api/year')).body;
  assert.match(body.videoNote, /no video with views in 2027/);
  const asked = h.calls.length;
  await h.get('/api/year');
  assert.equal(h.calls.length, asked, 'kept: the page asks Google and YouTube nothing');
});

test('the journey: first video, first 100, 1,000 and 10,000 views with their day, and the best days', async (t) => {
  const channel = agentDesk({ views: 2600 }), first = fakeVideo(channel, '2026-12-05T17:00:00Z', { title: 'The first' });
  const day = (n: number, views: number): Life => ({ day: `2026-12-${String(n).padStart(2, '0')}`, views });
  const h = await app(t, NOW, channel, [fakeVideo(channel, '2026-12-09T12:00:00Z'), first, fakeVideo(channel, '2025-01-01T12:00:00Z', { privacy: 'private' })],
    { life: [day(6, 60), day(7, 40), day(8, 0), day(9, 700), day(10, 200), day(11, 300), day(12, 300), day(13, 90), day(14, 90)] });
  await connectChannel(h);
  const { journey, years } = (await h.get('/api/year')).body;
  assert.deepEqual(journey.first, { id: first.id, title: 'The first', day: '2026-12-06' }); // Manila's day
  assert.deepEqual(journey.views, [{ at: 100, reached: true, on: '2026-12-07' }, { at: 1000, reached: true, on: '2026-12-10' }, { at: 10_000, reached: false, on: null }]);
  assert.equal(journey.count, 2600);
  assert.deepEqual(journey.best, [{ day: '2026-12-09', views: 700 }, { day: '2026-12-11', views: 300 }], 'one best day for every 7 days with views, at most 3');
  assert.deepEqual(years, [2027, 2026]);
});

test('later firsts show once they are reached', async (t) => {
  const h = await app(t, NOW, agentDesk({ views: 120_000 }), []);
  assert.deepEqual((await h.get('/api/year')).body.journey.views.map((v: any) => v.at), [100, 1000, 10_000, 100_000]);
});
