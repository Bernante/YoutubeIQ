import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp } from './harness.ts';
import { fakeChannel, fakeVideo, fakeYouTube, type FakeChannel, type FakeVideo } from './fake-youtube.ts';
import { AUTH_ENV, fakeGoogle, sessionCookie, signIn } from './fake-google.ts';

const NOW = '2026-12-18T12:00:00.000Z';
const HOUR = 3_600_000;
const hoursBefore = (h: number) => new Date(Date.parse(NOW) - h * HOUR).toISOString();

const small = { ...fakeChannel(1, '@small', 'Small'), subs: 99_999, country: 'US', created: '2026-03-01T00:00:00Z' };
const big = { ...fakeChannel(2, '@big', 'Big'), subs: 100_000 };
const calm = fakeChannel(3, '@calm', 'Calm');
const tiny = fakeChannel(4, '@tiny', 'Tiny');
const mine = fakeChannel(5, '@AgentDesk', 'Agent Desk');

/** Five older videos at 1,000 views: the channel's usual, so a video with 5,000 views scores 5x. */
const usual = (ch: FakeChannel, extra: Partial<FakeVideo> = {}) => Array.from({ length: 5 }, (_, i) => fakeVideo(ch, hoursBefore(1_000 + i), { views: 1_000, likes: 20, ...extra }));
const hit = (ch: FakeChannel, views: number, extra: Partial<FakeVideo> = {}) => fakeVideo(ch, hoursBefore(100), { views, likes: views / 50, ...extra });

/** YouTube finds `results[phrase]` for a video search. `calls()` is what YouTube was asked since the last time. */
async function setup(t: { after: (fn: () => unknown) => void }, results: Record<string, FakeVideo[]>, opts: { env?: Record<string, string>; who?: { email: string } } = {}) {
  const channels = [small, big, calm, tiny, mine];
  const youtube = fakeYouTube(channels, [...Object.values(results).flat(), ...channels.flatMap((c) => [...usual(c), ...usual(c, { durationSec: 40 })])]);
  const google = opts.who && fakeGoogle(opts.who);
  const h = await startTestApp({ now: NOW, mine, env: opts.env, fixtures: (url, init) => (url.pathname === '/youtube/v3/search'
    ? { items: (results[url.searchParams.get('q')!] ?? []).map((v) => ({ id: { videoId: v.id } })) } : google?.(url) ?? youtube(url, init)) });
  t.after(h.close);
  const search = async (q: string, kind = 'video') => assert.equal((await h.get(`/api/outliers/search?kind=${kind}&q=${q}`)).status, 200);
  const breakout = async () => (await h.get('/api/channels/breakout')).body;
  return { h, search, breakout };
}

test('a breakout channel has under 100,000 subscribers and a video at 5x or more; the strongest comes first', async (t) => {
  const five = hit(small, 5_000), nine = hit(tiny, 9_000);
  const { search, breakout } = await setup(t, { ai: [five, hit(big, 50_000), hit(calm, 4_900), nine, hit(mine, 8_000)] });
  await search('ai');
  const { channels } = await breakout();
  assert.deepEqual(channels.map((c: any) => [c.title, c.subscribers, c.best]), [
    ['Tiny', 4_000, { id: nine.id, title: nine.title, outlierScore: 9 }], ['Small', 99_999, { id: five.id, title: five.title, outlierScore: 5 }],
  ]);
});

test('the list reads the searches of the last 24 hours only, Shorts too, and asks YouTube for nothing', async (t) => {
  const { h, search, breakout } = await setup(t, { ai: [hit(small, 6_000)], shorts: [hit(tiny, 7_000, { durationSec: 40 })] });
  assert.deepEqual(await breakout(), { channels: [], searches: 0 });
  await search('ai');
  h.clock.advance(10 * HOUR);
  await search('shorts', 'short');
  const asked = h.calls.length, used = (await h.get('/api/quota')).body.used;
  const titles = async () => (await breakout()).channels.map((c: any) => c.title);
  assert.deepEqual(await titles(), ['Tiny', 'Small']);
  h.clock.advance(14 * HOUR);
  assert.deepEqual(await titles(), ['Tiny']);
  h.clock.advance(10 * HOUR);
  assert.deepEqual(await breakout(), { channels: [], searches: 0 });
  assert.equal(h.calls.length, asked);
  h.clock.set(NOW);
  assert.equal((await h.get('/api/quota')).body.used, used);
});

