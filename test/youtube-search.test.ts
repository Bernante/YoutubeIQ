import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, type Responder } from './harness.ts';
import { fakeChannel, fakeVideo, fakeYouTube, type FakeChannel, type FakeVideo } from './fake-youtube.ts';
import { AUTH_ENV, fakeGoogle, sessionCookie, signIn } from './fake-google.ts';

const NOW = '2026-12-18T12:00:00.000Z';
const HOUR = 3_600_000;
const hoursBefore = (h: number) => new Date(Date.parse(NOW) - h * HOUR).toISOString();
const steady = fakeChannel(1, '@steady', 'Steady');
const tiny = fakeChannel(2, '@tiny', 'Tiny');

/** Five older videos at 1,000 views: the channel's usual. */
const usual = (ch: FakeChannel, extra: Partial<FakeVideo> = {}) =>
  Array.from({ length: 5 }, (_, i) => fakeVideo(ch, hoursBefore(1_000 + i), { views: 1_000, likes: 20, ...extra }));

type Found = { videos?: FakeVideo[]; channels?: FakeChannel[] };

/** search.list answers `found`; `searches` records what each search asked YouTube. */
async function setup(all: FakeVideo[], found: Found, opts: { down?: () => boolean; env?: Record<string, string>; who?: { email: string } } = {}) {
  const searches: Record<string, string>[] = [];
  const youtube = fakeYouTube([steady, tiny], all);
  const google = opts.who && fakeGoogle(opts.who);
  const fixtures: Responder = (url, init) => {
    if (url.pathname === '/youtube/v3/search') {
      searches.push(Object.fromEntries(url.searchParams));
      if (opts.down?.()) return new Response(null, { status: 503 });
      const items = url.searchParams.get('type') === 'channel'
        ? (found.channels ?? []).map((c) => ({ id: { channelId: c.id } })) : (found.videos ?? []).map((v) => ({ id: { videoId: v.id } }));
      return { pageInfo: { totalResults: 1000 }, items };
    }
    return google?.(url) ?? youtube(url, init);
  };
  const h = await startTestApp({ now: NOW, fixtures, env: opts.env });
  const search = (query: string) => h.get('/api/outliers/search?' + query);
  const used = async () => [(await h.get('/api/quota')).body.used, (await h.get('/api/keywords/limit')).body.used];
  return { h, search, used, searches };
}

test('a phrase search scores videos from all of YouTube against their own channel, in YouTube\'s order', async (t) => {
  const hit = fakeVideo(steady, hoursBefore(100), { views: 8_000, likes: 200, title: 'Claude agents explained' });
  const unknown = fakeVideo(tiny, hoursBefore(50), { views: 500, likes: 20 }); // Tiny has only this one video: no score
  const short = fakeVideo(steady, hoursBefore(10), { views: 90_000, likes: 2_000, durationSec: 40 });
  const { h, search, searches } = await setup([hit, unknown, short, ...usual(steady)], { videos: [unknown, short, hit] });
  t.after(h.close);
  const { status, body } = await search('q=%20Claude%20%20Agents&kind=video');
  assert.equal(status, 200);
  assert.deepEqual(body.videos.map((v: any) => [v.id, v.outlierScore, v.match, v.tracked]), [[unknown.id, null, 1, false], [hit.id, 8, 2, false]]);
  assert.deepEqual([body.videos[1].vph, body.videos[1].channelTitle, body.videos[1].channelSubscribers], [80, 'Steady', 1_000]);
  assert.deepEqual([body.updatedAt, body.searchesLeft], [NOW, 49]);
  // Like vidIQ: US, English, the past 6 months.
  const { q, regionCode, relevanceLanguage, publishedAfter, maxResults } = searches[0];
  assert.deepEqual({ q, regionCode, relevanceLanguage, publishedAfter, maxResults },
    { q: 'claude agents', regionCode: 'US', relevanceLanguage: 'en', publishedAfter: '2026-06-18T00:00:00.000Z', maxResults: '50' });
});

test('a Shorts search asks for short videos of the past 3 months and shows only Shorts', async (t) => {
  const short = fakeVideo(steady, hoursBefore(10), { views: 3_000, likes: 60, durationSec: 40 });
  const long = fakeVideo(steady, hoursBefore(10), { views: 3_000, likes: 60, durationSec: 220 });
  const { h, search, searches } = await setup([short, long, ...usual(steady, { durationSec: 50 })], { videos: [long, short] });
  t.after(h.close);
  const { body } = await search('q=ai&kind=short');
  assert.deepEqual(body.videos.map((v: any) => [v.id, v.outlierScore]), [[short.id, 3]]);
  assert.deepEqual([searches[0].videoDuration, searches[0].publishedAfter], ['short', '2026-09-18T00:00:00.000Z']);
});

