import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ago, followed, HOUR, own, shy, site, stranger } from './extension-site.ts';
import { fakeVideo, type FakeVideo } from './fake-youtube.ts';

/** Twelve videos of a channel, a day apart, 100 views each; `extra` changes the newest. */
const uploads = (channel: typeof own, extra: Partial<FakeVideo> = {}) => Array.from({ length: 12 }, (_, i) => fakeVideo(channel, ago(24 * (i + 1)), { views: 100, likes: 5, ...(i ? {} : extra) }));

test('new videos are asked 50 at a time: one unit for their numbers, one for their channels, and free after that', async (t) => {
  const videos = [...uploads(stranger, { publishedAt: ago(10), views: 5_000 }), ...uploads(shy)];
  const { badges, units, spent } = await site(t, videos);
  const before = await spent(), { videos: found, paused } = await badges(videos.map((v) => v.id));
  assert.deepEqual([await spent() - before, (await units()).used, paused], [2, 2, null]);
  assert.deepEqual(found[0], { id: videos[0].id, channelId: stranger.id, vph: 500, since: 'published', outlier: 'ask', subscribers: 3000, views: 5_000, likes: 5, comments: 0, short: false, seconds: videos[0].durationSec, channelTitle: stranger.title, ad: false, publishedAt: ago(10), checkedAt: ago(0) });
  assert.equal(found.length, 24);
  assert.equal(found[12].subscribers, null, 'hidden by the channel');
  assert.deepEqual((await badges(videos.map((v) => v.id))).videos, found);
  assert.equal(await spent() - before, 2, 'from our own store the second time');
});

test('a number gets old: a new video is asked again after an hour, an old one after a day', async (t) => {
  const fresh = fakeVideo(stranger, ago(10), { views: 1_000 }), old = fakeVideo(stranger, ago(24 * 60), { views: 1_000 });
  const { h, badges, spent } = await site(t, [fresh, old]);
  await badges([fresh.id, old.id]);
  const before = await spent();
  fresh.views = 2_200;
  h.clock.advance(HOUR);
  const { videos } = await badges([fresh.id, old.id]);
  assert.equal(videos.find((v: { id: string }) => v.id === fresh.id).vph, 200);
  assert.equal(await spent() - before, 1);
});

test('videos of a channel I follow cost nothing and come with their outlier score', async (t) => {
  const mine = uploads(followed, { views: 710 });
  const { badges, follow, units, h } = await site(t, mine);
  await follow();
  h.clock.advance(HOUR);
  mine[0].views += 60;
  await h.app.jobs.run('hourly');
  const { videos } = await badges(mine.map((v) => v.id));
  assert.equal((await units()).used, 0);
  assert.deepEqual([videos[0].outlier, videos[0].vph, videos[0].since, videos[0].subscribers, videos[1].outlier], [7.7, 60, 'check', 20_000, 1]);
});

test('a video of a followed channel that we have not stored yet is scored against the stored ones', async (t) => {
  const mine = uploads(followed);
  const { badges, follow, units } = await site(t, mine);
  await follow();
  const late = fakeVideo(followed, ago(0.5), { views: 900, likes: 50 });
  mine.push(late);
  const { videos: [found] } = await badges([late.id]);
  assert.deepEqual([found.outlier, found.subscribers, (await units()).used], [9, 20_000, 1]);
});

test('the score of an unknown channel comes only when I ask, for 4 to 7 units, and stays', async (t) => {
  const theirs = uploads(stranger, { views: 710 });
  const { badges, score, units } = await site(t, theirs), { id } = theirs[0];
  assert.equal((await badges([id])).videos[0].outlier, 'ask');
  const before = (await units()).used, { videos: [found] } = await score(id), cost = (await units()).used - before;
  assert.equal(found.outlier, 7.1);
  assert.ok(cost >= 4 && cost <= 7, String(cost));
  assert.equal((await badges([id])).videos[0].outlier, 7.1);
  await score(id);
  assert.equal((await units()).used, before + cost);
});

