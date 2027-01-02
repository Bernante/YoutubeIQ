import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ago, followed, HOUR, own, shy, site, stranger } from './extension-site.ts';
import { fakeKeywords, fakeVideo, type FakeVideo } from './fake-youtube.ts';
import type { Batch, ChannelPage, Similar } from '../server/extension-channel.ts';

const DAY = 24;
const open = async (t: Parameters<typeof site>[0], videos: FakeVideo[], ...rest: [env?: Record<string, string>, youtube?: Parameters<typeof site>[3]]) => {
  const s = await site(t, videos, ...rest);
  const post = async (path: string, body: unknown) => (await s.ask('POST', '/api/extension/channel' + path, s.key, body));
  return {
    ...s, post,
    page: async (channel: unknown, brief?: boolean): Promise<ChannelPage> => (await post('', { channel, brief })).body,
    batch: async (channel: unknown, page?: unknown): Promise<Batch> => (await post('/videos', { channel, page })).body,
    similar: async (channel: unknown): Promise<Similar> => (await post('/similar', { channel })).body,
  };
};
/** Twelve videos, one every 7 days, the newest a day old; the third has ten times the usual views. */
const weekly = (channel = stranger) => Array.from({ length: 12 }, (_, i) => fakeVideo(channel, ago(DAY * (1 + 7 * i)), { title: `Week ${i}`, views: i === 2 ? 10_000 : 1_000, likes: 40, durationSec: i % 2 ? 300 : 500, tags: i < 3 ? ['Claude Code', `only ${i}`] : ['claude code'] }));

test('a channel nobody follows: its numbers, pace, best videos and tags for 3 units, by name or ID, free for hours', async (t) => {
  const videos = weekly(), { page, units } = await open(t, [...videos, fakeVideo(stranger, ago(-5), { upcoming: true, views: 0 }), fakeVideo(stranger, ago(30), { durationSec: 40, views: 90, likes: 3 })]);
  const found = await page('@Stranger'), its = found.videos!;
  assert.deepEqual([found.channel!.id, found.channel!.title, found.channel!.subscribers, found.channel!.views, found.channel!.videoCount, found.channel!.country], [stranger.id, 'Channel 3', 3_000, 150_000, 30, null]);
  assert.deepEqual([found.followed, found.mine, found.days, found.paused, found.units.used], [false, false, [], null, 3], 'no growth is made up');
  assert.deepEqual([its.of, its.perWeek, its.averageSeconds], [13, 1.17, { video: 400, short: 40 }]);
  assert.deepEqual([its.views[0].title, its.views[0].views, its.outliers[0].title, its.outliers[0].score], ['Week 2', 10_000, 'Week 2', 10]);
  assert.deepEqual([its.vph[0].title, its.vph[0].vph], ['Week 0', 42], 'the newest gets the most an hour');
  assert.deepEqual(its.keywords[0], { tag: 'claude code', count: 12, score: null });
  assert.equal(its.keywords.length, 4);
  assert.deepEqual(await page(stranger.id), found);
  assert.equal((await units()).used, 3);
});

test('the best videos are read again after 6 hours, the channel after a day', async (t) => {
  const videos = weekly(), { page, units, h } = await open(t, videos);
  await page('@stranger');
  h.clock.advance(7 * HOUR);
  videos[5].views = 500_000;
  assert.equal((await page('@stranger')).videos!.views[0].title, 'Week 5');
  assert.equal((await units()).used, 5);
});

test('for the small card only the channel is asked, for 1 unit', async (t) => {
  const { page, units } = await open(t, weekly());
  const { channel, videos } = await page(stranger.id, true);
  assert.deepEqual([channel!.title, videos, (await units()).used], ['Channel 3', null, 1]);
});

test('a channel I follow: our own daily counts and videos, and only 1 unit', async (t) => {
  const { page, follow, units, h } = await open(t, weekly(followed));
  await follow();
  for (const [day, views] of [['2026-12-11', 900_000], ['2026-12-14', 950_000]] as const) await h.app.store.run('INSERT INTO channel_snapshots (channel_id, day, taken_at, subscribers, views, video_count) VALUES ($1, $2, $2, 19000, $3, 190)', [followed.id, day, views]);
  const found = await page('@followed');
  assert.deepEqual([found.followed, found.days.map((d) => [d.day, d.views])], [true, [['2026-12-11', 900_000], ['2026-12-14', 950_000], ['2026-12-18', 1_000_000]]]);
  assert.deepEqual([found.videos!.of, found.videos!.outliers[0].score, found.videos!.keywords[0].tag, (await units()).used], [12, 10, 'claude code', 1]);
  assert.equal((await page(own.id)).mine, true);
});