test('a channel found by several searches is listed once, with its strongest video and its newest numbers', async (t) => {
  const strong = hit(small, 8_000);
  const channel = { ...small };
  const all = [hit(small, 6_000), strong];
  const youtube = fakeYouTube([channel], [...all, ...usual(small)]);
  const h = await startTestApp({ now: NOW, mine, fixtures: (url, init) => (url.pathname === '/youtube/v3/search'
    ? { items: [{ id: { videoId: all[Number(url.searchParams.get('q'))].id } }] } : youtube(url, init)) });
  t.after(h.close);
  await h.get('/api/outliers/search?kind=video&q=1');
  h.clock.advance(HOUR);
  channel.subs = 60_000;
  await h.get('/api/outliers/search?kind=video&q=0');
  const { channels, searches } = (await h.get('/api/channels/breakout')).body;
  assert.deepEqual([searches, channels.map((c: any) => [c.title, c.subscribers, c.best.id])], [2, [['Small', 60_000, strong.id]]]);
});

test('searches that found no breakout channel are counted', async (t) => {
  const { search, breakout } = await setup(t, { ai: [hit(calm, 2_000)] });
  await search('ai');
  assert.deepEqual(await breakout(), { channels: [], searches: 1 });
});

test("a later search that couldn't read a channel's uploads doesn't hide the channel; one that shows the video as a likely ad does", async (t) => {
  const video = hit(small, 6_000);
  const youtube = fakeYouTube([small], [video, ...usual(small)]);
  let down = false;
  const h = await startTestApp({ now: NOW, mine, fixtures: (url, init) => {
    if (url.pathname === '/youtube/v3/search') return { items: [{ id: { videoId: video.id } }] };
    return down && url.pathname === '/youtube/v3/playlistItems' ? new Response(null, { status: 500 }) : youtube(url, init);
  } });
  t.after(h.close);
  const titles = async (q: string) => {
    await h.get('/api/outliers/search?kind=video&q=' + q);
    h.clock.advance(HOUR);
    return (await h.get('/api/channels/breakout')).body.channels.map((c: any) => c.title);
  };
  assert.deepEqual(await titles('first'), ['Small']);
  down = true;
  assert.deepEqual(await titles('second'), ['Small']);
  down = false;
  Object.assign(video, { views: 60_000, likes: 10 });
  assert.deepEqual(await titles('third'), []);
});

test('a breakout channel carries the numbers of the filters, and Tracked once I track it', async (t) => {
  const { h, search, breakout } = await setup(t, { ai: [hit(small, 5_000), hit(tiny, 5_000)] });
  await search('ai');
  const numbers = async () => (await breakout()).channels.map((c: any) => [c.title, c.views, c.avgViews, c.country, c.createdAt, c.tracked]);
  assert.deepEqual(await numbers(), [['Small', 50_000, 5_000, 'US', '2026-03-01T00:00:00Z', false], ['Tiny', 200_000, 5_000, null, '2020-01-01T00:00:00Z', false]]);
  assert.equal((await h.send('POST', '/api/channels', { input: small.id })).status, 201);
  assert.deepEqual((await numbers()).map((c: any) => c.at(-1)), [true, false]);
});

test('members see breakout channels too', async (t) => {
  const { h } = await setup(t, {}, { env: AUTH_ENV as Record<string, string>, who: { email: 'member@gmail.com' } });
  const cookie = sessionCookie(await signIn(h))!;
  assert.equal((await h.raw('/api/channels/breakout', { headers: { cookie } })).status, 200);
});
