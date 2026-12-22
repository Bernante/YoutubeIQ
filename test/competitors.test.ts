import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, TEST_ENV } from './harness.ts';
import { fakeChannel, fakeVideo, fakeYouTube, type FakeChannel, type FakeVideo } from './fake-youtube.ts';
import { connect, ENV as VIDIQ_ENV, fakeVidiq, vidiqFixture } from './fake-vidiq.ts';

const NOW = '2026-12-18T12:00:00.000Z';
const DAY = 86_400_000;

/** `search` answers search.list for a phrase: channels for a channel search, else videos. */
async function setup(channels: FakeChannel[], opts: { videos?: FakeVideo[]; search?: (q: string) => FakeVideo[]; found?: FakeChannel[] } = {}) {
  const youtube = fakeYouTube(channels, opts.videos);
  const asked: string[] = [];
  const h = await startTestApp({ now: NOW, fixtures: (url, init) => {
    if (url.pathname !== '/youtube/v3/search') return youtube(url, init);
    const q = url.searchParams.get('q')!;
    asked.push(q);
    return { items: url.searchParams.get('type') === 'channel' ? (opts.found ?? []).map((c) => ({ id: { channelId: c.id } }))
      : (opts.search?.(q) ?? []).map((v) => ({ id: { videoId: v.id }, snippet: { channelId: v.channelId } })) };
  } });
  const track = async (...list: FakeChannel[]) => { for (const c of list) await h.send('POST', '/api/channels', { input: c.id }); };
  /** One more day: the channels grow by `views` and `subs`, and the daily job counts them. */
  const nextDay = async (views: number, subs = 0) => {
    for (const c of channels) { c.views += views; c.subs += subs; }
    h.clock.advance(DAY);
    await h.app.jobs.run('daily');
  };
  return { h, asked, track, nextDay, used: async () => (await h.get('/api/keywords/limit')).body.used };
}

test('Compare counts from our own daily totals: a week against the week before, and 30 days at most', async (t) => {
  const rival = fakeChannel(2, '@rival', 'Rival');
  const { h, track, nextDay } = await setup([rival]);
  t.after(h.close);
  await track(rival);
  for (let i = 0; i < 7; i++) await nextDay(100);
  for (let i = 0; i < 7; i++) await nextDay(200);
  const { status, body } = await h.get(`/api/competitors?ids=${rival.id}`);
  assert.equal(status, 200);
  const [channel] = body.channels;
  assert.deepEqual(Object.keys(channel.periods), ['7days', '30days']);
  assert.deepEqual([body.until, channel.since], ['2027-01-01', '2026-12-18']); // tracked for 14 days: the 30 days hold only those
  const { series, ...week } = channel.periods['7days'].views;
  assert.deepEqual(week, { value: 1_400, perDay: 200, growthPct: 100 });
  assert.deepEqual(series, [...Array(7).fill(100), ...Array(7).fill(200)]);
  const month = channel.periods['30days'].views;
  assert.deepEqual([month.value, month.perDay, month.growthPct], [2_100, 150, null]);
});

test('a channel counted for less than two weeks has no growth yet, rather than a wrong one', async (t) => {
  const rival = fakeChannel(2, '@rival');
  const { h, track, nextDay } = await setup([rival]);
  t.after(h.close);
  await track(rival);
  for (let i = 0; i < 10; i++) await nextDay(100);
  const { views } = (await h.get(`/api/competitors?ids=${rival.id}`)).body.channels[0].periods['7days'];
  assert.deepEqual([views.value, views.growthPct], [700, null]);
});

test('a channel YouTube stopped giving counts for has no growth, as its last week is not this one', async (t) => {
  const [gone, rival] = [fakeChannel(2, '@gone'), fakeChannel(3, '@rival')];
  const { h, track, nextDay } = await setup([gone, rival]);
  t.after(h.close);
  await track(gone, rival);
  for (let i = 0; i < 16; i++) await nextDay(100);
  await h.app.store.run("DELETE FROM channel_snapshots WHERE channel_id = $1 AND taken_at > '2026-12-30'", [gone.id]);
  const { body } = await h.get(`/api/competitors?ids=${gone.id},${rival.id}`);
  assert.deepEqual(body.channels.map((c: any) => c.periods['7days'].views.growthPct), [null, 0]);
});

