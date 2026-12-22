import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp } from './harness.ts';
import { fakeChannel, fakeVideo, fakeYouTube, type FakeChannel, type FakeVideo } from './fake-youtube.ts';

const NOW = '2026-12-18T12:00:00.000Z';
const HOUR = 3_600_000;
const hoursBefore = (h: number) => new Date(Date.parse(NOW) - h * HOUR).toISOString();
const a = fakeChannel(1, '@a', 'A'), b = fakeChannel(200, '@b', 'B');
/** Six older videos: the channel's usual. */
const usual = (ch: FakeChannel, views: number, extra: Partial<FakeVideo> = {}) =>
  Array.from({ length: 6 }, (_, i) => fakeVideo(ch, hoursBefore(1_000 + i), { views, likes: views / 50, ...extra }));

async function setup(uploads: FakeVideo[], opts: { charts?: Record<string, FakeVideo[]>; found?: FakeVideo[]; down?: (url: URL) => boolean } = {}) {
  const youtube = fakeYouTube([a, b], uploads, { all: [], 28: [], 24: [], ...opts.charts });
  const asked: string[] = [];
  const h = await startTestApp({ now: NOW, fixtures: (url, init) => {
    if (opts.down?.(url)) return new Response('{}', { status: 503 });
    if (url.pathname !== '/youtube/v3/search') return youtube(url, init);
    asked.push(url.searchParams.get('q')!);
    return { items: (opts.found ?? []).map((v) => ({ id: { videoId: v.id }, snippet: { channelId: v.channelId } })) };
  } });
  const used = async () => [(await h.get('/api/quota')).body.used, (await h.get('/api/keywords/limit')).body.used];
  return { h, asked, used };
}
const scores = (body: any) => body.videos.map((v: any) => [v.id, v.outlierScore]);

test('Trending shows the videos of YouTube\'s charts, highest outlier score first', async (t) => {
  const fast = fakeVideo(b, hoursBefore(10), { views: 90_000, likes: 2_000 }); // the usual of B: 1.5x
  const hit = fakeVideo(a, hoursBefore(20), { views: 9_000, likes: 200 }); // nine times the usual of A
  const short = fakeVideo(a, hoursBefore(5), { views: 6_000, likes: 200, durationSec: 40 });
  const { h } = await setup([fast, hit, short, ...usual(b, 60_000), ...usual(a, 1_000), ...usual(a, 2_000, { durationSec: 30 })], { charts: { all: [fast], 28: [hit, short] } });
  t.after(h.close);
  await h.app.jobs.run('hourly');
  const { status, body } = await h.get('/api/trending?kind=video');
  assert.equal(status, 200);
  assert.deepEqual(scores(body), [[hit.id, 9], [fast.id, 1.5]]);
  assert.equal(body.updatedAt, NOW);
  assert.deepEqual(scores((await h.get('/api/trending?kind=short')).body), [[short.id, 3]]);
  assert.deepEqual(scores((await h.get('/api/trending?kind=video&sort=vph')).body).map(([id]: string[]) => id), [fast.id, hit.id]);
  assert.deepEqual(scores((await h.get('/api/trending?kind=video&minSubs=100000')).body), [[fast.id, 1.5]]);
  assert.equal((await h.get('/api/trending?kind=all')).status, 400);
});

test('Trending spends no search, scores each video once a day, and the score follows the views', async (t) => {
  const hit = fakeVideo(a, hoursBefore(20), { views: 9_000, likes: 200 });
  const { h, used } = await setup([hit, ...usual(a, 1_000)], { charts: { all: [hit] } });
  t.after(h.close);
  await h.app.jobs.run('hourly');
  const [before] = await used();
  await h.get('/api/trending?kind=video');
  const [after, searches] = await used();
  assert.deepEqual([after - before, searches], [4, 0]); // the chart videos, their channels, one uploads list, the videos compared with
  await h.get('/api/trending?kind=video&sort=views');
  assert.equal((await used())[0], after);
  hit.views = 12_000;
  h.clock.advance(HOUR);
  await h.app.jobs.run('hourly');
  assert.deepEqual(scores((await h.get('/api/trending?kind=video')).body), [[hit.id, 12]]);
});

