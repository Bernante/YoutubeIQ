import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ago, followed, HOUR, own, shy, site, stranger } from './extension-site.ts';
import { fakeVideo } from './fake-youtube.ts';
import type { Panel } from '../server/extension-panel.ts';

const DETAILS = { title: 'Claude Code: the massacre of my old habits', description: 'How I kill my to-do list.', tags: ['claude code', 'habits'], likes: 40, comments: 10, views: 1_000, durationSec: 600 };

test('a video nobody follows: its numbers, texts and channel for 2 units, and free for a day', async (t) => {
  const video = fakeVideo({ ...stranger }, ago(10), DETAILS);
  const { panel, badges, units, asked } = await site(t, [video]);
  const found: Panel = await panel(video.id);
  assert.deepEqual(found.video, { id: video.id, channelId: stranger.id, vph: 100, since: 'published', outlier: 'ask', subscribers: 3000, views: 1_000, likes: 40, comments: 10, short: false, seconds: 600, channelTitle: stranger.title, ad: false, publishedAt: ago(10), checkedAt: ago(0) });
  assert.deepEqual(found.texts!.tags, [{ tag: 'claude code', score: null }, { tag: 'habits', score: null }]);
  assert.deepEqual([found.texts!.seo.score, found.texts!.seo.checks.length], [35, 7]);
  assert.deepEqual(found.texts!.risks.map((r) => [r.name, r.found]), [['Violence', [{ word: 'kill', fields: ['description'] }]], ['Tragedies and self-harm', [{ word: 'massacre', fields: ['title'] }]]]);
  assert.deepEqual(found.channel, { id: stranger.id, title: 'Channel 3', handle: '@stranger', subscribers: 3_000, views: 150_000, videoCount: 30, createdAt: '2020-01-01T00:00:00Z', country: null, tags: [], checkedAt: ago(0) });
  assert.deepEqual([found.followed, found.history, found.looks, found.paused, (await units()).used], [false, null, null, null, 2]);
  assert.ok(!JSON.stringify(found).includes('to-do list'), 'the description stays on our server');

  assert.deepEqual(await panel(video.id), found);
  assert.equal((await badges([video.id])).videos.length, 1);
  assert.deepEqual([(await units()).used, asked('videos')], [2, 1], 'its badge knows it now too');
});

test('two tabs with the same video pay once, and the next video of the channel costs 1 unit', async (t) => {
  const [one, two] = [1, 2].map((i) => fakeVideo(stranger, ago(24 * i), DETAILS));
  const { panel, units } = await site(t, [one, two]);
  await Promise.all([panel(one.id), panel(one.id)]);
  assert.equal((await units()).used, 2);
  await panel(two.id);
  assert.equal((await units()).used, 3);
});

test('the numbers of a new video stay fresh, its texts for a day: never more than 3 units a visit', async (t) => {
  const video = fakeVideo(stranger, ago(10), DETAILS);
  const { panel, units, h } = await site(t, [video]);
  await panel(video.id);
  h.clock.advance(2 * HOUR);
  Object.assign(video, { views: 6_000, title: 'Another title' });
  const later: Panel = await panel(video.id);
  assert.deepEqual([later.video!.vph, later.texts!.checkedAt, (await units()).used], [500, ago(0), 3]);
  assert.equal(later.texts!.risks.length, 2);
  h.clock.advance(23 * HOUR); // another day at YouTube, so its units start at 0
  const { texts }: Panel = await panel(video.id);
  assert.deepEqual([texts!.risks.length, (await units()).used], [1, 2], 'read anew');
});

test('channel tags: words and phrases in quotes, with our keyword score when we have one', async (t) => {
  const { keywords } = stranger, video = fakeVideo(stranger, ago(10), DETAILS);
  stranger.keywords = 'ai "claude code" agents';
  t.after(() => { stranger.keywords = keywords; });
  const { panel, h } = await site(t, [video]);
  await h.app.store.run('INSERT INTO keyword_cache (cache_key, payload, fetched_at) VALUES ($1, $2, $3)', ['kw2:claude code', JSON.stringify({ keyword: 'claude code', overall: 61.4, updatedAt: ago(0) }), ago(0)]);
  const { channel, texts }: Panel = await panel(video.id);
  assert.deepEqual(channel!.tags, [{ tag: 'ai', score: null }, { tag: 'claude code', score: 61.4 }, { tag: 'agents', score: null }]);
  assert.equal(texts!.tags[0].score, 61.4);
});

