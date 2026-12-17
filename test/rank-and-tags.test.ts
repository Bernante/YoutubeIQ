import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, type Responder } from './harness.ts';
import { fakeChannel, fakeVideo, fakeYouTube, type FakeVideo } from './fake-youtube.ts';

const NOW = '2026-12-18T12:00:00.000Z';
const HOUR = 3_600_000;
const ch = { ...fakeChannel(1, '@someone', 'Someone'), keywords: 'ai "claude code" automation' };
const videos = Array.from({ length: 60 }, () => fakeVideo(ch, '2026-12-01T00:00:00Z', { views: 1_000 }));

/** search.list answers `results[phrase]`, as many as asked for; `down` makes it fail. */
async function setup(results: Record<string, FakeVideo[]> = {}, all: FakeVideo[] = videos) {
  const state = { down: false };
  const youtube = fakeYouTube([ch], all);
  const fixtures: Responder = (url, init) => {
    if (url.pathname !== '/youtube/v3/search') return youtube(url, init);
    if (state.down) return new Response(null, { status: 503 });
    const found = (results[url.searchParams.get('q')!] ?? []).slice(0, Number(url.searchParams.get('maxResults')));
    return { pageInfo: { totalResults: 1000 }, items: found.map((v) => ({ id: { videoId: v.id } })) };
  };
  const h = await startTestApp({ now: NOW, fixtures });
  const rank = (video: string, keyword = 'claude code') => h.get(`/api/rank?video=${encodeURIComponent(video)}&keyword=${encodeURIComponent(keyword)}`);
  const tags = (video: string) => h.get('/api/tags?video=' + encodeURIComponent(video));
  const used = async () => [(await h.get('/api/quota')).body.used, (await h.get('/api/keywords/limit')).body.used];
  return { h, rank, tags, used, state };
}

test('rank check gives the video\'s position in YouTube\'s top 50 for the keyword', async (t) => {
  const { h, rank, used } = await setup({ 'claude code': videos });
  t.after(h.close);
  const { status, body } = await rank(videos[11].id, ' Claude  CODE ');
  assert.equal(status, 200);
  assert.deepEqual(body, { videoId: videos[11].id, keyword: 'claude code', position: 12, checked: 50, updatedAt: NOW, searchesLeft: 49 });
  assert.equal((await rank(videos[49].id)).body.position, 50);
  assert.equal((await rank(videos[50].id)).body.position, null);
  assert.deepEqual(await used(), [100, 1]); // three checks on one keyword: one search
});

test('a rank check and a keyword score share one search for 24 hours', async (t) => {
  const { h, rank, used } = await setup({ 'claude code': videos });
  t.after(h.close);
  await h.get('/api/keywords?q=claude%20code');
  assert.deepEqual(await used(), [101, 1]);
  assert.equal((await rank(videos[30].id)).body.position, 31);
  assert.deepEqual(await used(), [101, 1]);
  h.clock.advance(25 * HOUR);
  assert.equal((await rank(videos[30].id)).body.position, 31);
  assert.deepEqual(await used(), [100, 1]); // a new day, a new search
});

test('a score made from an earlier search is as old as that search', async (t) => {
  const { h, rank, used } = await setup({ 'claude code': videos });
  t.after(h.close);
  await rank(videos[0].id);
  h.clock.advance(10 * HOUR); // same Pacific day
  assert.equal((await h.get('/api/keywords?q=claude%20code')).body.keyword.updatedAt, NOW);
  assert.equal((await used())[1], 1);
  h.clock.advance(15 * HOUR); // 25 h after the search, 15 h after the score
  await h.get('/api/keywords?q=claude%20code');
  assert.equal((await used())[1], 1); // searched again, on the new day's count
});