test('Compare lists my channel first', async (t) => {
  const [mine, rival] = [fakeChannel(1, '@agentdesk', 'Agent Desk'), fakeChannel(2, '@rival', 'A Rival')];
  const { h, track } = await setup([mine, rival]);
  t.after(h.close);
  await track(rival, mine);
  const { body } = await h.get(`/api/competitors?ids=${rival.id}`);
  assert.deepEqual(body.channels.map((c: any) => [c.title, c.isMine, c.periods['7days'].views.value]), [['Agent Desk', true, 0], ['A Rival', false, 0]]);
});

test('a channel search shows subscribers, views and average views; growth only for channels we count daily', async (t) => {
  const [known, fresh] = [fakeChannel(2, '@known', 'Known'), fakeChannel(3, '@fresh', 'Fresh')]; // 100,000 and 150,000 views; 20 and 30 videos
  const { h, track, nextDay } = await setup([known, fresh], { found: [fresh, known] });
  t.after(h.close);
  await track(known);
  for (let i = 0; i < 7; i++) await nextDay(1_000, 20);
  const { body } = await h.get('/api/channels/discover?q=ai');
  const row = ({ title, subscribers, views, avgViews, viewsGrowth7d, viewsGrowth30d, subsGrowth7d, tracked }: any) => [title, subscribers, views, avgViews, viewsGrowth7d, viewsGrowth30d, subsGrowth7d, tracked];
  assert.deepEqual(body.channels.map(row), [
    ['Fresh', 3_140, 157_000, 5_233, null, null, null, false],
    ['Known', 2_140, 107_000, 5_350, 7, null, 7, true],
  ]);
  assert.equal(body.searchesLeft, 99);
});

test('without a phrase the Channels tab searches my own topics, once; without topics it asks for them', async (t) => {
  const found = fakeChannel(2, '@found', 'Found');
  const { h, asked, used } = await setup([found], { found: [found] });
  t.after(h.close);
  assert.deepEqual((await h.get('/api/channels/discover')).body, { channels: [], topics: [], searchesLeft: 100 });
  await h.send('POST', '/api/settings/topics', { topics: ['AI Agents', 'Claude Code'] });
  for (let i = 0; i < 2; i++) {
    const { body } = await h.get('/api/channels/discover');
    assert.deepEqual([body.channels.map((c: any) => c.title), body.topics], [['Found'], ['AI Agents', 'Claude Code']]);
  }
  assert.deepEqual([asked, await used()], [['ai agents|claude code'], 1]);
});

test('suggested competitors come up most in the searches of my niche keywords and are not tracked yet', async (t) => {
  const [mine, tracked, often, once, searched] = [fakeChannel(1, '@agentdesk'), fakeChannel(2, '@tracked'), fakeChannel(3, '@often', 'Often'), fakeChannel(4, '@once', 'Once'), fakeChannel(5, '@searched', 'Searched')];
  const v = (c: FakeChannel) => fakeVideo(c, '2026-12-10T00:00:00Z', { views: 1_000 });
  const results: Record<string, FakeVideo[]> = {
    'ai agents': [v(mine), v(tracked), v(once), v(once), v(often)], 'claude code': [v(mine), v(tracked), v(often)], cooking: [v(searched), v(searched), v(searched)],
  };
  const { h, track, used } = await setup([mine, tracked, often, once, searched], { videos: Object.values(results).flat(), search: (q) => results[q] ?? [] });
  t.after(h.close);
  assert.deepEqual((await h.get('/api/channels/suggested')).body, { channels: [] });
  await track(tracked);
  for (const q of Object.keys(results)) await h.get('/api/keywords?q=' + encodeURIComponent(q));
  const before = await used();
  const { body } = await h.get('/api/channels/suggested');
  assert.deepEqual(body.channels.map((c: any) => [c.title, c.keywords, c.subscribers, c.avgViews]), [['Often', 2, 3_000, 5_000], ['Searched', 1, 5_000, 5_000], ['Once', 1, 4_000, 5_000]]);
  assert.equal(await used(), before);
});