test('no score is said as such, and a likely ad costs no question', async (t) => {
  const few = [1, 2, 3].map((i) => fakeVideo(stranger, ago(24 * i), { views: 100 })), ad = fakeVideo(shy, ago(5), { title: 'Look #ad', views: 100 });
  const { badges, score, units } = await site(t, [...few, ad]);
  await badges([few[0].id, ad.id]);
  assert.equal((await score(few[0].id)).videos[0].outlier, null);
  const { used } = await units();
  assert.equal((await badges([ad.id])).videos[0].outlier, null);
  assert.equal((await score(ad.id)).videos[0].outlier, null);
  assert.equal((await units()).used, used);
});

test('almost no views is a real, low score: it does not hide the video when it takes off', async (t) => {
  const theirs = [...uploads(stranger).map((v) => Object.assign(v, { views: 10_000, likes: 500 }))], fresh = fakeVideo(stranger, ago(1), { views: 40 });
  const { badges, score, h } = await site(t, [fresh, ...theirs]);
  assert.equal((await score(fresh.id)).videos[0].outlier, 0);
  fresh.views = 50_000;
  fresh.likes = 900;
  h.clock.advance(HOUR);
  assert.equal((await badges([fresh.id])).videos[0].outlier, 5);
});

test('two clicks at once pay for one score, and an account gets the scores of its own channels only', async (t) => {
  const theirs = uploads(followed, { views: 710 }), { id } = theirs[0];
  const { h, ask, as, connect, badges, follow, units } = await site(t, theirs);
  await follow();
  await h.app.store.run('UPDATE accounts SET channel_id = $1, handle = $2 WHERE email = $3', [shy.id, shy.handle, 'member@gmail.com']);
  const member = await connect(await as('member@gmail.com')), asMember = async (path: string, body: object) => (await ask('POST', '/api/extension/' + path, member, body)).body.videos[0];
  assert.deepEqual([(await badges([id])).videos[0].outlier, (await asMember('videos', { ids: [id] })).outlier], [7.1, 'ask']);
  const before = (await units()).used, both = await Promise.all([asMember('score', { id }), asMember('score', { id })]);
  assert.deepEqual(both.map((v) => v.outlier), [7.1, 7.1]);
  assert.equal((await units()).used - before, 4);
});

test('a Short is scored against the Shorts of its channel', async (t) => {
  const shorts = uploads(stranger).map((v) => Object.assign(v, { durationSec: 40, views: 1_000, likes: 50 })), long = uploads(stranger).map((v) => Object.assign(v, { views: 10 }));
  shorts[0].views = 3_000;
  const { score } = await site(t, [...shorts, ...long]);
  const [found] = (await score(shorts[0].id)).videos;
  assert.deepEqual([found.short, found.outlier], [true, 3]);
});

test('the limit runs out in the middle of a score: it says so, and nothing goes past it', async (t) => {
  const theirs = uploads(stranger), { score, limit, units } = await site(t, theirs);
  await limit(4);
  const { videos: [found], paused } = await score(theirs[0].id);
  assert.deepEqual([found.outlier, paused.why, (await units()).used], ['ask', 'limit', 4]);
});

test('a video that is gone, private or not out yet is left out, and not asked again on every page', async (t) => {
  const soon = fakeVideo(stranger, ago(-5), { upcoming: true });
  const { badges, units, h } = await site(t, [soon]);
  assert.deepEqual((await badges([soon.id, 'goneGONE123'])).videos, []);
  await badges([soon.id, 'goneGONE123']);
  assert.equal((await units()).used, 1);
  soon.upcoming = false;
  soon.publishedAt = ago(0);
  h.clock.advance(HOUR);
  assert.equal((await badges([soon.id])).videos.length, 1);
});

test('at the daily limit nothing more is asked: known numbers stay, and it says until when', async (t) => {
  const videos = uploads(stranger), next = uploads(shy);
  const { badges, score, limit, units, h, asked } = await site(t, [...videos, ...next]);
  assert.equal((await units()).limit, 2000);
  assert.deepEqual((await limit(2)).body.badges, { used: 0, limit: 2, resetsAt: '2026-12-19T08:00:00.000Z' });
  await badges([videos[0].id]);
  const calls = asked('videos'), both = await badges([videos[0].id, next[0].id]);
  assert.deepEqual(both.videos.map((v: { id: string }) => v.id), [videos[0].id]);
  assert.deepEqual(both.paused, { why: 'limit', limit: 2, resetsAt: '2026-12-19T08:00:00.000Z' });
  const asking = await score(videos[0].id);
  assert.deepEqual([asking.paused.why, asking.videos[0].outlier, asked('videos'), (await units()).used], ['limit', 'ask', calls, 2]);
  assert.equal((await badges([videos[0].id])).paused, null, 'nothing was missing');
  h.clock.set('2026-12-19T08:00:00Z');
  assert.equal((await badges([next[0].id])).videos.length, 1, 'a new day at YouTube');
});