test('filters and exact match work on the results without another search', async (t) => {
  const a = fakeVideo(steady, hoursBefore(100), { views: 8_000, likes: 200, title: 'My Claude Agents setup' });
  const b = fakeVideo(steady, hoursBefore(100), { views: 2_000, likes: 50, title: 'Agents for Claude' });
  const { h, search, used } = await setup([a, b, ...usual(steady)], { videos: [b, a] });
  t.after(h.close);
  const ids = async (query: string) => (await search('kind=video&q=claude+agents' + query)).body.videos.map((v: any) => v.id);
  assert.deepEqual(await ids(''), [b.id, a.id]);
  const spent = await used();
  assert.deepEqual(await ids('&minScore=5'), [a.id]);
  assert.deepEqual(await ids('&exact=1'), [a.id]);
  assert.deepEqual(await ids('&minViews=9000'), []);
  assert.deepEqual(await used(), spent);
  assert.deepEqual([(await search('kind=video&q=%20')).status, (await search('q=ai')).status, (await search('q=ai&kind=video&minViews=x')).status], [400, 400, 400]);
});

test('a phrase search costs 100 units + 2 per channel + 1, once in 24 hours, even when asked twice at the same moment', async (t) => {
  const vids = [fakeVideo(steady, hoursBefore(9), { views: 10 }), fakeVideo(tiny, hoursBefore(9), { views: 10 })];
  const { h, search, used } = await setup([...vids, ...usual(steady)], { videos: vids });
  t.after(h.close);
  await Promise.all([search('q=ai&kind=video'), search('q=AI&kind=video&minViews=5')]);
  // 100 search, 1 videos.list, 1 channels.list, 2 uploads lists, 1 videos.list for the other uploads of both channels together.
  assert.deepEqual(await used(), [105, 1]);
  h.clock.advance(10 * HOUR);
  await search('q=ai&kind=video');
  assert.deepEqual(await used(), [105, 1]);
  h.clock.advance(15 * HOUR);
  await search('q=ai&kind=video');
  assert.equal((await used())[1], 1); // a new search, on the new day's count
});

test('an older result is compared with the videos just before it, however many came after', async (t) => {
  // 70 newer videos at 50,000 views; when the hit came out, the channel got 1,000.
  const newer = Array.from({ length: 70 }, (_, i) => fakeVideo(steady, hoursBefore(10 + i), { views: 50_000, likes: 900 }));
  const hit = fakeVideo(steady, hoursBefore(500), { views: 20_000, likes: 400 });
  const before = Array.from({ length: 12 }, (_, i) => fakeVideo(steady, hoursBefore(600 + i), { views: 1_000, likes: 20 }));
  const shorts = Array.from({ length: 60 }, (_, i) => fakeVideo(steady, hoursBefore(510 + i), { views: 7, durationSec: 30 }));
  const { h, search, used } = await setup([...newer, hit, ...before, ...shorts], { videos: [hit] });
  t.after(h.close);
  assert.equal((await search('q=ai&kind=video')).body.videos[0].outlierScore, 20);
  // 100 search + 1 video + 1 channel + 2 pages of its long videos + 1 for the 9 videos before the hit.
  assert.deepEqual(await used(), [105, 1]);
});

test('a channel whose list breaks off halfway gets no scores, rather than wrong ones', async (t) => {
  const newer = Array.from({ length: 60 }, (_, i) => fakeVideo(steady, hoursBefore(10 + i), { views: 50_000, likes: 900 }));
  const hit = fakeVideo(steady, hoursBefore(500), { views: 20_000, likes: 400 });
  const youtube = fakeYouTube([steady], [...newer, hit]);
  const h = await startTestApp({ now: NOW, fixtures: (url, init) => {
    if (url.pathname.endsWith('/search')) return { items: [{ id: { videoId: hit.id } }] };
    if (url.searchParams.get('pageToken')) return new Response(null, { status: 500 });
    return youtube(url, init);
  } });
  t.after(h.close);
  assert.equal((await h.get('/api/outliers/search?q=ai&kind=video')).body.videos[0].outlierScore, null);
});