test('a followed channel: views over time against the usual ones of its earlier videos at the same age', async (t) => {
  const start = Date.parse(ago(0)), earlier = Array.from({ length: 6 }, (_, i) => fakeVideo(followed, new Date(start - (10 + i) * 60_000).toISOString(), { views: 0, likes: 1 }));
  const short = fakeVideo(followed, ago(0.1), { durationSec: 30, views: 90_000, likes: 5_000 }), video = fakeVideo(followed, ago(0), { views: 0, likes: 1 });
  const { panel, follow, h, units } = await site(t, [...earlier, short, video]);
  await follow();
  assert.deepEqual(((await panel(video.id)) as Panel).history!.times, null, 'too early to compare');
  for (let hour = 1; hour <= 8; hour++) {
    h.clock.advance(HOUR);
    for (const v of earlier) Object.assign(v, { views: 100 * hour, likes: hour });
    Object.assign(video, { views: 300 * hour, likes: hour });
    await h.app.jobs.run('hourly');
  }
  const found: Panel = await panel(video.id), last = found.history!.points.at(-1)!;
  assert.equal(found.followed, true);
  assert.deepEqual([found.history!.points.length, last.age, last.views], [9, 8 * HOUR, 2_400]);
  assert.deepEqual([last.usual, found.history!.times], [779, 3.08], 'at 8 hours old they were 12.5 minutes (the middle of 10 to 15) short of their 800 views');
  assert.equal(found.history!.points[1].usual, null, 'no usual views where too little is known');
  assert.equal((await units()).used, 2, 'its numbers are ours; only the texts and the channel are asked');

  await h.app.store.run('DELETE FROM video_snapshots WHERE video_id IN ($1, $2)', earlier.slice(0, 2).map((v) => v.id));
  const fewer: Panel = await panel(video.id);
  assert.deepEqual([fewer.history!.times, fewer.history!.points.length], [null, 9], 'four videos say too little');
});

test('a followed video: its title and thumbnail changes with their effect, for no units more; none for a channel I do not follow', async (t) => {
  const video = fakeVideo(followed, ago(3), { ...DETAILS, title: 'First title', views: 0 }), other = fakeVideo(stranger, ago(3), DETAILS);
  const { panel, follow, h, units } = await site(t, [video, other]);
  await follow();
  const start: Panel = await panel(video.id);
  assert.deepEqual([start.looks!.changes, start.looks!.since.title], [[], ago(0)]);
  const hours = async (count: number, perHour: number) => { for (let i = 0; i < count; i++) { h.clock.advance(HOUR); video.views += perHour; await h.app.jobs.run('hourly'); } };
  await hours(24, 100);
  video.title = 'Second title';
  await hours(25, 150);
  const { looks }: Panel = await panel(video.id);
  assert.deepEqual(looks!.changes, [{ kind: 'title', changedAt: ago(-25), before: 'First title', after: 'Second title', vphChange: 50 }]);
  assert.ok((await units()).used <= 2);
  assert.equal(((await panel(other.id)) as Panel).looks, null);
});

test('each account sees its own: a channel only I follow is not followed for a member', async (t) => {
  const video = fakeVideo(followed, ago(30), DETAILS);
  const { h, ask, as, connect, panel, follow } = await site(t, [video]);
  await follow();
  await h.app.store.run('UPDATE accounts SET channel_id = $1, handle = $2 WHERE email = $3', [shy.id, shy.handle, 'member@gmail.com']);
  const member = await connect(await as('member@gmail.com'));
  const theirs: Panel = (await ask('POST', '/api/extension/video', member, { id: video.id })).body, mine: Panel = await panel(video.id);
  assert.deepEqual([theirs.followed, theirs.history, theirs.looks, mine.followed, mine.history!.points.length, mine.looks!.changes], [false, null, null, true, 1, []]);
});

