import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { ago, followed, HOUR, own, shy, site, stranger } from './extension-site.ts';
import { fakeKeywords, fakeVideo, type FakeKeywords, type FakeVideo } from './fake-youtube.ts';
import type { Results, Searched } from '../server/extension-search.ts';

const TEN = Array.from({ length: 10 }, (_, i) => `claude code ${'abcdefghij'[i]}`);

async function searching(t: TestContext, videos: FakeVideo[], more: FakeKeywords = {}) {
  const at = await site(t, videos, {}, fakeKeywords({ channels: [own, followed, stranger, shy], uploads: videos, results: { 'claude code': videos }, suggestions: { 'claude code': TEN }, ...more }));
  const post = (path: string, body: unknown) => at.ask('POST', path, at.key, body);
  return {
    ...at, post,
    results: async (term: string, ids: string[]): Promise<Results> => (await post('/api/extension/results', { term, ids })).body,
    searched: async (term: string): Promise<Searched> => (await post('/api/extension/search', { term })).body,
    score: async (term: string): Promise<Searched> => (await post('/api/extension/search/score', { term })).body,
    searchesUsed: async () => (await at.ask('GET', '/api/keywords/limit', at.owner)).body.used as number,
  };
}

test('results of a search: numbers, tags, captions, and whether every word stands in title and description, for 2 units, then free for a day', async (t) => {
  const one = fakeVideo(stranger, ago(10), { title: 'Claude Code for beginners', description: 'Secret words about CODE.', tags: ['claude', 'ai agents'], views: 1_000, captions: true });
  const two = fakeVideo(shy, ago(48), { title: 'Something else', description: 'Code with Claude', views: 50 });
  const { results, units, badges, asked, h } = await searching(t, [one, two]);
  const found = await results('  Claude   CODE ', [one.id, two.id, 'goneforever']);
  assert.deepEqual(found, { paused: null, videos: [
    { id: one.id, channelId: stranger.id, channelTitle: 'Channel 3', tags: ['claude', 'ai agents'], inTitle: true, inDescription: false, captions: true, views: 1_000, subscribers: 3_000, publishedAt: ago(10) },
    { id: two.id, channelId: shy.id, channelTitle: 'Channel 4', tags: [], inTitle: false, inDescription: true, captions: false, views: 50, subscribers: null, publishedAt: ago(48) },
  ] });
  assert.equal((await units()).used, 2);
  assert.deepEqual(await results('claude code', [one.id, two.id]), found);
  await badges([one.id, two.id]);
  assert.deepEqual([(await units()).used, asked('videos')], [2, 1], 'their badges know them now too');
  assert.equal((await results('beginners', [one.id])).videos[0].inTitle, true, 'another search is judged by its own words');
  h.clock.advance(25 * HOUR);
  await results('claude code', [one.id]);
  assert.equal(asked('videos'), 3);
});

test('a word counts only as a word of its own, but in scripts without spaces anywhere', async (t) => {
  const titles = ['She said it again', 'My AI-agent, explained', 'C++ in an hour', '面白い猫動画'], videos = titles.map((title) => fakeVideo(stranger, ago(10), { title }));
  const { results } = await searching(t, videos), named = async (term: string) => (await results(term, videos.map((v) => v.id))).videos.map((v) => v.inTitle);
  assert.deepEqual(await named('ai'), [false, true, false, false]);
  assert.deepEqual(await named('c++'), [false, false, true, false]);
  assert.deepEqual(await named('猫'), [false, false, false, true]);
});

test('when the units are used, results we know still come', async (t) => {
  const [one, two] = [1, 2].map((i) => fakeVideo(stranger, ago(24 * i * 40), { views: 10 }));
  const { results, limit, units } = await searching(t, [one, two]);
  await results('claude code', [one.id]);
  await limit((await units()).used);
  const { videos, paused } = await results('claude code', [one.id, two.id]);
  assert.deepEqual([videos.map((v) => v.id), paused?.why], [[one.id], 'limit']);
});

test('opening a search spends nothing: related keywords come, the score only when it is there', async (t) => {
  const videos = [fakeVideo(stranger, ago(24 * 60), { title: 'Claude Code', views: 90_000 })];
  const { searched, score, units, searchesUsed, asked } = await searching(t, videos);
  const before = await searched('Claude Code');
  assert.deepEqual([before.term, before.score, before.free, before.left, before.trouble], ['claude code', null, false, 20, null]);
  assert.deepEqual(before.related!.map((r) => r.keyword), TEN);
  assert.deepEqual([(await units()).used, await searchesUsed(), asked('search')], [0, 0, 0]);

  const after = await score('claude code');
  assert.ok(after.score!.overall > 0);
  assert.deepEqual([after.left, after.trouble, await searchesUsed(), (await units()).used], [19, null, 1, 2]);
  assert.deepEqual((await searched('claude code')).score, after.score);
  await score('claude code');
  assert.deepEqual([asked('search'), (await searched('x')).left], [1, 19], 'the second time it is free');
});

test('a key gets 20 searches a day, however many clicks come at once; a failed one is given back', async (t) => {
  const { score, searched, searchesUsed, net, h } = await searching(t, []);
  net.down = true;
  const failed = await score('no answer');
  assert.deepEqual([failed.trouble, failed.left, failed.score], ['failed', 20, null]);
  net.down = false;
  const all = await Promise.all(Array.from({ length: 23 }, (_, i) => score(`keyword ${i}`)));
  assert.equal(all.filter((a) => a.trouble === 'limit').length, 3);
  assert.deepEqual([await searchesUsed(), (await searched('more')).left], [20, 0]);
  h.clock.advance(24 * HOUR);
  assert.equal((await searched('more')).left, 20);
});

test('a search YouTube did stays spent when the units end right after it, and the next click costs none', async (t) => {
  const { score, limit, searched, searchesUsed } = await searching(t, [fakeVideo(stranger, ago(24 * 60), { title: 'Claude Code', views: 90_000 })]);
  await limit(1);
  const first = await score('claude code');
  assert.deepEqual([first.score, first.paused?.why, first.left, first.free], [null, 'limit', 19, true]);
  await limit(100);
  assert.ok((await score('claude code')).score);
  assert.deepEqual([(await searched('x')).left, await searchesUsed()], [19, 1]);
});

test('without units left a click for the score spends no search', async (t) => {
  const { score, limit, searchesUsed } = await searching(t, []);
  await limit(0);
  const { paused, left, trouble } = await score('claude code');
  assert.deepEqual([paused?.why, left, trouble, await searchesUsed()], ['limit', 20, null, 0]);
});

test('when autocomplete is down the related keywords are missing, not empty', async (t) => {
  const { searched } = await searching(t, [], { suggestFails: true });
  assert.equal((await searched('claude code')).related, null);
});

test('only a term of 1 to 100 characters and real video IDs are taken', async (t) => {
  const { post } = await searching(t, []);
  for (const term of [undefined, '', '   ', 5, ['x'], 'x'.repeat(101)]) {
    for (const path of ['search', 'search/score', 'results']) assert.equal((await post('/api/extension/' + path, { term, ids: ['abcdefghijk'] })).status, 400, `${path} ${term}`);
  }
  for (const ids of [undefined, [], ['short'], Array(51).fill('abcdefghijk')]) assert.equal((await post('/api/extension/results', { term: 'x', ids })).status, 400);
});
