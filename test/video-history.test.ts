import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp } from './harness.ts';
import { fakeChannel, fakeVideo, fakeYouTube } from './fake-youtube.ts';

const ID = 'oTsIa7hxnzc';
const NOW = '2026-12-20T06:20:00.000Z';
const HOUR = 3_600_000;

/** An app that follows one channel whose video came out 2 hours ago with 700 views, checked once. */
async function app(t: { after: (fn: () => unknown) => void }) {
  const channel = fakeChannel(1, '@rival');
  const h = await startTestApp({ now: NOW, fixtures: fakeYouTube([channel], [fakeVideo(channel, '2026-12-20T04:20:00Z', { id: ID, views: 700, likes: 20, comments: 1 })]) });
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: '@rival' });
  await h.app.jobs.run('hourly');
  return h;
}

test("a followed video's history is our own view checks, cut to the chart tab", async (t) => {
  const h = await app(t);
  h.clock.advance(30 * HOUR);
  await h.app.jobs.run('hourly');
  const points = async (period: string) => (await h.get(`/api/videos/${ID}/history?period=${period}`)).body.points;
  assert.deepEqual((await points('24h')).map((p: any) => [p.at, p.views]), [[NOW, 700]]);
  assert.deepEqual((await points('all')).map((p: any) => p.at), [NOW, '2026-12-21T12:20:00.000Z']);
  assert.equal((await h.get(`/api/videos/${ID}/history?period=1y`)).status, 400);
  assert.equal((await h.get('/api/videos/bbbbbbbbbbb/history')).status, 404);
});

test('a page of cards gets the numbers of the videos we follow, 1 to 50 at a time', async (t) => {
  const h = await app(t);
  const { status, body } = await h.get(`/api/videos/details?ids=${ID},bbbbbbbbbbb`);
  assert.deepEqual([status, body.videos.map((v: any) => [v.id, v.views, v.engagementRate])], [200, [[ID, 700, 0.03]]]);
  for (const ids of ['', 'nope', Array.from({ length: 51 }, (_, i) => `video${String(i).padStart(6, '0')}`).join(',')]) {
    assert.equal((await h.get(`/api/videos/details?ids=${ids}`)).status, 400);
  }
});

const DAY = 24 * HOUR;
const picture = (text: string) => 'data:image/jpeg;base64,' + Buffer.from(text).toString('base64');

/** An app that follows one video whose title, views and thumbnail a test can change. The picture's address never changes, as on YouTube. */
async function changing(t: { after: (fn: () => unknown) => void }) {
  const channel = fakeChannel(1, '@rival'), video = fakeVideo(channel, '2026-12-20T04:20:00Z', { id: ID, title: 'First title', views: 100 });
  const youtube = fakeYouTube([channel], [video]);
  const thumb = { body: 'one', etag: '"1"', down: false };
  const h = await startTestApp({ now: NOW, fixtures: (url, init) => {
    if (url.hostname !== 'i.ytimg.example') return youtube(url, init);
    if (thumb.down) return new Response('busy', { status: 503 });
    if (new Headers(init?.headers).get('if-none-match') === thumb.etag) return new Response(null, { status: 304 });
    return new Response(thumb.body, { headers: { etag: thumb.etag, 'content-type': 'image/jpeg' } });
  } });
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: '@rival' });
  const check = () => h.app.jobs.run('hourly');
  /** One view check an hour, each finding `perHour` new views. */
  const hours = async (count: number, perHour: number) => {
    for (let i = 0; i < count; i++) { h.clock.advance(HOUR); video.views += perHour; await check(); }
  };
  const changes = async () => (await h.get(`/api/videos/${ID}/changes`)).body;
  await check();
  return { h, video, thumb, check, hours, changes };
}

test('title and thumbnail changes come from our own checks, newest first, with what was there before', async (t) => {
  const { h, video, thumb, hours, changes } = await changing(t);
  assert.deepEqual(await changes(), { changes: [], since: { title: NOW, thumbnail: NOW } }, 'the first look is the start, not a change');

  video.title = 'Second title';
  await hours(1, 10);
  Object.assign(thumb, { body: 'two', etag: '"2"' });
  await hours(1, 10);
  thumb.etag = '"3"'; // YouTube served the same picture anew
  await hours(1, 10);
  assert.deepEqual((await changes()).changes.map(({ vphChange, ...c }: any) => c), [
    { kind: 'thumbnail', changedAt: '2026-12-20T08:20:00.000Z', before: picture('one'), after: picture('two') },
    { kind: 'title', changedAt: '2026-12-20T07:20:00.000Z', before: 'First title', after: 'Second title' },
  ]);
  assert.equal((await h.get('/api/videos/bbbbbbbbbbb/changes')).status, 404);
});

test('a change shows how views per hour moved, once there are checks on both sides', async (t) => {
  const { video, hours, changes } = await changing(t);
  await hours(3, 100);
  video.title = 'Second title';
  await hours(1, 500); // this hour is part old title, part new
  assert.equal((await changes()).changes[0].vphChange, null);
  await hours(3, 150);
  assert.equal((await changes()).changes[0].vphChange, 50);
});

test('a video already slowing down is compared with where it was heading', async (t) => {
  // Checked every 12 hours; views per hour halve every 24. Mean before: 281.7, heading for 281.7 x 2^(-0.6 x 60h/24h) = 99.6
  // by the middle of the checks after the change. Those get 150, so up 51% (against the plain mean it would be down 47%).
  const { h, video, check, changes } = await changing(t);
  const half = async (perHour: number) => { h.clock.advance(12 * HOUR); video.views += Math.round(perHour * 12); await check(); };
  for (const perHour of [565.7, 400, 282.8, 200, 141.4, 100]) await half(perHour);
  video.title = 'Second title';
  for (const perHour of [100, 150, 150]) await half(perHour);
  assert.equal((await changes()).changes[0].vphChange, 51);
});

test('changes are kept 30 days; the current title and thumbnail stay as the start', async (t) => {
  const { h, video, check, hours, changes } = await changing(t);
  video.title = 'Second title';
  await hours(1, 10);
  h.clock.advance(29 * DAY);
  await h.app.jobs.run('daily');
  assert.equal((await changes()).changes.length, 1);
  h.clock.advance(2 * DAY);
  await check();
  await h.app.jobs.run('daily');
  assert.deepEqual(await changes(), { changes: [], since: { title: '2026-12-21T07:20:00.000Z', thumbnail: '2026-12-21T07:20:00.000Z' } });
  video.title = 'Third title';
  h.clock.advance(DAY); // a video this old is checked once a day
  await check();
  assert.deepEqual((await changes()).changes.map((c: any) => [c.before, c.after]), [['Second title', 'Third title']]);
});

test('when no thumbnail can be read, the view checks are saved and the job says so', async (t) => {
  const { h, video, thumb, changes } = await changing(t);
  thumb.down = true;
  video.title = 'Second title';
  video.views = 900;
  h.clock.advance(HOUR);
  const run = await h.app.jobs.run('hourly');
  assert.deepEqual([run.status, run.detail], ['error', 'View checks: No thumbnail could be read (HTTP 503).']);
  assert.equal((await changes()).changes.length, 1);
  assert.equal((await h.get(`/api/videos/${ID}/history`)).body.points.at(-1).views, 900);
});