test('another account does not see what only I follow', async (t) => {
  const { h, follow, as, connect, ask, page } = await open(t, weekly(followed));
  await follow();
  await h.app.store.run('UPDATE accounts SET channel_id = $1, handle = $2 WHERE email = $3', [shy.id, shy.handle, 'member@gmail.com']);
  const member = await connect(await as('member@gmail.com')), theirs: ChannelPage = (await ask('POST', '/api/extension/channel', member, { channel: followed.id })).body;
  assert.deepEqual([theirs.channel!.title, theirs.followed, theirs.days, theirs.videos!.of], ['Channel 20', false, [], 12]);
  assert.equal((await page(followed.id)).followed, true);
});

test('no channel, no videos, hidden subscribers, YouTube down: nothing is made up', async (t) => {
  const { page, net, units } = await open(t, []);
  const none = await page('@nobody');
  assert.deepEqual([none.channel, none.videos, none.paused], [null, null, null]);
  const quiet = await page('@shy');
  assert.deepEqual([quiet.channel!.id, quiet.channel!.subscribers, quiet.videos!.of, quiet.videos!.perWeek, quiet.videos!.averageSeconds], [shy.id, null, 0, 0, { video: null, short: null }]);
  const before = (await units()).used;
  await page('@nobody');
  assert.equal((await units()).used, before, 'not asked again and again');
  net.down = true;
  assert.equal((await page('@stranger')).channel, null);
});

test('the limit of the day holds: what is missing waits', async (t) => {
  const { page, limit } = await open(t, weekly());
  await limit(1);
  const { channel, videos, paused } = await page('@stranger');
  assert.deepEqual([channel!.title, videos, paused!.why], ['Channel 3', null, 'limit']);
});

test('all videos come 50 at a time, for 2 units each time, and stop at the limit', async (t) => {
  const many = Array.from({ length: 120 }, (_, i) => fakeVideo(stranger, ago(i + 1), { title: `No. ${i}`, tags: ['a', 'b'], likes: i ? 5 : null, comments: 2, views: i }));
  const { batch, units, limit } = await open(t, many);
  const one = await batch(stranger.id);
  assert.deepEqual([one.videos.length, one.ok, one.paused, (await units()).used], [50, true, null, 2]);
  assert.deepEqual(one.videos[0], { id: many[0].id, title: 'No. 0', short: false, publishedAt: ago(1), seconds: 600, views: 0, likes: null, comments: 2, tags: ['a', 'b'] });
  const two = await batch(stranger.id, one.next), three = await batch(stranger.id, two.next);
  assert.deepEqual([two.videos[0].title, three.videos.length, three.next], ['No. 50', 20, null]);
  await limit(6);
  const stopped = await batch(stranger.id);
  assert.deepEqual([stopped.videos, stopped.ok, stopped.paused!.why], [[], false, 'limit']);
});

test('similar channels: those found by the same searches, and those I follow with the same tags, with the reason', async (t) => {
  const mine = weekly(), rival = weekly(followed), other = fakeVideo(shy, ago(50), { title: 'Found too' });
  const youtube = fakeKeywords({ channels: [own, followed, stranger, shy], uploads: [...mine, ...rival, other], results: { 'claude code': [mine[0], other], 'ai agents': [mine[1], other] }, suggestions: { 'claude code': [], 'ai agents': [] } });
  for (const it of rival) it.tags = ['claude code', 'only 0', 'only 1'];
  const { similar, page, follow, ask, owner, units } = await open(t, [], {}, youtube);
  await follow();
  for (const q of ['claude code', 'ai agents']) assert.equal((await ask('GET', '/api/keywords?q=' + encodeURIComponent(q), owner)).status, 200);
  await page(stranger.id);
  const before = (await units()).used, { channels, paused } = await similar(stranger.id);
  assert.deepEqual(channels, [
    { id: shy.id, title: 'Channel 4', handle: '@shy', subscribers: null, tracked: false, searches: ['ai agents', 'claude code'], tags: [] },
    { id: followed.id, title: 'Channel 20', handle: '@followed', subscribers: 20_000, tracked: true, searches: [], tags: ['claude code', 'only 0', 'only 1'] },
  ]);
  assert.equal(paused, null);
  await similar(stranger.id);
  assert.equal((await units()).used, before + 1, 'their names cost 1 unit, once');
});

test('only a handle or a channel ID, a page name of YouTube, and only with a key', async (t) => {
  const { post, ask, asked } = await open(t, []);
  for (const channel of [undefined, 7, '', '@', 'UC1', 'https://evil.example', '@a b', '@' + 'x'.repeat(80), ['@stranger']]) assert.equal((await post('', { channel })).status, 400, String(channel));
  for (const path of ['/videos', '/similar']) assert.equal((await post(path, { channel: '@stranger' })).status, 400);
  for (const page of [7, 'a b', 'x'.repeat(300)]) assert.equal((await post('/videos', { channel: stranger.id, page })).status, 400);
  assert.equal((await ask('POST', '/api/extension/channel', {}, { channel: '@stranger' })).status, 401);
  assert.equal(asked('channels'), 0);
});