test('many questions at once never pass the limit', async (t) => {
  const videos = uploads(stranger);
  const { badges, limit, units } = await site(t, videos);
  await limit(3);
  await Promise.all(videos.map((v) => badges([v.id])));
  assert.equal((await units()).used, 3);
});

test("the site's own jobs come first: from the warning level on the extension asks for nothing", async (t) => {
  const [video] = uploads(stranger);
  const { badges, units, spent } = await site(t, [video], { QUOTA_WARN_UNITS: '1' });
  const { videos, paused } = await badges([video.id]);
  assert.deepEqual([videos, paused.why, await spent(), (await units()).used], [[{ id: video.id, channelId: stranger.id, vph: 4, since: 'published', outlier: 'ask', subscribers: null, views: 100, likes: 5, comments: 0, short: false, seconds: video.durationSec, channelTitle: stranger.title, ad: false, publishedAt: video.publishedAt, checkedAt: ago(0) }], 'reserve', 1, 1]);
});

test('YouTube does not answer: what we know still shows, up to a day old', async (t) => {
  const [video, other] = uploads(stranger, { views: 1_200 });
  const { badges, score, net, h } = await site(t, [video, other]);
  await badges([video.id]);
  net.down = true;
  h.clock.advance(3 * HOUR);
  const { videos, paused } = await badges([video.id, other.id]);
  assert.deepEqual([videos.map((v: { vph: number }) => v.vph), paused], [[50], null]);
  const scored = await score(video.id);
  assert.deepEqual([scored.videos[0].outlier, scored.paused], ['ask', null], 'an answer all the same: it is not youtubeIQ that is down');
});

test('only 50 real video IDs a question, only with a key or a sign-in, and only the owner changes the limit', async (t) => {
  const { ask, as, connect, key, limit, units } = await site(t, []);
  const id = 'abcdefghijk';
  for (const ids of [undefined, null, id, [], [7], ['short'], [id, '../../../me'], ['a,b,c,d,e,f'], Array.from({ length: 51 }, (_, i) => String(i).padStart(11, '0'))]) assert.equal((await ask('POST', '/api/extension/videos', key, { ids })).status, 400, JSON.stringify(ids));
  for (const wrong of [undefined, null, [id], 'short', id + 'x']) assert.equal((await ask('POST', '/api/extension/score', key, { id: wrong })).status, 400);
  for (const path of ['videos', 'score']) for (const headers of [{}, { authorization: 'Bearer ' + 'x'.repeat(43) }] as Record<string, string>[]) assert.equal((await ask('POST', '/api/extension/' + path, headers, { ids: [id], id })).status, 401);
  assert.equal((await ask('POST', '/api/extension/limit', key, { units: 5000 })).status, 403, 'a key never raises its own limit');
  const member = await as('member@gmail.com');
  assert.equal((await limit(5000, member)).status, 403);
  assert.equal((await ask('POST', '/api/extension/videos', await connect(member), { ids: [id] })).status, 200);
  for (const wrong of [-1, 5001, 1.5, '100', null, undefined]) assert.equal((await limit(wrong)).status, 400, String(wrong));
  assert.equal((await limit(0)).status, 200);
  assert.equal((await units()).limit, 0);
});

test('the numbers kept for badges go after a day', async (t) => {
  const [video] = uploads(stranger);
  const { badges, h } = await site(t, [video]);
  await badges([video.id]);
  h.clock.advance(25 * HOUR);
  await h.app.jobs.run('daily');
  assert.deepEqual(await h.app.store.all("SELECT 1 FROM keyword_cache WHERE starts_with(cache_key, 'badge')"), []);
});

test('a video of a channel I follow says its length and channel too', async (t) => {
  const mine = uploads(followed), { badges, follow } = await site(t, mine);
  await follow();
  const [{ seconds, channelTitle, ad }] = (await badges([mine[0].id])).videos;
  assert.deepEqual([seconds, channelTitle, ad], [mine[0].durationSec, followed.title, false]);
});