test('one channel whose uploads can\'t be read only loses its scores', async (t) => {
  const hit = fakeVideo(steady, hoursBefore(100), { views: 8_000, likes: 200 });
  const other = fakeVideo(tiny, hoursBefore(100), { views: 8_000, likes: 200 });
  const youtube = fakeYouTube([steady, tiny], [hit, other, ...usual(steady), ...usual(tiny)]);
  const h = await startTestApp({ now: NOW, fixtures: (url, init) => {
    if (url.pathname.endsWith('/search')) return { items: [hit, other].map((v) => ({ id: { videoId: v.id } })) };
    if (url.searchParams.get('playlistId') === 'UULF' + tiny.id.slice(2)) return new Response(null, { status: 404 });
    return youtube(url, init);
  } });
  t.after(h.close);
  const { body } = await h.get('/api/outliers/search?q=ai&kind=video');
  assert.deepEqual(body.videos.map((v: any) => v.outlierScore), [8, null]);
});

test('all searches share the 50 a day; a search YouTube fails is given back', async (t) => {
  let down = true;
  const { h, search, used } = await setup([], { videos: [] }, { down: () => down });
  t.after(h.close);
  assert.equal((await search('q=ai&kind=video')).status, 502);
  assert.equal((await h.get('/api/channels/search?q=ai')).status, 502);
  assert.equal((await used())[1], 0);
  down = false;
  for (let i = 0; i < 49; i++) await h.get(`/api/rank?video=AAAAAAAAAAA&keyword=term${i}`);
  assert.equal((await h.get('/api/channels/search?q=ai')).status, 200);
  for (const path of ['/api/outliers/search?q=ai&kind=video', '/api/channels/search?q=more']) {
    const over = await h.get(path);
    assert.equal(over.status, 429);
    assert.match(over.body.error, /All 50 .*searches/);
  }
  assert.equal((await h.get('/api/channels/search?q=ai')).status, 200); // searched today already
});

test('finding a channel by name lists matches with their numbers; adding one marks it tracked', async (t) => {
  const { h, used } = await setup([], { channels: [tiny, steady] });
  t.after(h.close);
  const find = async () => (await h.get('/api/channels/search?q=Tiny')).body;
  const first = await find();
  assert.deepEqual(first.channels.map((c: any) => [c.id, c.title, c.handle, c.subscribers, c.views, c.videoCount, c.tracked]), [
    [tiny.id, 'Tiny', '@tiny', 2_000, 100_000, 20, false], [steady.id, 'Steady', '@steady', 1_000, 50_000, 10, false],
  ]);
  assert.deepEqual([first.updatedAt, first.searchesLeft, await used()], [NOW, 49, [101, 1]]);
  assert.equal((await h.send('POST', '/api/channels', { input: tiny.id })).status, 201);
  assert.deepEqual((await find()).channels.map((c: any) => c.tracked), [true, false]);
  assert.deepEqual(await used(), [102, 1]); // only the add cost a unit
  assert.equal((await h.get('/api/channels/search?q=%20')).status, 400);
});

test('members may search for outliers and channels', async (t) => {
  const who = { email: 'member@gmail.com' };
  const { h } = await setup([], { videos: [], channels: [tiny] }, { env: AUTH_ENV as Record<string, string>, who });
  t.after(h.close);
  const cookie = sessionCookie(await signIn(h))!;
  for (const path of ['/api/outliers/search?q=ai&kind=video', '/api/channels/search?q=ai']) {
    assert.equal((await h.raw(path, { headers: { cookie } })).status, 200, path);
  }
});

test('a phrase that looks like another search\'s cache name is its own search', async (t) => {
  const { h, search } = await setup([], { videos: [], channels: [tiny] });
  t.after(h.close);
  for (const q of ['ai', 'ai:scored', 'ai:stats']) {
    assert.equal((await search('kind=video&q=' + q)).status, 200, q);
    assert.deepEqual((await h.get('/api/channels/search?q=' + q)).body.channels?.map((c: any) => c.id), [tiny.id], q);
  }
});

test('at a month\'s end the window starts on the last day of the shorter month', async (t) => {
  const { h, search, searches } = await setup([], { videos: [] });
  t.after(h.close);
  h.clock.set('2026-08-31T12:00:00Z');
  await search('q=ai&kind=video');
  h.clock.set('2026-05-31T12:00:00Z');
  await search('q=other&kind=short');
  assert.deepEqual(searches.map((s) => s.publishedAfter), ['2026-02-28T00:00:00.000Z', '2026-02-28T00:00:00.000Z']);
});