test('a channel YouTube could not answer for goes without a score only until the next look', async (t) => {
  const hit = fakeVideo(a, hoursBefore(20), { views: 9_000, likes: 200 });
  let down = true;
  const { h } = await setup([hit, ...usual(a, 1_000)], { charts: { all: [hit] }, down: (url) => down && url.searchParams.get('playlistId')?.startsWith('UULF') === true });
  t.after(h.close);
  await h.app.jobs.run('hourly');
  assert.deepEqual(scores((await h.get('/api/trending?kind=video')).body), [[hit.id, null]]);
  down = false;
  assert.deepEqual(scores((await h.get('/api/trending?kind=video')).body), [[hit.id, 9]]);
});

test('Trending scores the 60 fastest videos and leaves the rest out', async (t) => {
  const many = Array.from({ length: 70 }, (_, i) => fakeVideo(a, hoursBefore(10), { views: 1_000 + i * 100, likes: 100 }));
  const { h } = await setup(many, { charts: { all: many } });
  t.after(h.close);
  await h.app.jobs.run('hourly');
  const { body } = await h.get('/api/trending?kind=video&sort=views');
  assert.deepEqual([body.videos.length, body.videos.at(-1).views], [60, 2_000]);
});

test('Similar searches a video\'s title words and first tags, and leaves the video itself out', async (t) => {
  const video = fakeVideo(a, hoursBefore(100), { views: 500, title: 'How I built 5 AI Agents! | Claude - Code #shorts', tags: ['AI agents', 'n8n', 'no-code', 'fourth'] });
  const other = fakeVideo(b, hoursBefore(50), { views: 8_000, likes: 200 });
  const { h, asked, used } = await setup([video, other, ...usual(b, 1_000)], { found: [video, other] });
  t.after(h.close);
  const { status, body } = await h.get('/api/outliers/similar?video=' + video.id);
  assert.equal(status, 200);
  assert.deepEqual(asked, ['how i built 5 ai agents claude code|ai agents|n8n|no code']);
  assert.deepEqual([body.title, scores(body), body.searchesLeft], [video.title, [[other.id, 8]], 99]);
  const before = await used();
  await h.get('/api/outliers/similar?video=https://youtu.be/' + video.id);
  assert.deepEqual(await used(), before);
});

test('Similar uses the hashtags of a title that has nothing else; a video without any words says so', async (t) => {
  const tagged = fakeVideo(a, hoursBefore(100), { title: '#ai #shorts', tags: [], durationSec: 30 }), wordless = fakeVideo(a, hoursBefore(90), { title: '🔥🔥', tags: [] });
  const { h, asked } = await setup([tagged, wordless]);
  t.after(h.close);
  assert.equal((await h.get('/api/outliers/similar?video=' + tagged.id)).status, 200);
  assert.deepEqual(asked, ['ai shorts']);
  const { status, body } = await h.get('/api/outliers/similar?video=' + wordless.id);
  assert.deepEqual([status, body.error], [400, 'This video has no words in its title or tags to search for.']);
});

test('Similar on a Short looks for Shorts; an unknown video or link is refused without a search', async (t) => {
  const short = fakeVideo(a, hoursBefore(100), { views: 500, title: 'Quick tip', durationSec: 30 });
  const [long, like] = [fakeVideo(b, hoursBefore(50), { views: 8_000 }), fakeVideo(b, hoursBefore(50), { views: 8_000, durationSec: 50 })];
  const { h, used } = await setup([short, long, like], { found: [short, long, like] });
  t.after(h.close);
  assert.deepEqual((await h.get('/api/outliers/similar?video=' + short.id)).body.videos.map((v: any) => v.id), [like.id]);
  assert.equal((await h.get('/api/outliers/similar?video=AAAAAAAAAAA')).status, 404);
  assert.equal((await h.get('/api/outliers/similar?video=nope')).status, 400);
  assert.equal((await used())[1], 1);
});