test('no units left: a followed video still shows our own numbers, the rest waits', async (t) => {
  const video = fakeVideo(followed, ago(30), DETAILS), other = fakeVideo(stranger, ago(30), DETAILS);
  const { panel, follow, limit, asked } = await site(t, [video, other]);
  await follow();
  await limit(0);
  const before = asked('videos') + asked('channels'), found: Panel = await panel(video.id);
  assert.deepEqual([found.video!.views, found.followed, found.history!.points.length, found.texts, found.channel, found.paused!.why], [1_000, true, 1, null, null, 'limit']);
  const none: Panel = await panel(other.id);
  assert.deepEqual([none.video, none.texts, none.followed, none.history, none.paused!.why, asked('videos') + asked('channels')], [null, null, false, null, 'limit', before]);
});

test('a new video of a channel I track, known only from its badge, is still one of a tracked channel when no units are left', async (t) => {
  const old = fakeVideo(followed, ago(30), DETAILS), all = [old], { badges, panel, follow, limit } = await site(t, all);
  await follow();
  const late = fakeVideo(followed, ago(0.5), DETAILS);
  all.push(late);
  await badges([late.id]);
  await limit(0);
  const found: Panel = await panel(late.id);
  assert.deepEqual([found.video!.views, found.texts, found.followed, found.history, found.looks], [1_000, null, true, { points: [], times: null }, null]);
});

test('YouTube does not show the video, or does not answer: nothing is made up, and a missing one is asked again after an hour', async (t) => {
  const { panel, units, net, h } = await site(t, []), gone = 'abcdefghijk';
  const empty = { video: null, texts: null, channel: null, followed: false, history: null, looks: null, paused: null };
  assert.deepEqual(await panel(gone), empty);
  const { used } = await units();
  assert.ok(used <= 3);
  await panel(gone);
  assert.equal((await units()).used, used);
  h.clock.advance(1.1 * HOUR);
  net.down = true;
  assert.deepEqual(await panel(gone), empty);
  assert.ok((await units()).used > used);
});

test('hidden likes, comments and subscribers stay unknown', async (t) => {
  const video = fakeVideo(shy, ago(10), { ...DETAILS, likes: null, comments: null });
  const { panel } = await site(t, [video]), found: Panel = await panel(video.id);
  assert.deepEqual([found.video!.likes, found.video!.comments, found.video!.subscribers, found.channel!.subscribers], [null, null, null, null]);
});

test('only one real video ID, only with a key or a sign-in, and nothing else a page sends along counts', async (t) => {
  const video = fakeVideo(own, ago(10), DETAILS), { ask, key, owner, units } = await site(t, [video]);
  for (const id of [undefined, null, 7, [video.id], '', 'short', video.id + 'x', '../../../me', `${video.id},${video.id}`]) assert.equal((await ask('POST', '/api/extension/video', key, { id })).status, 400, String(id));
  for (const headers of [{}, { authorization: 'Bearer ' + 'x'.repeat(43) }] as Record<string, string>[]) assert.equal((await ask('POST', '/api/extension/video', headers, { id: video.id })).status, 401);
  assert.equal((await units()).used, 0);
  assert.equal((await ask('POST', '/api/extension/video', key, { id: video.id, units: 0, channelId: 'x', path: '/api/me' })).status, 200);
  assert.equal((await ask('POST', '/api/extension/video', owner, { id: video.id })).status, 200);
  assert.equal((await ask('GET', '/api/extension/video?id=' + video.id, key)).status, 403);
});

test('what the panel keeps of videos and channels goes after a day', async (t) => {
  const video = fakeVideo(stranger, ago(10), DETAILS), { panel, h } = await site(t, [video]);
  await panel(video.id);
  h.clock.advance(25 * HOUR);
  await h.app.jobs.run('daily');
  assert.deepEqual(await h.app.store.all("SELECT cache_key FROM keyword_cache WHERE payload LIKE '%laude%' OR starts_with(cache_key, 'badge')"), []);
});
