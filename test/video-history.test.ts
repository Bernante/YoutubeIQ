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