test('rank checks stop at the 50 searches a day; a failed search does not count', async (t) => {
  const { h, rank, used, state } = await setup();
  t.after(h.close);
  state.down = true;
  assert.equal((await rank(videos[0].id, 'broken')).status, 502);
  assert.equal((await used())[1], 0);
  state.down = false;
  for (let i = 0; i < 50; i++) assert.equal((await rank(videos[0].id, 'term ' + i)).status, 200);
  const over = await rank(videos[0].id, 'one more');
  assert.equal(over.status, 429);
  assert.match(over.body.error, /All 50 keyword searches/);
  assert.equal((await rank(videos[0].id, 'term 3')).status, 200); // already searched today
});

test('every kind of YouTube link works; anything else is refused without spending quota', async (t) => {
  const { h, rank, used } = await setup({ 'claude code': videos });
  t.after(h.close);
  const { id } = videos[0];
  for (const link of [id, `https://www.youtube.com/watch?v=${id}&t=10s`, `youtube.com/watch?list=PL1&v=${id}`, `https://youtu.be/${id}?si=x`, `https://youtu.be/${id}/`,
    `https://m.youtube.com/shorts/${id}`, `https://www.youtube.com/live/${id}`, `https://www.youtube.com/embed/${id}`, `  ${id} `]) {
    assert.equal((await rank(link)).body.position, 1, link);
  }
  const before = await used();
  for (const bad of ['', 'hello', 'https://example.com/watch?v=' + id, 'https://www.youtube.com/@someone', 'https://www.youtube.com/watch?v=short', 'https://notyoutube.com/shorts/' + id]) {
    const res = await rank(bad);
    assert.equal(res.status, 400, bad);
    assert.match(res.body.error, /YouTube video link/);
    assert.equal((await h.get('/api/tags?video=' + encodeURIComponent(bad))).status, 400, bad);
  }
  assert.equal((await rank(id, '  ')).status, 400);
  assert.deepEqual(await used(), before);
});

test('tag extractor shows a video\'s tags, title, description and its channel\'s tags, with the scores we already have', async (t) => {
  const video = fakeVideo(ch, '2026-12-01T00:00:00Z', { title: 'Claude for beginners', description: 'Line one\nLine two', tags: ['Claude Code', 'ai agents'], views: 5 });
  const { h, tags, used } = await setup({ 'claude code': videos }, [video, ...videos]);
  t.after(h.close);
  const score = (await h.get('/api/keywords?q=claude%20code')).body.keyword.overall;
  const [unitsBefore] = await used();
  const { status, body } = await tags('https://youtu.be/' + video.id);
  assert.equal(status, 200);
  assert.deepEqual(body, {
    videoId: video.id, title: 'Claude for beginners', description: 'Line one\nLine two', channelTitle: 'Someone',
    tags: [{ tag: 'Claude Code', score }, { tag: 'ai agents', score: null }],
    channelTags: [{ tag: 'ai', score: null }, { tag: 'claude code', score }, { tag: 'automation', score: null }],
  });
  assert.deepEqual(await used(), [unitsBefore + 2, 1]); // 1 unit for the video, 1 for its channel, no search
});

test('a video without tags gives an empty list; a private or deleted one says so', async (t) => {
  const { h, tags } = await setup();
  t.after(h.close);
  const plain = await tags(videos[0].id);
  assert.deepEqual([plain.status, plain.body.tags], [200, []]);
  const gone = await tags('AAAAAAAAAAA');
  assert.equal(gone.status, 404);
  assert.match(gone.body.error, /private or deleted/);
});

test('tags download as CSV, with formulas made harmless', async (t) => {
  const video = fakeVideo(ch, '2026-12-01T00:00:00Z', { tags: ['ai', '=1+1'] });
  const { h } = await setup({}, [video]);
  t.after(h.close);
  const res = await h.raw('/api/tags.csv?video=' + video.id);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-disposition')!, new RegExp(`${video.id}-tags\\.csv`));
  assert.equal((await res.text()).replace(/^﻿/, ''), '"tag","overall score"\r\n"ai",""\r\n"\'=1+1",""\r\n');
});