test('Top videos: the compared channels\' videos of the period, by views, speed or date', async (t) => {
  const daysAgo = (n: number) => new Date(Date.parse(NOW) - n * DAY).toISOString();
  const [a, b, c] = [fakeChannel(2, '@a'), fakeChannel(3, '@b'), fakeChannel(4, '@c')];
  const old = fakeVideo(a, daysAgo(40), { views: 900 }), big = fakeVideo(a, daysAgo(20), { views: 500 });
  const fresh = fakeVideo(b, daysAgo(1), { views: 100 }), other = fakeVideo(c, daysAgo(2), { views: 9_000 });
  const { h, track } = await setup([a, b, c], { videos: [old, big, fresh, other] });
  t.after(h.close);
  await track(a, b, c);
  await h.app.jobs.run('hourly');
  const list = async (q: string) => (await h.get(`/api/videos?channels=${a.id},${b.id}&${q}`)).body.videos.map((v: any) => v.id);
  assert.deepEqual(await list('days=30'), [big.id, fresh.id]);
  assert.deepEqual(await list('days=2'), [fresh.id]);
  assert.deepEqual(await list('sort=newest'), [fresh.id, big.id, old.id]);
});

test('while the old vidIQ connection still exists, Research, Most Viewed and Competitors never ask vidIQ, and its stored scores stay hidden', async (t) => {
  const rival = fakeChannel(2, '@rival');
  const video = fakeVideo(rival, '2026-12-16T00:00:00Z', { views: 9_000, likes: 200 });
  const vidiq = fakeVidiq({ tools: { vidiq_balance: vidiqFixture('vidiq_balance') } });
  const youtube = fakeYouTube([rival], [video], { all: [video], 28: [], 24: [] });
  const h = await startTestApp({ now: NOW, env: { ...TEST_ENV, ...VIDIQ_ENV }, fixtures: async (url, init) => (await vidiq.responder(url, init))
    ?? (url.pathname === '/youtube/v3/search' ? { items: [{ id: { videoId: video.id, channelId: rival.id }, snippet: { channelId: rival.id } }] } : youtube(url, init)) });
  t.after(h.close);
  await connect(h, vidiq);
  const calls = vidiq.state.calls.length, web = vidiq.state.webCalls.length;
  await h.app.jobs.run('hourly');
  await h.send('POST', '/api/channels', { input: rival.id });
  await h.send('POST', '/api/settings/topics', { topics: ['AI'] });
  await h.app.jobs.run('for-you');
  await h.send('POST', '/api/keywords/saved', { keyword: 'old one' });
  await h.app.store.run('UPDATE saved_keywords SET score = $1', [JSON.stringify({ keyword: 'old one', source: 'vidiq', overall: 70.8, rare: false, demand: 5, updatedAt: NOW })]);
  for (const path of ['/api/keywords?q=claude', '/api/keywords/list?q=claude&tab=matching', '/api/keywords/for-you', '/api/keywords/rising?scope=niche', '/api/keywords/top-search-terms',
    '/api/outliers', '/api/outliers/search?kind=video', '/api/outliers/search?kind=video&q=claude', '/api/outliers/similar?video=' + video.id, '/api/trending?kind=video', '/api/most-viewed',
    '/api/channels/discover?q=claude', '/api/channels/discover', '/api/channels/suggested', `/api/competitors?ids=${rival.id}`, '/api/videos', '/api/tags?video=' + video.id]) {
    const { status, body } = await h.get(path);
    assert.equal(status, 200, path);
    assert.doesNotMatch(JSON.stringify(body), /vidiq/i, path);
  }
  const { score, ...saved } = (await h.get('/api/keywords/saved')).body.keywords[0];
  assert.deepEqual([saved, score], [{ keyword: 'old one', words: 2 }, null]);
  assert.equal((await h.get('/api/keywords/rising?scope=niche')).body.keywords.find((k: any) => k.keyword === 'old one').score, null);
  assert.equal((await h.send('DELETE', '/api/channels/' + rival.id)).status, 204);
  assert.deepEqual([vidiq.state.calls.length, vidiq.state.webCalls.length], [calls, web]);
});
